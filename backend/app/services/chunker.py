"""Recursive semantic text chunking with content hashing & deduplication.

Follows production RAG chunking patterns:
- Recursively splits along natural structural boundaries (paragraphs, lines,
  sentences, clauses, words, and character fallback).
- Preserves configurable overlap between adjacent chunks to avoid losing
  facts that straddle chunk boundaries.
- Computes SHA-256 content hashes for idempotent chunk IDs and deduplication.
"""

from __future__ import annotations

import hashlib
from dataclasses import dataclass

DEFAULT_SEPARATORS: tuple[str, ...] = (
    "\n\n",
    "\n",
    ". ",
    "? ",
    "! ",
    "; ",
    ", ",
    " ",
    "",
)


@dataclass(frozen=True)
class ChunkPiece:
    """A single semantically split chunk with deduplication metadata."""

    source_id: str
    chunk_index: int
    chunk_id: str
    content_hash: str
    content: str


def _split_recursive(
    text: str,
    separators: tuple[str, ...],
    chunk_size: int,
) -> list[str]:
    """Recursively split *text* into pieces each <= *chunk_size* where possible."""
    if len(text) <= chunk_size:
        return [text]

    if not separators:
        return [text[i : i + chunk_size] for i in range(0, len(text), chunk_size)]

    sep = separators[0]
    rest = separators[1:]

    if sep == "":
        return [text[i : i + chunk_size] for i in range(0, len(text), chunk_size)]

    if sep not in text:
        return _split_recursive(text, rest, chunk_size)

    raw_parts = text.split(sep)
    # Re-attach punctuation separators (e.g. '. ', '? ', '! ') to the preceding piece
    attach_sep = sep in (". ", "? ", "! ", "; ", ", ")
    pieces: list[str] = []
    for idx, part in enumerate(raw_parts):
        piece = part + sep.rstrip() if (attach_sep and idx < len(raw_parts) - 1) else part
        if not piece:
            continue
        if len(piece) <= chunk_size:
            pieces.append(piece)
        else:
            pieces.extend(_split_recursive(piece, rest, chunk_size))
    return pieces


def _merge_with_overlap(
    pieces: list[str],
    chunk_size: int,
    chunk_overlap: int,
) -> list[str]:
    """Pack atomic pieces into chunks up to *chunk_size* with *chunk_overlap*."""
    if not pieces:
        return []

    overlap = max(0, min(chunk_overlap, chunk_size - 1)) if chunk_size > 1 else 0
    chunks: list[str] = []
    current_parts: list[str] = []
    current_len = 0

    for piece in pieces:
        piece_clean = piece.strip()
        if not piece_clean:
            continue

        # Handle an oversized indivisible piece (e.g. a long contiguous token)
        if len(piece_clean) > chunk_size:
            if current_parts:
                chunks.append(" ".join(current_parts).strip())
                current_parts = []
                current_len = 0
            step = max(1, chunk_size - overlap)
            start = 0
            while start < len(piece_clean):
                end = start + chunk_size
                window = piece_clean[start:end].strip()
                if window:
                    chunks.append(window)
                if end >= len(piece_clean):
                    break
                start += step
            continue

        sep_len = 1 if current_parts else 0
        if current_len + sep_len + len(piece_clean) <= chunk_size:
            current_parts.append(piece_clean)
            current_len += sep_len + len(piece_clean)
        else:
            if current_parts:
                chunks.append(" ".join(current_parts).strip())

            # Seed next chunk with trailing overlap from previous chunk
            if overlap > 0 and current_parts:
                overlap_parts: list[str] = []
                overlap_len = 0
                for prev in reversed(current_parts):
                    extra = len(prev) + (1 if overlap_parts else 0)
                    if overlap_len + extra > overlap:
                        break
                    overlap_parts.insert(0, prev)
                    overlap_len += extra
                if overlap_parts and overlap_len + 1 + len(piece_clean) <= chunk_size:
                    current_parts = [*overlap_parts, piece_clean]
                    current_len = sum(len(p) for p in current_parts) + (len(current_parts) - 1)
                    continue

            current_parts = [piece_clean]
            current_len = len(piece_clean)

    if current_parts:
        final = " ".join(current_parts).strip()
        if final:
            chunks.append(final)

    return chunks


def chunk_text(
    text: str,
    chunk_size: int = 800,
    chunk_overlap: int = 150,
    separators: tuple[str, ...] = DEFAULT_SEPARATORS,
) -> list[str]:
    """Split *text* into semantically coherent overlapping chunks.

    Args:
        text:          The raw document text.
        chunk_size:    Maximum number of characters per chunk (default: 800).
        chunk_overlap: Characters shared between adjacent chunks (default: 150).
        separators:    Ordered boundary separators from coarsest to finest.

    Returns:
        Ordered list of chunk strings.
    """
    cleaned = text.strip()
    if not cleaned:
        return []

    if len(cleaned) <= chunk_size:
        return [cleaned]

    # Pure single-token/unbroken strings (no whitespace or separators) fall back
    # cleanly to exact sliding-window character slicing.
    if not any(sep and sep in cleaned for sep in separators):
        overlap = max(0, min(chunk_overlap, chunk_size - 1)) if chunk_size > 1 else 0
        step = max(1, chunk_size - overlap)
        windows: list[str] = []
        start = 0
        while start < len(cleaned):
            end = start + chunk_size
            windows.append(cleaned[start:end])
            if end >= len(cleaned):
                break
            start += step
        return windows

    pieces = _split_recursive(cleaned, separators, chunk_size)
    return _merge_with_overlap(pieces, chunk_size=chunk_size, chunk_overlap=chunk_overlap)


def chunk_document(
    text: str,
    source_id: str,
    chunk_size: int = 800,
    chunk_overlap: int = 150,
) -> list[ChunkPiece]:
    """Chunk a document with SHA-256 content hashing and duplicate removal."""
    raw_chunks = chunk_text(text, chunk_size=chunk_size, chunk_overlap=chunk_overlap)
    seen_hashes: set[str] = set()
    pieces: list[ChunkPiece] = []

    for content in raw_chunks:
        content_hash = hashlib.sha256(content.encode("utf-8")).hexdigest()[:12]
        if content_hash in seen_hashes:
            continue
        seen_hashes.add(content_hash)
        idx = len(pieces)
        pieces.append(
            ChunkPiece(
                source_id=source_id,
                chunk_index=idx,
                chunk_id=f"{source_id}:{idx}:{content_hash}",
                content_hash=content_hash,
                content=content,
            )
        )

    return pieces
