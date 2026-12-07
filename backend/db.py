import os
import json
import sqlite3
import datetime as dt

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


def _sqlite_conn():
    conn = sqlite3.connect(SQLITE_PATH)
    conn.row_factory = sqlite3.Row
    conn.executescript(SQLITE_SCHEMA)
    cols = {r["name"] for r in conn.execute("PRAGMA table_info(users)").fetchall()}
    for col in ("reset_token", "reset_expires", "avatar"):
        if col not in cols:
            conn.execute(f"ALTER TABLE users ADD COLUMN {col} TEXT")
    return conn


def _sqlite_params(params):
    return tuple(
        p.strftime("%Y-%m-%d %H:%M:%S") if isinstance(p, dt.datetime) else p
        for p in params
    )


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


def mysql_query(sql, params=(), one=False, database=None):
    conn = get_conn(database=database)
    try:
        with conn.cursor() as cur:
            cur.execute(sql, params)
            rows = cur.fetchall()
            return (rows[0] if rows else None) if one else rows
    finally:
        conn.close()


def query(sql, params=(), one=False):
    if USE_SQLITE:
        conn = _sqlite_conn()
        try:
            rows = [dict(r) for r in conn.execute(sql.replace("%s", "?"), _sqlite_params(params)).fetchall()]
            return (rows[0] if rows else None) if one else rows
        finally:
            conn.close()
    return mysql_query(sql, params, one=one)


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