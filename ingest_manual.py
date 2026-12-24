"""Ingest a PDF manual/reviewer by section and page into Supabase `document_chunks`."""

import argparse
import asyncio
import os
import re
from pathlib import Path
import httpx
from pypdf import PdfReader

BASE_DIR = Path(__file__).resolve().parent


def load_env(path: Path) -> dict[str, str]:
    vals: dict[str, str] = {}
    if not path.exists():
        return vals
    for line in path.read_text(encoding="utf-8", errors="ignore").splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        k, v = line.split("=", 1)
        vals[k.strip()] = v.strip().strip('"').strip("'")
    return vals


SECTION_RE = re.compile(
    r"^(?:CLAUSE\s+\d+(?:\.\d+)*\s*:.*|SECTION\s+\d+(?:\.\d+)*.*|PART\s+[A-Z0-9]+.*|ISO\s+9001.*|ISO\s+14001.*|ISO\s+45001.*|SSOP\s*\d+.*|GMP\s*\d+.*|ANNEX\s+[A-Z0-9]+.*)$",
    re.IGNORECASE,
)


def normalize_section_title(raw: str) -> str:
    s = re.sub(r"\s+", " ", (raw or "").strip())
    low = s.lower()
    if "lesson plan" in low:
        return "Overview"
    if low.startswith("iso 9001"):
        return "ISO 9001:2026 Quality"
    if low.startswith("iso 14001"):
        return "ISO 14001 Environment"
    if low.startswith("iso 45001"):
        return "ISO 45001 OH&S"
    if low.startswith("clause "):
        return s[0].upper() + s[1:]
    return s


def chunk_pdf_by_section(pdf_path: Path, max_chars: int = 1100, overlap: int = 150) -> list[dict]:
    """Extract PDF pages and split into section-aware chunks with overlap."""
    reader = PdfReader(str(pdf_path))
    doc_name = pdf_path.name
    blocks: list[dict] = []
    current_section = "Overview"

    for page_idx, page in enumerate(reader.pages, start=1):
        text = (page.extract_text() or "").strip()
        if not text:
            continue
        lines = [ln.strip() for ln in text.splitlines() if ln.strip()]
        buf: list[str] = []

        def flush_buf():
            if not buf:
                return
            joined = "\n".join(buf).strip()
            if len(joined) < 25:
                buf.clear()
                return
            if len(joined) <= max_chars:
                blocks.append({
                    "doc_name": doc_name,
                    "section": current_section,
                    "page": page_idx,
                    "content": joined,
                })
            else:
                start = 0
                while start < len(joined):
                    end = min(len(joined), start + max_chars)
                    blocks.append({
                        "doc_name": doc_name,
                        "section": current_section,
                        "page": page_idx,
                        "content": joined[start:end].strip(),
                    })
                    if end >= len(joined):
                        break
                    start = max(0, end - overlap)
            buf.clear()

        for ln in lines:
            if len(ln) <= 95 and SECTION_RE.match(ln):
                flush_buf()
                current_section = normalize_section_title(ln)
                buf.append(ln)
            else:
                buf.append(ln)
        flush_buf()

    return blocks


async def embed_text(client: httpx.AsyncClient, gemini_key: str, text: str) -> list[float]:
    url = f"https://generativelanguage.googleapis.com/v1beta/models/gemini-embedding-001:embedContent?key={gemini_key}"
    r = await client.post(
        url,
        json={
            "model": "models/gemini-embedding-001",
            "content": {"parts": [{"text": text[:2000]}]},
            "outputDimensionality": 768,
        },
        timeout=20.0,
    )
    r.raise_for_status()
    return r.json()["embedding"]["values"]


async def ingest(pdf_path: Path, dry_run: bool = False) -> None:
    env = load_env(BASE_DIR / ".env")
    sb_url = (os.getenv("SUPABASE_URL") or env.get("SUPABASE_URL", "")).rstrip("/")
    sb_key = os.getenv("SUPABASE_KEY") or env.get("SUPABASE_KEY", "")
    gem_key = os.getenv("GEMINI_API_KEY") or env.get("GEMINI_API_KEY", "")

    chunks = chunk_pdf_by_section(pdf_path)
    print(f"Parsed {len(chunks)} chunks from {pdf_path.name}")
    for i, c in enumerate(chunks[:5], start=1):
        print(f"  [{i}] p.{c['page']} | {c['section']} ({len(c['content'])} chars)")

    if dry_run:
        return

    if not sb_url or not sb_key or not gem_key:
        raise RuntimeError("Missing SUPABASE_URL, SUPABASE_KEY, or GEMINI_API_KEY")

    hdrs = {"apikey": sb_key, "Content-Type": "application/json"}
    if not sb_key.startswith("sb_"):
        hdrs["Authorization"] = f"Bearer {sb_key}"

    async with httpx.AsyncClient() as client:
        # Remove previous chunks for this doc_name so re-ingestion is clean
        del_r = await client.delete(
            f"{sb_url}/rest/v1/document_chunks",
            headers=hdrs,
            params={"doc_name": f"eq.{pdf_path.name}"},
            timeout=15.0,
        )
        if del_r.status_code >= 400:
            raise RuntimeError(f"Delete failed ({del_r.status_code}): {del_r.text}")

        rows = []
        for idx, ch in enumerate(chunks, start=1):
            vec = await embed_text(client, gem_key, f"{ch['section']}\n{ch['content']}")
            rows.append({
                "doc_name": ch["doc_name"],
                "section": ch["section"],
                "page": ch["page"],
                "content": ch["content"],
                "embedding": vec,
            })
            if len(rows) >= 10 or idx == len(chunks):
                ins_r = await client.post(
                    f"{sb_url}/rest/v1/document_chunks",
                    headers=hdrs,
                    json=rows,
                    timeout=30.0,
                )
                if ins_r.status_code >= 400:
                    raise RuntimeError(f"Insert failed ({ins_r.status_code}): {ins_r.text}")
                rows.clear()
                print(f"Uploaded {idx}/{len(chunks)} chunks")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Ingest PDF manual into Supabase document_chunks")
    parser.add_argument(
        "pdf",
        nargs="?",
        default=str(BASE_DIR / "ISO_9001_14001_45001_Clauses_Reviewer.pdf"),
        help="Path to PDF manual",
    )
    parser.add_argument("--dry-run", action="store_true", help="Parse and print chunks without uploading")
    args = parser.parse_args()
    asyncio.run(ingest(Path(args.pdf), dry_run=args.dry_run))
