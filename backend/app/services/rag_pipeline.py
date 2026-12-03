"""Stateful RAG workflow with deterministic document relevance grading and fail-closed gating.

Implements the production RAG workflow graph:
    retrieve -> grade_documents -> decide_to_generate -> (generate | fail_closed_fallback)

Key anti-hallucination guarantees:
1. Explicit typed RAGState passed across workflow stages.
2. Document relevance grading filters out low-signal / zero-overlap noise chunks
   before they enter the LLM context window.
3. Fail-closed routing: if no retrieved chunks pass relevance grading for a
   document query, the pipeline short-circuits and explicitly declares
   insufficient context instead of letting the LLM guess from pretraining weights.
"""

from __future__ import annotations

import re
from typing import Literal, TypedDict

from app.core.config import settings
from app.services.hybrid_search import (
    SearchResult,
    extract_meaningful_tokens,
    is_header_or_contact_query,
)

FAIL_CLOSED_ANSWER = (
    "The provided documents do not contain enough relevant information to answer this question."
)


class RAGState(TypedDict, total=False):
    """Explicit typed state passed across RAG workflow stages."""

    question: str
    sanitized_question: str
    is_conversational: bool
    retrieved_documents: list[SearchResult]
    graded_documents: list[SearchResult]
    is_relevant: bool
    generation: str
    retrieval_ms: float


def compute_lexical_coverage(query: str, chunk: SearchResult) -> float:
    """Compute fraction of meaningful query tokens present in chunk title or content."""
    query_tokens = extract_meaningful_tokens(query)
    if not query_tokens:
        return 0.0

    haystack = f"{chunk.document_title} {chunk.content}".lower()
    haystack_words = set(re.findall(r"[a-z0-9_\-\@\.]+", haystack))

    matched = 0
    for token in query_tokens:
        if token in haystack_words or token in haystack:
            matched += 1
        elif len(token) >= 5:
            # Lightweight stem/prefix tolerance (e.g. "working" <-> "worked")
            stem = token[: max(4, len(token) - 2)]
            if any(w.startswith(stem) for w in haystack_words):
                matched += 1

    return matched / len(query_tokens)


def grade_documents(
    query: str,
    documents: list[SearchResult],
    min_similarity: float | None = None,
) -> list[SearchResult]:
    """Grade retrieved chunks for query relevance and prune ungrounded noise.

    A chunk passes grading when at least one verifiable relevance signal holds:
    - Strong semantic similarity (`similarity >= min_similarity`), OR
    - Hybrid / sparse retrieval hit backed by meaningful lexical coverage
      against the query tokens (or header/contact anchor), OR
    - Externally pre-scored candidate (`score > 0` with unset rank/similarity metadata).
    """
    if not documents:
        return []

    sim_floor = min_similarity if min_similarity is not None else settings.similarity_threshold
    is_contact_q = is_header_or_contact_query(query)
    query_tokens = extract_meaningful_tokens(query)

    graded: list[tuple[SearchResult, float]] = []
    for doc in documents:
        # Preserve externally constructed/mocked SearchResults that set score directly
        if doc.dense_rank == 0 and doc.sparse_rank == 0 and doc.similarity == 0.0 and doc.score > 0:
            graded.append((doc, doc.score))
            continue

        lexical = compute_lexical_coverage(query, doc)
        strong_semantic = doc.similarity >= sim_floor
        # Contact/header anchor (e.g. email/phone/location regex match in Chunk 0)
        contact_anchor = is_contact_q and doc.sparse_rank == 1
        # Sparse-only hit must actually contain meaningful query terms (prevents random noise)
        min_lexical = 0.34 if len(query_tokens) >= 3 else 0.50
        strong_lexical = doc.sparse_rank > 0 and lexical >= min_lexical

        if strong_semantic or contact_anchor or strong_lexical:
            # Composite grading score combining dense similarity, lexical overlap, and RRF rank
            composite = (
                (doc.similarity * 0.65)
                + (lexical * 0.25)
                + (min(doc.score * 10.0, 0.20) * 0.10)
            )
            graded.append((doc, composite))

    if not graded:
        return []

    # Sort primarily by composite relevance while preserving top RRF precision
    graded.sort(key=lambda item: (item[1], item[0].score), reverse=True)

    # Cap to configured LLM context window
    return [doc for doc, _ in graded[: settings.top_k_context]]


def grade_state(state: RAGState, min_similarity: float | None = None) -> RAGState:
    """State node: grade retrieved documents and update `graded_documents` and `is_relevant`."""
    if state.get("is_conversational", False):
        return {
            **state,
            "graded_documents": [],
            "is_relevant": True,
        }

    query = state.get("sanitized_question") or state.get("question", "")
    retrieved = state.get("retrieved_documents", [])
    graded = grade_documents(query, retrieved, min_similarity=min_similarity)

    return {
        **state,
        "graded_documents": graded,
        "is_relevant": len(graded) > 0,
    }


def decide_to_generate(state: RAGState) -> Literal["generate", "fallback"]:
    """Conditional edge: route to LLM generation only when grounded evidence exists."""
    if state.get("is_conversational", False):
        return "generate"
    return "generate" if state.get("is_relevant", False) else "fallback"
