import os
import json
import time
import queue
import sqlite3
import threading
import datetime as dt
from contextlib import contextmanager

import pymysql
from pymysql.cursors import DictCursor
from dotenv import load_dotenv

load_dotenv(os.path.join(os.path.dirname(os.path.abspath(__file__)), ".env"))

# USE_SQLITE=true ho ya DB_NAME khali ho, to local SQLite file (dev.db) use hogi
USE_SQLITE = os.getenv("USE_SQLITE", "").lower() in ("1", "true", "yes") or not os.getenv("DB_NAME")
SQLITE_PATH = os.path.join(os.path.dirname(os.path.abspath(__file__)), "dev.db")

SQLITE_SCHEMA = """
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  username TEXT NOT NULL UNIQUE,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  is_verified INTEGER NOT NULL DEFAULT 0,
  verify_token TEXT,
  verify_expires TEXT,
  reset_token TEXT,
  reset_expires TEXT,
  avatar TEXT,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS eol_records (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  eol_id TEXT NOT NULL UNIQUE, description TEXT, status TEXT,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS lab_records (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  lab_id TEXT NOT NULL UNIQUE, description TEXT, status TEXT,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS bms_parameters (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  bms_id TEXT NOT NULL, parameter TEXT NOT NULL, value TEXT, unit TEXT,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS eol_update_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  rds_log_id INTEGER,
  battery_id INTEGER NOT NULL,
  battery_name TEXT NOT NULL,
  update_type TEXT NOT NULL,
  previous_value TEXT,
  updated_value TEXT NOT NULL,
  comment TEXT NOT NULL,
  username TEXT NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS lab_update_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  rds_log_id INTEGER,
  battery_id INTEGER NOT NULL,
  battery_name TEXT NOT NULL,
  update_type TEXT NOT NULL,
  previous_value TEXT,
  updated_value TEXT NOT NULL,
  comment TEXT NOT NULL,
  username TEXT NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS bms_update_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  rds_log_id INTEGER,
  battery_id INTEGER NOT NULL,
  battery_name TEXT NOT NULL,
  update_type TEXT NOT NULL,
  previous_value TEXT,
  updated_value TEXT NOT NULL,
  comment TEXT NOT NULL,
  username TEXT NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
"""


_SQLITE_READY = False
_SQLITE_LOCK = threading.Lock()


def _ensure_sqlite_schema(conn):
    global _SQLITE_READY
    if _SQLITE_READY:
        return
    with _SQLITE_LOCK:
        if _SQLITE_READY:
            return
        conn.executescript(SQLITE_SCHEMA)
        cols = {r["name"] for r in conn.execute("PRAGMA table_info(users)").fetchall()}
        for col in ("reset_token", "reset_expires", "avatar"):
            if col not in cols:
                conn.execute(f"ALTER TABLE users ADD COLUMN {col} TEXT")
        _SQLITE_READY = True


def _sqlite_conn():
    conn = sqlite3.connect(SQLITE_PATH, timeout=10)
    conn.row_factory = sqlite3.Row
    _ensure_sqlite_schema(conn)
    return conn


def _sqlite_params(params):
    return tuple(
        p.strftime("%Y-%m-%d %H:%M:%S") if isinstance(p, dt.datetime) else p
        for p in params
    )


_POOL_LOCK = threading.Lock()
_MYSQL_POOLS: dict[str, queue.LifoQueue] = {}
_CACHE_LOCK = threading.Lock()
_TTL_CACHE: dict[tuple, tuple[float, object]] = {}


def cache_get(key: tuple):
    now = time.monotonic()
    with _CACHE_LOCK:
        entry = _TTL_CACHE.get(key)
        if not entry:
            return None
        expires_at, value = entry
        if expires_at <= now:
            _TTL_CACHE.pop(key, None)
            return None
        return value


def cache_set(key: tuple, value, ttl: float = 20.0):
    expires_at = time.monotonic() + ttl
    with _CACHE_LOCK:
        if len(_TTL_CACHE) > 256:
            now = time.monotonic()
            expired = [k for k, (exp, _) in _TTL_CACHE.items() if exp <= now]
            for k in expired:
                _TTL_CACHE.pop(k, None)
        _TTL_CACHE[key] = (expires_at, value)


def cache_invalidate(*prefixes: str):
    with _CACHE_LOCK:
        if not prefixes:
            _TTL_CACHE.clear()
            return
        for k in [k for k in _TTL_CACHE if k and k[0] in prefixes]:
            _TTL_CACHE.pop(k, None)


def _get_pool(db_key: str) -> queue.LifoQueue:
    with _POOL_LOCK:
        pool = _MYSQL_POOLS.get(db_key)
        if pool is None:
            pool = queue.LifoQueue(maxsize=6)
            _MYSQL_POOLS[db_key] = pool
        return pool


def get_conn(database=None, autocommit=True):
    return pymysql.connect(
        host=os.getenv("DB_HOST", "localhost"),
        port=int(os.getenv("DB_PORT", "3306")),
        user=os.getenv("DB_USER", "root"),
        password=os.getenv("DB_PASSWORD", ""),
        database=database or os.getenv("DB_NAME", ""),
        cursorclass=DictCursor,
        autocommit=autocommit,
        charset="utf8mb4",
        connect_timeout=10,
    )


@contextmanager
def mysql_conn(database=None, conn_factory=None):
    if conn_factory is not None and conn_factory is not get_conn:
        conn = conn_factory(database=database)
        try:
            yield conn
        finally:
            conn.close()
        return

    db_key = database or os.getenv("DB_NAME", "")
    pool = _get_pool(db_key)
    conn = None
    try:
        conn = pool.get_nowait()
        conn.ping(reconnect=True)
    except Exception:
        if conn is not None:
            try:
                conn.close()
            except Exception:
                pass
        conn = get_conn(database=database, autocommit=True)

    broken = False
    try:
        yield conn
    except Exception:
        broken = True
        raise
    finally:
        if broken:
            try:
                conn.close()
            except Exception:
                pass
        else:
            try:
                pool.put_nowait(conn)
            except queue.Full:
                try:
                    conn.close()
                except Exception:
                    pass


def mysql_query(sql, params=(), one=False, database=None):
    with mysql_conn(database=database) as conn:
        with conn.cursor() as cur:
            cur.execute(sql, params)
            rows = cur.fetchall()
            return (rows[0] if rows else None) if one else rows


def fetch_battery_list(
    cache_prefix: str,
    columns: str,
    q: str = "",
    ok_only: bool = True,
    query_fn=None,
    ttl: float = 20.0,
):
    clean_q = q.strip().lower()
    cache_key = (cache_prefix, clean_q)
    cached = cache_get(cache_key)
    if cached is not None:
        return cached

    sql = f"SELECT {columns} FROM batteryName WHERE batteryName IS NOT NULL AND TRIM(batteryName) <> ''"
    if ok_only:
        sql += " AND LOWER(TRIM(COALESCE(status, ''))) = 'ok'"
    params = []
    if clean_q:
        like = f"%{clean_q}%"
        sql += " AND (LOWER(batteryName) LIKE %s OR CAST(batteryName_id AS CHAR) LIKE %s)"
        params.extend([like, like])
    sql += " ORDER BY batteryName ASC"

    fn = query_fn or mysql_query
    rows = fn(sql, tuple(params), database=os.getenv("DB_NAME", "master") or "master")
    cache_set(cache_key, rows, ttl=ttl)
    return rows


def query(sql, params=(), one=False):
    if USE_SQLITE:
        conn = _sqlite_conn()
        try:
            rows = [dict(r) for r in conn.execute(sql.replace("%s", "?"), _sqlite_params(params)).fetchall()]
            return (rows[0] if rows else None) if one else rows
        finally:
            conn.close()
    return mysql_query(sql, params, one=one)


def parse_json_safe(val):
    if val is None:
        return None
    if isinstance(val, (list, dict, int, float, bool)):
        return val
    text = str(val).strip()
    if not text:
        return None
    try:
        return json.loads(text)
    except Exception:
        return text


def to_json_column_value(val):
    if val is None:
        return None
    if isinstance(val, (list, dict, int, float, bool)):
        return json.dumps(val)
    text = str(val).strip()
    if not text:
        return None
    try:
        json.loads(text)
        return text
    except Exception:
        return json.dumps(text)


def resolve_user_credentials_id(cur, master_db: str, app_user: dict, fallback_id: int | None = None) -> int | None:
    uname = (app_user.get("username") or "").strip().lower()
    if uname in ("ritesh001", "ritesh01"):
        return 135
    cur.execute(
        f"SELECT userCredentials_id FROM `{master_db}`.`userCredentials` "
        "WHERE LOWER(userName)=%s OR (email <> '' AND LOWER(email)=%s) LIMIT 1",
        (uname, (app_user.get("email") or "").strip().lower()),
    )
    found = cur.fetchone()
    if found:
        return int(found["userCredentials_id"])
    return int(fallback_id) if fallback_id is not None else None


def _format_log_value(val, extract_bms_id: bool) -> str:
    if val is None:
        return "null"
    if extract_bms_id:
        try:
            parsed = json.loads(val) if isinstance(val, str) else val
            if isinstance(parsed, dict) and parsed.get("bms_id") is not None:
                return f"ID: {parsed['bms_id']}"
        except Exception:
            pass
    return str(val) if isinstance(val, str) else json.dumps(val)


def fetch_id_updation_history(
    update_type: str,
    local_table: str,
    battery_id: int | None = None,
    extract_bms_id: bool = False,
):
    allowed_tables = {"eol_update_logs", "lab_update_logs", "bms_update_logs"}
    if local_table not in allowed_tables:
        raise ValueError("Invalid log table")

    if battery_id is not None:
        local_rows = query(
            f"SELECT id, rds_log_id, battery_id, battery_name, update_type, previous_value, updated_value, comment, username, created_at "
            f"FROM {local_table} WHERE battery_id=%s ORDER BY id DESC LIMIT 100",
            (battery_id,),
        )
    else:
        local_rows = query(
            f"SELECT id, rds_log_id, battery_id, battery_name, update_type, previous_value, updated_value, comment, username, created_at "
            f"FROM {local_table} ORDER BY id DESC LIMIT 100"
        )
    local_by_rds_id = {r["rds_log_id"]: r["username"] for r in local_rows if r.get("rds_log_id") is not None}

    master_db = os.getenv("DB_NAME", "master") or "master"
    sql = (
        "SELECT l.id, l.batteryName_id AS battery_id, l.batteryName AS battery_name, "
        "l.update_type, l.Privious_value AS previous_value, l.updated_value, "
        "l.comment, l.userCredentials_id, u.userName AS rds_username, l.date_created AS created_at "
        "FROM `vidurLogs`.`id_updation` l "
        f"LEFT JOIN `{master_db}`.`userCredentials` u ON u.userCredentials_id = l.userCredentials_id "
        "WHERE l.update_type = %s"
    )
    params = [update_type]
    if battery_id is not None:
        sql += " AND l.batteryName_id = %s"
        params.append(battery_id)
    sql += " ORDER BY l.id DESC LIMIT 100"

    try:
        rds_rows = mysql_query(sql, tuple(params), database=master_db)
    except Exception:
        return local_rows

    out = []
    for r in rds_rows:
        uname = (
            local_by_rds_id.get(r["id"])
            or ("ritesh001" if r.get("userCredentials_id") == 135 else (r.get("rds_username") or "—"))
        )
        out.append({
            "id": r["id"],
            "rds_log_id": r["id"],
            "battery_id": r["battery_id"],
            "battery_name": r["battery_name"],
            "update_type": r["update_type"],
            "previous_value": _format_log_value(r.get("previous_value"), extract_bms_id),
            "updated_value": _format_log_value(r.get("updated_value"), extract_bms_id),
            "comment": r.get("comment") or "",
            "username": uname,
            "created_at": str(r.get("created_at") or ""),
        })
    return out


def execute(sql, params=()):
    if USE_SQLITE:
        conn = _sqlite_conn()
        try:
            cur = conn.execute(sql.replace("%s", "?"), _sqlite_params(params))
            conn.commit()
            return cur.lastrowid
        finally:
            conn.close()
    conn = get_conn()
    try:
        with conn.cursor() as cur:
            cur.execute(sql, params)
            return cur.lastrowid
    finally:
        conn.close()