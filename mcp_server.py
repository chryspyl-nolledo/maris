"""FastMCP server exposing MARIS manual RAG tools (`maris-manual`)."""

import os
from pathlib import Path
import httpx
try:
    from mcp.server.mcpserver import MCPServer as FastMCP
except ImportError:
    from mcp.server.fastmcp import FastMCP

BASE_DIR = Path(__file__).resolve().parent


def _load_env() -> dict[str, str]:
    vals: dict[str, str] = {}
    env_file = BASE_DIR / ".env"
    if env_file.exists():
        for line in env_file.read_text(encoding="utf-8", errors="ignore").splitlines():
            line = line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            k, v = line.split("=", 1)
            vals[k.strip()] = v.strip().strip('"').strip("'")
    return vals


_ENV = _load_env()
SUPABASE_URL = (os.getenv("SUPABASE_URL") or _ENV.get("SUPABASE_URL", "")).rstrip("/")
SUPABASE_KEY = os.getenv("SUPABASE_KEY") or _ENV.get("SUPABASE_KEY", "")
GEMINI_API_KEY = os.getenv("GEMINI_API_KEY") or _ENV.get("GEMINI_API_KEY", "")

mcp = FastMCP("maris-docs")


def _sb_headers() -> dict[str, str]:
    hdrs = {"apikey": SUPABASE_KEY, "Content-Type": "application/json"}
    if SUPABASE_KEY and not SUPABASE_KEY.startswith("sb_"):
        hdrs["Authorization"] = f"Bearer {SUPABASE_KEY}"
    return hdrs


async def _embed(text: str) -> list[float]:
    url = f"https://generativelanguage.googleapis.com/v1beta/models/gemini-embedding-001:embedContent?key={GEMINI_API_KEY}"
    async with httpx.AsyncClient(timeout=15.0) as client:
        r = await client.post(
            url,
            json={
                "model": "models/gemini-embedding-001",
                "content": {"parts": [{"text": text[:2000]}]},
                "outputDimensionality": 768,
            },
        )
        r.raise_for_status()
        return r.json()["embedding"]["values"]


@mcp.tool()
async def search_manual(query: str, top_k: int = 5) -> str:
    """Semantic search over the ingested MARIS manual (`document_chunks`)."""
    vec = await _embed(query)
    k = max(1, min(10, int(top_k or 5)))
    async with httpx.AsyncClient(timeout=15.0) as client:
        r = await client.post(
            f"{SUPABASE_URL}/rest/v1/rpc/match_document_chunks",
            headers=_sb_headers(),
            json={"query_embedding": vec, "match_threshold": 0.30, "match_count": k},
        )
        r.raise_for_status()
        rows = r.json() or []
    if not rows:
        return "No matching sections found in the manual."
    out = []
    for row in rows:
        out.append(
            f"[{row.get('doc_name')} | {row.get('section')}, p.{row.get('page')} | sim={row.get('similarity', 0):.2f}]\n"
            f"{row.get('content', '')}"
        )
    return "\n\n---\n\n".join(out)


@mcp.tool()
async def get_section(section_id: str) -> str:
    """Fetch all chunks matching a section name or clause number (e.g. '6.1', 'Clause 6')."""
    q = section_id.strip()
    async with httpx.AsyncClient(timeout=15.0) as client:
        r = await client.get(
            f"{SUPABASE_URL}/rest/v1/document_chunks",
            headers=_sb_headers(),
            params={
                "select": "doc_name,section,page,content",
                "or": f"(section.ilike.*{q}*,content.ilike.*{q}*)",
                "order": "page.asc,id.asc",
            },
        )
        r.raise_for_status()
        rows = r.json() or []
    if not rows:
        return f"No section found matching '{section_id}'."
    return "\n\n---\n\n".join(
        f"[{row['doc_name']} | {row['section']}, p.{row['page']}]\n{row['content']}"
        for row in rows
    )


@mcp.tool()
async def list_sections() -> str:
    """List all indexed sections and page numbers in the MARIS manual."""
    async with httpx.AsyncClient(timeout=15.0) as client:
        r = await client.get(
            f"{SUPABASE_URL}/rest/v1/document_chunks",
            headers=_sb_headers(),
            params={"select": "doc_name,section,page", "order": "page.asc,id.asc"},
        )
        r.raise_for_status()
        rows = r.json() or []
    if not rows:
        return "No sections indexed yet."
    seen = set()
    lines = []
    for row in rows:
        key = (row["doc_name"], row["section"], row["page"])
        if key in seen:
            continue
        seen.add(key)
        lines.append(f"- {row['section']} (p.{row['page']}) [{row['doc_name']}]")
    return "\n".join(lines)


if __name__ == "__main__":
    mcp.run()
