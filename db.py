import os
import re
import sqlite3
import uuid
from datetime import datetime, timezone
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent
DATA_DIR = BASE_DIR / "data"
DB_PATH = DATA_DIR / "maris.db"

_SENSITIVE_RE = re.compile(
    r"(sk-[A-Za-z0-9]{16,}|gsk_[A-Za-z0-9]{16,}|AIza[0-9A-Za-z\-_]{20,}|"
    r"AKIA[0-9A-Z]{16}|Bearer\s+[A-Za-z0-9\-._~+/]+=*|"
    r"\b(password|passcode|pin\s*code|api[_\s-]*key|secret[_\s-]*key|bank\s*account|"
    r"credit\s*card|cvv|tin\s*number|sss\s*number|philhealth|pag-?ibig|passport\s*no)\b|"
    r"\b\d{4}[\s-]?\d{4}[\s-]?\d{4,}\b)",
    re.IGNORECASE,
)


def now_iso() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def is_sensitive_memory(text: str) -> bool:
    return bool(_SENSITIVE_RE.search(text or ""))


def get_conn() -> sqlite3.Connection:
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(str(DB_PATH), check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA journal_mode=WAL;")
    conn.execute("PRAGMA foreign_keys=ON;")
    return conn


def init_db():
    conn = get_conn()
    try:
        conn.executescript(
            """
            CREATE TABLE IF NOT EXISTS conversations (
                id TEXT PRIMARY KEY,
                profile TEXT NOT NULL,
                title TEXT NOT NULL,
                source TEXT NOT NULL DEFAULT 'web',
                site_key TEXT NOT NULL DEFAULT '',
                summary TEXT NOT NULL DEFAULT '',
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            );
            CREATE INDEX IF NOT EXISTS idx_conv_profile_updated
                ON conversations(profile, updated_at DESC);
            CREATE INDEX IF NOT EXISTS idx_conv_site
                ON conversations(profile, source, site_key);

            CREATE TABLE IF NOT EXISTS messages (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                conversation_id TEXT NOT NULL,
                role TEXT NOT NULL,
                text TEXT NOT NULL,
                model_used TEXT NOT NULL DEFAULT '',
                source TEXT NOT NULL DEFAULT 'web',
                created_at TEXT NOT NULL,
                FOREIGN KEY (conversation_id) REFERENCES conversations(id) ON DELETE CASCADE
            );
            CREATE INDEX IF NOT EXISTS idx_msg_conv
                ON messages(conversation_id, id ASC);

            CREATE TABLE IF NOT EXISTS memory_notes (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                profile TEXT NOT NULL,
                category TEXT NOT NULL DEFAULT 'general',
                content TEXT NOT NULL,
                updated_at TEXT NOT NULL
            );
            CREATE INDEX IF NOT EXISTS idx_mem_profile
                ON memory_notes(profile, updated_at DESC);
            """
        )
        conn.commit()
    finally:
        conn.close()


def auto_title_from_text(text: str, source: str = "web", page_title: str = "") -> str:
    if source == "extension" and (page_title or "").strip():
        clean_pt = re.sub(r"\s+", " ", page_title).strip()
        if len(clean_pt) > 48:
            clean_pt = clean_pt[:45].rstrip() + "..."
        return f"Ext · {clean_pt}"
    clean = re.sub(r"\[ACTIVE BROWSER PAGE CONTEXT\][\s\S]*$", "", text or "").strip()
    clean = re.sub(r"\s+", " ", clean)
    words = [w for w in clean.split(" ") if w][:6]
    if not words:
        return "New Chat"
    title = " ".join(words)
    if len(title) > 52:
        title = title[:49].rstrip() + "..."
    return title


def list_conversations(profile: str, q: str = "", source: str = "") -> list:
    conn = get_conn()
    try:
        sql = """
            SELECT c.id, c.profile, c.title, c.source, c.site_key, c.summary,
                   c.created_at, c.updated_at, COUNT(m.id) AS message_count
            FROM conversations c
            LEFT JOIN messages m ON m.conversation_id = c.id
            WHERE c.profile = ?
        """
        params = [profile]
        if source:
            sql += " AND c.source = ?"
            params.append(source)
        if q:
            like = f"%{q.strip()}%"
            sql += " AND (c.title LIKE ? OR EXISTS (SELECT 1 FROM messages m2 WHERE m2.conversation_id = c.id AND m2.text LIKE ?))"
            params.extend([like, like])
        sql += " GROUP BY c.id ORDER BY c.updated_at DESC LIMIT 100"
        rows = conn.execute(sql, params).fetchall()
        return [dict(r) for r in rows]
    finally:
        conn.close()


def get_conversation(conv_id: str, profile: str = "") -> dict | None:
    conn = get_conn()
    try:
        if profile:
            row = conn.execute("SELECT * FROM conversations WHERE id = ? AND profile = ?", (conv_id, profile)).fetchone()
        else:
            row = conn.execute("SELECT * FROM conversations WHERE id = ?", (conv_id,)).fetchone()
        return dict(row) if row else None
    finally:
        conn.close()


def find_by_site_key(profile: str, site_key: str) -> dict | None:
    if not site_key:
        return None
    conn = get_conn()
    try:
        row = conn.execute(
            "SELECT * FROM conversations WHERE profile = ? AND source = 'extension' AND site_key = ? ORDER BY updated_at DESC LIMIT 1",
            (profile, site_key),
        ).fetchone()
        return dict(row) if row else None
    finally:
        conn.close()


def create_conversation(profile: str, title: str = "New Chat", source: str = "web", site_key: str = "") -> dict:
    conn = get_conn()
    ts = now_iso()
    cid = str(uuid.uuid4())[:12]
    try:
        conn.execute(
            "INSERT INTO conversations (id, profile, title, source, site_key, summary, created_at, updated_at) VALUES (?, ?, ?, ?, ?, '', ?, ?)",
            (cid, profile, title or "New Chat", source or "web", site_key or "", ts, ts),
        )
        conn.commit()
        return {"id": cid, "profile": profile, "title": title or "New Chat", "source": source or "web", "site_key": site_key or "", "summary": "", "created_at": ts, "updated_at": ts}
    finally:
        conn.close()


def rename_conversation(conv_id: str, profile: str, title: str) -> bool:
    conn = get_conn()
    try:
        cur = conn.execute(
            "UPDATE conversations SET title = ?, updated_at = ? WHERE id = ? AND profile = ?",
            ((title or "New Chat").strip()[:120], now_iso(), conv_id, profile),
        )
        conn.commit()
        return cur.rowcount > 0
    finally:
        conn.close()


def delete_conversation(conv_id: str, profile: str) -> bool:
    conn = get_conn()
    try:
        cur = conn.execute("DELETE FROM conversations WHERE id = ? AND profile = ?", (conv_id, profile))
        conn.commit()
        return cur.rowcount > 0
    finally:
        conn.close()


def update_conversation_summary(conv_id: str, summary: str):
    conn = get_conn()
    try:
        conn.execute("UPDATE conversations SET summary = ? WHERE id = ?", ((summary or "")[:1200], conv_id))
        conn.commit()
    finally:
        conn.close()


def get_messages(conv_id: str, limit: int = 0) -> list:
    conn = get_conn()
    try:
        if limit and limit > 0:
            rows = conn.execute(
                "SELECT * FROM (SELECT * FROM messages WHERE conversation_id = ? ORDER BY id DESC LIMIT ?) sub ORDER BY id ASC",
                (conv_id, limit),
            ).fetchall()
        else:
            rows = conn.execute("SELECT * FROM messages WHERE conversation_id = ? ORDER BY id ASC", (conv_id,)).fetchall()
        return [dict(r) for r in rows]
    finally:
        conn.close()


def append_message(conv_id: str, role: str, text: str, model_used: str = "", source: str = "web", created_at: str = "") -> dict:
    conn = get_conn()
    ts = created_at or now_iso()
    try:
        cur = conn.execute(
            "INSERT INTO messages (conversation_id, role, text, model_used, source, created_at) VALUES (?, ?, ?, ?, ?, ?)",
            (conv_id, role, text, model_used or "", source or "web", ts),
        )
        conn.execute("UPDATE conversations SET updated_at = ? WHERE id = ?", (now_iso(), conv_id))
        conn.commit()
        return {"id": cur.lastrowid, "conversation_id": conv_id, "role": role, "text": text, "model_used": model_used or "", "source": source or "web", "created_at": ts}
    finally:
        conn.close()


def build_running_summary(conv_id: str) -> str:
    """Create a short deterministic running summary of messages older than the last 20."""
    msgs = get_messages(conv_id)
    if len(msgs) <= 20:
        return ""
    older = msgs[:-20]
    snippets = []
    for m in older[-16:]:
        who = "User" if m["role"] == "user" else "MARIS"
        txt = re.sub(r"\s+", " ", (m["text"] or "").split("[ACTIVE BROWSER PAGE CONTEXT]")[0]).strip()
        if txt:
            snippets.append(f"{who}: {txt[:90]}")
    summary = " | ".join(snippets)[:900]
    update_conversation_summary(conv_id, summary)
    return summary


# --- Memory Notes ("Alam ni MARIS") ---

def list_memory(profile: str) -> list:
    conn = get_conn()
    try:
        rows = conn.execute(
            "SELECT id, profile, category, content, updated_at FROM memory_notes WHERE profile = ? ORDER BY updated_at DESC, id DESC",
            (profile,),
        ).fetchall()
        return [dict(r) for r in rows]
    finally:
        conn.close()


def add_memory(profile: str, content: str, category: str = "general") -> dict:
    clean = re.sub(r"\s+", " ", (content or "")).strip()[:600]
    if not clean:
        raise ValueError("Empty memory note.")
    if is_sensitive_memory(clean):
        raise ValueError("Cannot save passwords, API keys, bank, or ID numbers to Memory.")
    conn = get_conn()
    ts = now_iso()
    try:
        cur = conn.execute(
            "INSERT INTO memory_notes (profile, category, content, updated_at) VALUES (?, ?, ?, ?)",
            (profile, (category or "general")[:32], clean, ts),
        )
        conn.commit()
        return {"id": cur.lastrowid, "profile": profile, "category": category or "general", "content": clean, "updated_at": ts}
    finally:
        conn.close()


def update_memory(note_id: int, profile: str, content: str, category: str = "general") -> bool:
    clean = re.sub(r"\s+", " ", (content or "")).strip()[:600]
    if not clean:
        raise ValueError("Empty memory note.")
    if is_sensitive_memory(clean):
        raise ValueError("Cannot save passwords, API keys, bank, or ID numbers to Memory.")
    conn = get_conn()
    try:
        cur = conn.execute(
            "UPDATE memory_notes SET content = ?, category = ?, updated_at = ? WHERE id = ? AND profile = ?",
            (clean, (category or "general")[:32], now_iso(), note_id, profile),
        )
        conn.commit()
        return cur.rowcount > 0
    finally:
        conn.close()


def delete_memory(note_id: int, profile: str) -> bool:
    conn = get_conn()
    try:
        cur = conn.execute("DELETE FROM memory_notes WHERE id = ? AND profile = ?", (note_id, profile))
        conn.commit()
        return cur.rowcount > 0
    finally:
        conn.close()
