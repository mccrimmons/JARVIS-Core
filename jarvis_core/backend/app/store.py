import os, sqlite3, json
from pathlib import Path
from datetime import datetime, timezone

DB_PATH = Path(os.getenv("JARVIS_DB_PATH", "/data/jarvis.sqlite3"))

def connect():
    DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    db = sqlite3.connect(DB_PATH)
    db.row_factory = sqlite3.Row
    db.execute("PRAGMA journal_mode=WAL")
    db.execute("""CREATE TABLE IF NOT EXISTS messages (
        id TEXT PRIMARY KEY, conversation_id TEXT NOT NULL, role TEXT NOT NULL,
        content TEXT NOT NULL, provider TEXT NOT NULL, created_at TEXT NOT NULL
    )""")
    db.execute("CREATE INDEX IF NOT EXISTS idx_messages_conversation ON messages(conversation_id, provider, created_at)")
    db.execute("""CREATE TABLE IF NOT EXISTS pending_actions (id TEXT PRIMARY KEY, payload TEXT NOT NULL, expires_at REAL NOT NULL)""")
    db.commit()
    return db

def add_message(conversation_id, role, content, provider, message_id):
    now = datetime.now(timezone.utc).isoformat()
    with connect() as db:
        db.execute("INSERT OR REPLACE INTO messages VALUES(?,?,?,?,?,?)",
                   (message_id, conversation_id, role, content, provider, now))
    return now

def delete_message(message_id):
    """Remove a user turn when generation fails so it cannot poison later prompts."""
    with connect() as db:
        db.execute("DELETE FROM messages WHERE id=?", (message_id,))


def recent_messages(conversation_id, provider=None, limit=12):
    """Return chronological history, excluding local-only assistant replies from cloud."""
    query = "SELECT role, content FROM messages WHERE conversation_id=?"
    params = [conversation_id]
    if provider == "cloud":
        query += " AND provider='cloud'"
    elif provider == "local":
        query += " AND provider IN ('local', 'home_assistant')"
    query += " ORDER BY created_at DESC LIMIT ?"
    params.append(limit)
    with connect() as db:
        rows = db.execute(query, params).fetchall()
    return [{"role": r["role"], "content": r["content"]} for r in reversed(rows)]


def save_pending_action(action_id, payload, expires_at):
    import json
    with connect() as db:
        db.execute("INSERT OR REPLACE INTO pending_actions(id,payload,expires_at) VALUES(?,?,?)",
                   (action_id, json.dumps(payload), expires_at))


def consume_pending_action(action_id):
    import json, time
    with connect() as db:
        db.execute("BEGIN IMMEDIATE")
        row = db.execute("SELECT payload,expires_at FROM pending_actions WHERE id=?", (action_id,)).fetchone()
        if row is None:
            return None
        db.execute("DELETE FROM pending_actions WHERE id=?", (action_id,))
        return json.loads(row["payload"]) if row["expires_at"] > time.time() else None


def list_conversations(limit=30):
    with connect() as db:
        rows = db.execute("""SELECT conversation_id, MAX(created_at) AS last_message,
            COUNT(*) AS message_count FROM messages GROUP BY conversation_id
            ORDER BY last_message DESC LIMIT ?""", (limit,)).fetchall()
    return [dict(row) for row in rows]


def conversation_history(conversation_id):
    with connect() as db:
        rows = db.execute(
            "SELECT id, role, content, provider, created_at FROM messages WHERE conversation_id=? ORDER BY created_at ASC",
            (conversation_id,)
        ).fetchall()
    return [{
        "id": row["id"], "role": row["role"], "content": row["content"],
        "provider": row["provider"],
        "timestamp": int(datetime.fromisoformat(row["created_at"]).timestamp() * 1000)
    } for row in rows]
