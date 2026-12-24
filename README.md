# MARIS — Personal AI Secretary, Document RAG & MCP Server

MARIS is a Dockerized FastAPI AI assistant with a Manifest V3 Edge/Chrome side-panel extension, bilingual Taglish/English support, live web search grounding, hybrid long-term memory, a Supabase pgvector Document RAG pipeline, and a `maris-docs` FastMCP server for Claude Desktop.

## Architecture (Text Diagram)

```text
+-----------------------+        +------------------------------------+
| Edge/Chrome Extension |        | Main Web App (127.0.0.1:8090)      |
| (Manifest V3 Panel)   |        | Chat, Voice (Aria/Blessica),       |
| Readability + Explain |        | Sidebar, Memory Panel, Backup      |
+-----------+-----------+        +-----------------+------------------+
            |                                      |
            +------------------+-------------------+
                               | HTTP (127.0.0.1:8090/api/chat)
                               v
+---------------------------------------------------------------------+
| MARIS FastAPI Backend (server.py + db.py)                           |
| - LLM Failover: Groq -> Gemini -> OpenRouter                        |
| - Web Search: Gemini Google Search Grounding -> Tavily fallback     |
| - Local SQLite (data/maris.db): chats, Memory notes, extension sync |
+------------------------------+--------------------------------------+
                               |
                               v
+---------------------------------------------------------------------+
| Supabase (pgvector + REST API)                                      |
| - memories / match_memories (semantic chat memory)                  |
| - chat_logs (conversation audit log)                                |
| - document_chunks / match_document_chunks (Manual/Reviewer RAG)     |
+------------------------------+--------------------------------------+
                               ^
                               | FastMCP (stdio via docker exec)
+------------------------------+--------------------------------------+
| Claude Desktop (maris-docs MCP Server — mcp_server.py)              |
| Tools: search_manual(query), get_section(section_id), list_sections |
+---------------------------------------------------------------------+
```

## Key Features
- **Model Fallback Chain:** Groq (`llama-3.3-70b-versatile` / `llama-3.1-8b-instant`) -> Gemini (`gemini-3.5-flash-lite`) -> OpenRouter.
- **Web Search Fallback:** Toggleable `Auto / Off` using Gemini Google Search Grounding first, then Tavily (`TAVILY_API_KEY`).
- **Hybrid Memory (Supabase + SQLite):**
  - **Supabase (`server.py:177, 211, 229`):** Semantic `memories` (`match_memories` RPC), `chat_logs`, and `document_chunks` (`match_document_chunks` RPC).
  - **SQLite (`db.py:10, 30-32, 252-301`):** `data/maris.db` for conversation sidebar, multi-profile isolation, "Alam ni MARIS" Memory notes, extension sync, and safe online backup (`server.py:1997-2004`).
- **Document RAG Pipeline (`ingest_manual.py`, `supabase_rag_setup.sql`):**
  - Extracts PDF manuals by section and page with overlap, embeds with `gemini-embedding-001` (`768` dims), and stores in Supabase `document_chunks`.
  - Manual RAG mode answers strictly from retrieved chunks with inline citations like `(Clause 6.1, p.3)`.
- **MCP Server (`mcp_server.py`):**
  - Exposes `search_manual(query)`, `get_section(section_id)`, and `list_sections()` over stdio via `FastMCP("maris-docs")`.

## Docker & MCP Setup
1. Copy `.env.example` to `.env` and fill in your API keys (never commit `.env`).
2. Run `supabase_rag_setup.sql` in Supabase SQL Editor.
3. Start MARIS: `docker compose up -d --build`.
4. Ingest manual: `docker exec -it maris-assistant python /app/ingest_manual.py`.
5. Claude Desktop (`%APPDATA%\Claude\claude_desktop_config.json`) runs `docker exec -i maris-assistant python /app/mcp_server.py`.
