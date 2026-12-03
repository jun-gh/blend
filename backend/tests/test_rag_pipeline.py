"""Unit and integration tests for the upgraded RAG pipeline.

Covers:
- Recursive semantic chunking with SHA-256 content hashing & deduplication
- Paragraph preservation in text extraction
- PostgreSQL tsquery construction
- Calibrated RRF merging (retaining strong dense matches alongside hybrid hits)
- Document relevance grading & fail-closed routing (REST + SSE streaming)
"""

from __future__ import annotations

import json
from unittest.mock import AsyncMock, patch

import pytest
from httpx import ASGITransport, AsyncClient

from app.main import app
from app.security.rate_limiter import rate_limiter
from app.services.chunker import chunk_document, chunk_text
from app.services.extractor import clean_extracted_text
from app.services.hybrid_search import SearchResult, _rrf_merge, build_postgres_tsquery
from app.services.rag_pipeline import (
    FAIL_CLOSED_ANSWER,
    RAGState,
    compute_lexical_coverage,
    decide_to_generate,
    grade_documents,
    grade_state,
)


@pytest.fixture
def anyio_backend():
    rate_limiter.reset()
    return "asyncio"


def test_clean_extracted_text_preserves_paragraphs():
    raw = "First paragraph sentence one.\n\nSecond paragraph sentence two.\nwrapped line."
    cleaned = clean_extracted_text(raw)
    assert "First paragraph sentence one.\n\nSecond paragraph sentence two." in cleaned
    assert "sentence two." in cleaned


def test_recursive_chunking_preserves_sentence_boundaries():
    p1 = "Alpha system processes vector embeddings with cosine similarity. " * 6
    p2 = "Beta module indexes PostgreSQL full-text search using ts_rank_cd. " * 6
    text = f"{p1.strip()}\n\n{p2.strip()}"

    chunks = chunk_text(text, chunk_size=450, chunk_overlap=80)
    assert len(chunks) >= 2
    # Each chunk must stay within the chunk_size budget and not split mid-word
    for chunk in chunks:
        assert len(chunk) <= 450
        assert not chunk.startswith(" ")
        assert not chunk.endswith(" ")


def test_chunk_document_hashes_and_deduplicates():
    duplicate_block = "Identical policy disclaimer paragraph repeated verbatim across pages."
    text = f"{duplicate_block}\n\nUnique technical section on hybrid search.\n\n{duplicate_block}"

    pieces = chunk_document(text, source_id="doc-42", chunk_size=80, chunk_overlap=0)
    hashes = [p.content_hash for p in pieces]
    assert len(hashes) == len(set(hashes))
    assert all(p.chunk_id.startswith("doc-42:") for p in pieces)
    assert any("Unique technical section" in p.content for p in pieces)


def test_build_postgres_tsquery_sanitizes_and_removes_stopwords():
    tsq = build_postgres_tsquery("What was NVIDIA's Data Center revenue in 2025?!")
    assert "nvidia" in tsq
    assert "data" in tsq
    assert "center" in tsq
    assert "revenue" in tsq
    assert "2025" in tsq
    assert " | " in tsq
    # Stopwords and unsafe punctuation must be excluded
    assert "what" not in tsq.split(" | ")
    assert "?" not in tsq
    assert "'" not in tsq


def test_rrf_merge_retains_strong_dense_second_chunk_alongside_hybrid_first():
    """Verify k=60 score compression no longer prunes a strong dense chunk (0.78)."""
    dense = [
        {
            "chunk_id": 1,
            "document_id": 1,
            "document_title": "Report",
            "content": "Q2 revenue reached $26.3 billion.",
            "score": 0.82,
        },
        {
            "chunk_id": 2,
            "document_id": 1,
            "document_title": "Report",
            "content": "Gross margin expanded to 75.1% driven by Hopper demand.",
            "score": 0.78,
        },
        {
            "chunk_id": 3,
            "document_id": 1,
            "document_title": "Report",
            "content": "Unrelated legal boilerplate text.",
            "score": 0.51,
        },
    ]
    sparse = [
        {
            "chunk_id": 1,
            "document_id": 1,
            "document_title": "Report",
            "content": "Q2 revenue reached $26.3 billion.",
            "score": 0.9,
        }
    ]

    merged = _rrf_merge(
        dense,
        sparse,
        dense_weight=0.6,
        sparse_weight=0.4,
        top_k=5,
        min_similarity=0.50,
        relative_threshold=0.80,
    )
    chunk_ids = [r.chunk_id for r in merged]
    assert chunk_ids == [1, 2]


def test_grade_documents_prunes_zero_signal_sparse_noise():
    noise = SearchResult(
        chunk_id=10,
        document_id=1,
        document_title="Misc",
        content="Completely unrelated cafeteria schedule for Friday.",
        dense_rank=0,
        sparse_rank=2,
        score=0.006,
        similarity=0.0,
    )
    relevant = SearchResult(
        chunk_id=11,
        document_id=1,
        document_title="Policy",
        content="Remote engineers receive a $750 annual technology refresh budget.",
        dense_rank=1,
        sparse_rank=1,
        score=0.016,
        similarity=0.81,
    )

    graded = grade_documents(
        "What is the annual technology refresh budget?",
        [noise, relevant],
        min_similarity=0.50,
    )
    assert len(graded) == 1
    assert graded[0].chunk_id == 11
    assert compute_lexical_coverage("annual technology refresh budget", relevant) > 0.7


def test_rag_state_decides_fallback_when_no_relevant_documents():
    state: RAGState = {
        "question": "What is the CEO's favorite movie?",
        "sanitized_question": "What is the CEO's favorite movie?",
        "is_conversational": False,
        "retrieved_documents": [],
    }
    graded = grade_state(state)
    assert graded["is_relevant"] is False
    assert decide_to_generate(graded) == "fallback"


@pytest.mark.anyio
async def test_query_endpoint_fails_closed_without_calling_llm():
    """When retrieval yields no relevant context, /api/query/ must fail closed without LLM call."""
    rate_limiter.reset()
    mock_generate = AsyncMock(return_value="Hallucinated answer")

    with (
        patch("app.api.query.hybrid_search", new_callable=AsyncMock, return_value=[]),
        patch("app.api.query.generate_answer", mock_generate),
    ):
        async with AsyncClient(
            transport=ASGITransport(app=app), base_url="http://test"
        ) as client:
            res = await client.post(
                "/api/query/",
                json={"query": "What is the secret Mars base budget?"},
                headers={"X-Session-ID": "test-fail-closed-rest"},
            )

    assert res.status_code == 200
    data = res.json()
    assert data["answer"] == FAIL_CLOSED_ANSWER
    assert data["sources"] == []
    assert data["generation_ms"] == 0.0
    mock_generate.assert_not_called()


@pytest.mark.anyio
async def test_query_stream_fails_closed_without_calling_llm():
    """When retrieval yields no relevant context, /api/query/stream fails closed cleanly."""
    rate_limiter.reset()
    mock_stream = AsyncMock()

    with (
        patch("app.api.query.hybrid_search", new_callable=AsyncMock, return_value=[]),
        patch("app.api.query.generate_answer_stream", mock_stream),
    ):
        async with AsyncClient(
            transport=ASGITransport(app=app), base_url="http://test"
        ) as client:
            res = await client.post(
                "/api/query/stream",
                json={"query": "What is the secret Mars base budget?"},
                headers={"X-Session-ID": "test-fail-closed-stream"},
            )

    assert res.status_code == 200
    events = []
    for block in res.text.strip().split("\n\n"):
        if not block.strip():
            continue
        evt_name = None
        evt_data = None
        for line in block.split("\n"):
            if line.startswith("event:"):
                evt_name = line.split(":", 1)[1].strip()
            elif line.startswith("data:"):
                evt_data = json.loads(line.split(":", 1)[1].strip())
        events.append((evt_name, evt_data))

    assert events[0][0] == "sources"
    assert events[0][1]["sources"] == []
    deltas = "".join(d["text"] for name, d in events if name == "delta")
    assert deltas == FAIL_CLOSED_ANSWER
    done = next(d for name, d in events if name == "done")
    assert done["clear_sources"] is True
    assert done["sources"] == []
    mock_stream.assert_not_called()
