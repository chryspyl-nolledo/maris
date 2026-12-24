# Changelog

## Changes since last update
- **Document RAG Pipeline (`ingest_manual.py`, `server.py`, `supabase_rag_setup.sql`):** Added section- and page-aware PDF chunking with overlap, `gemini-embedding-001` (768-dim) embeddings, Supabase `document_chunks` + `match_document_chunks` RPC, and strict manual citation mode (`detect_manual_intent`).
- **MCP Server (`mcp_server.py`, `requirements.txt`):** Added `FastMCP("maris-docs")` with `search_manual(query)`, `get_section(section_id)`, and `list_sections()`, plus Claude Desktop config entry.
- **Main App Persistence (`db.py`, `server.py`, `index.html`):** Added SQLite (`data/maris.db`) conversation sidebar (search, rename, delete, auto-title), per-profile isolation, "Alam ni MARIS" Memory panel, and safe SQLite backup export.
- **Extension Sync & Smart Explain:** Sync to `maris.db` with `source="extension"`, offline queue, Readability-style extraction, content-based page classifier, and 1-click `Type:` pill.
- **Web Search Grounding:** Added `Auto / Off` toggle using Gemini Google Search Grounding with Tavily fallback.
