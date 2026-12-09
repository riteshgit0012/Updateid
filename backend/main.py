# uvicorn main:app --reload --port 8000      for backend running.........

import os
import re
import sys
import json
import secrets
import datetime as dt

from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException, Depends, BackgroundTasks
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, EmailStr, Field

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
if BASE_DIR not in sys.path:
    sys.path.insert(0, BASE_DIR)

from auth import (
    check_pw,
    current_user,
    hash_pw,
    make_token,
    parse_dt as _parse_dt,
    public_user,
    utcnow,
)
from db import query, execute, mysql_query, get_conn, to_json_column_value, resolve_user_credentials_id
from bmsparameter import router as bms_router
from lab import router as lab_router
from mailer import send_verification_email, send_reset_email

load_dotenv(os.path.join(BASE_DIR, ".env"))

FRONTEND_URL = os.getenv("FRONTEND_URL", "http://localhost:5173")

app = FastAPI(title="TRC Portal API")
app.add_middleware(
    CORSMiddleware,
    allow_origins=list({
        FRONTEND_URL,
        "https://updateid-black.vercel.app",
        "http://localhost:5173",
        "http://127.0.0.1:5173",
    }),
    allow_origin_regex=r"https://.*\.vercel\.app",
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)
app.include_router(lab_router)
app.include_router(bms_router)

# ------------------------------------------------------------------
#  Helpers
# ------------------------------------------------------------------
USERNAME_RE = re.compile(r"^[A-Za-z0-9_.]{3,30}$")


def issue_verification(user_id: int, email: str, name: str, bg: BackgroundTasks):
    token = secrets.token_urlsafe(32)
    expires = utcnow() + dt.timedelta(hours=24)
    execute("UPDATE users SET verify_token=%s, verify_expires=%s WHERE id=%s",
            (token, expires, user_id))
    link = f"{FRONTEND_URL}/verify-email?token={token}"
    bg.add_task(send_verification_email, email, name, link)


# ------------------------------------------------------------------
#  Auth
# ------------------------------------------------------------------
class RegisterIn(BaseModel):
    name: str = Field(min_length=2, max_length=100)
    username: str
    email: EmailStr
    password: str = Field(min_length=8, max_length=72)


class LoginIn(BaseModel):
    identifier: str  # username ya email
    password: str


class ResendIn(BaseModel):
    email: EmailStr


class ForgotIn(BaseModel):
    identifier: str


class ResetIn(BaseModel):
    token: str
    password: str = Field(min_length=8, max_length=72)


@app.post("/api/register", status_code=201)
def register(data: RegisterIn, bg: BackgroundTasks):
    if not USERNAME_RE.match(data.username):
        raise HTTPException(400, "Username must be 3-30 characters: letters, numbers, _ or .")

    email = data.email.lower()

    # Jo accounts verify hi nahi hue, unhe naye registration se replace hone do
    execute(
        "DELETE FROM users WHERE is_verified=0 AND (LOWER(username)=LOWER(%s) OR email=%s)",
        (data.username, email),
    )

    if query("SELECT id FROM users WHERE LOWER(username)=LOWER(%s)", (data.username,), one=True):
        raise HTTPException(409, "This username is taken")
    if query("SELECT id FROM users WHERE email=%s", (email,), one=True):
        raise HTTPException(409, "An account with this email already exists")

    uid = execute(
        "INSERT INTO users (name, username, email, password_hash) VALUES (%s,%s,%s,%s)",
        (data.name.strip(), data.username, email, hash_pw(data.password)),
    )
    issue_verification(uid, email, data.name.strip(), bg)
    return {"message": "Account created. Check your email to verify it."}


@app.get("/api/verify-email")
def verify_email(token: str):
    user = query(
        "SELECT id, verify_expires, is_verified FROM users WHERE verify_token=%s",
        (token,), one=True,
    )
    if not user:
        raise HTTPException(400, "This verification link is invalid or already used")

    exp = _parse_dt(user["verify_expires"])
    if exp and exp < utcnow():
        raise HTTPException(400, "This link has expired. Request a new one from the sign-in page")

    execute(
        "UPDATE users SET is_verified=1, verify_token=NULL, verify_expires=NULL WHERE id=%s",
        (user["id"],),
    )
    return {"message": "Email verified. You can sign in now."}


@app.post("/api/resend-verification")
def resend(data: ResendIn, bg: BackgroundTasks):
    user = query(
        "SELECT id, name, email, is_verified FROM users WHERE email=%s",
        (data.email.lower(),), one=True,
    )
    if user and not user["is_verified"]:
        issue_verification(user["id"], user["email"], user["name"], bg)
    # same reply either way, taaki email exist karta hai ya nahi ye leak na ho
    return {"message": "If that account needs verification, a new link is on its way."}


@app.post("/api/forgot-password")
def forgot_password(data: ForgotIn, bg: BackgroundTasks):
    ident = data.identifier.strip()
    user = query(
        "SELECT id, name, email FROM users WHERE LOWER(username)=LOWER(%s) OR LOWER(email)=LOWER(%s)",
        (ident, ident), one=True,
    )
    if user:
        token = secrets.token_urlsafe(32)
        expires = utcnow() + dt.timedelta(hours=1)
        execute(
            "UPDATE users SET reset_token=%s, reset_expires=%s WHERE id=%s",
            (token, expires, user["id"]),
        )
        link = f"{FRONTEND_URL}/reset-password?token={token}"
        bg.add_task(send_reset_email, user["email"], user["name"], link)
    return {"message": "If an account matches, a password reset link has been sent to its email."}


@app.post("/api/reset-password")
def reset_password(data: ResetIn):
    user = query(
        "SELECT id, reset_expires FROM users WHERE reset_token=%s",
        (data.token,), one=True,
    )
    if not user:
        raise HTTPException(400, "This reset link is invalid or already used")

    exp = _parse_dt(user["reset_expires"])
    if exp and exp < utcnow():
        raise HTTPException(400, "This reset link has expired. Request a new one.")

    execute(
        "UPDATE users SET password_hash=%s, is_verified=1, verify_token=NULL, verify_expires=NULL, reset_token=NULL, reset_expires=NULL WHERE id=%s",
        (hash_pw(data.password), user["id"]),
    )
    return {"message": "Password updated. You can sign in now."}


@app.post("/api/login")
def login(data: LoginIn):
    ident = data.identifier.strip()
    user = query(
        "SELECT * FROM users WHERE LOWER(username)=LOWER(%s) OR LOWER(email)=LOWER(%s)",
        (ident, ident), one=True,
    )
    if not user or not check_pw(data.password, user["password_hash"]):
        raise HTTPException(401, "Wrong username/email or password")
    if not user["is_verified"]:
        raise HTTPException(403, "Please verify your email first. Check your inbox.")
    return {"token": make_token(user["id"]), "user": public_user(user)}


@app.get("/api/me")
def me(user=Depends(current_user)):
    return public_user(user)


AVATAR_RE = re.compile(r"^(?:preset:[a-z0-9-]{1,30}|data:image/(?:png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+)$")


class ProfileIn(BaseModel):
    name: str = Field(min_length=2, max_length=100)
    avatar: str | None = Field(default=None, max_length=1_500_000)


@app.put("/api/me")
def update_me(data: ProfileIn, user=Depends(current_user)):
    clean_name = data.name.strip()
    avatar = user.get("avatar") or ""
    if data.avatar is not None:
        candidate = data.avatar.strip()
        if candidate and not AVATAR_RE.match(candidate):
            raise HTTPException(400, "Invalid avatar format")
        avatar = candidate
    execute("UPDATE users SET name=%s, avatar=%s WHERE id=%s", (clean_name, avatar or None, user["id"]))
    return {**public_user(user), "name": clean_name, "avatar": avatar}


# ------------------------------------------------------------------
#  EOL ID / Lab ID / BMS Parameter ID  (generic CRUD)
#
#  Apne existing MySQL ke hisab se yaha table aur column names badlo.
#  "fields" ke alawa koi column insert/update nahi ho sakta (safe).
#  "id" primary key column har table me hona chahiye.
# ------------------------------------------------------------------
RESOURCES = {
    "eol": {
        "table": "eol_records",
        "title": "EOL ID",
        "fields": [("eol_id", "EOL ID"), ("description", "Description"), ("status", "Status")],
    },
    "lab": {
        "table": "lab_records",
        "title": "Lab ID",
        "fields": [("lab_id", "Lab ID"), ("description", "Description"), ("status", "Status")],
    },
    "bms": {
        "table": "bms_parameters",
        "title": "BMS Parameter ID",
        "fields": [("bms_id", "BMS ID"), ("parameter", "Parameter"), ("value", "Value"), ("unit", "Unit")],
    },
}


def get_res(name: str):
    if name not in RESOURCES:
        raise HTTPException(404, "Unknown section")
    return RESOURCES[name]


@app.get("/api/eol/batteries")
def list_eol_batteries(q: str = "", user=Depends(current_user)):
    sql = (
        "SELECT batteryName_id, batteryName, batteryType, batteryCategory, status, eolProgram_id "
        "FROM batteryName "
        "WHERE LOWER(TRIM(COALESCE(status, ''))) = 'ok' "
        "AND batteryName IS NOT NULL AND TRIM(batteryName) <> ''"
    )
    params = []
    if q.strip():
        like = f"%{q.strip().lower()}%"
        sql += " AND (LOWER(batteryName) LIKE %s OR CAST(batteryName_id AS CHAR) LIKE %s)"
        params.extend([like, like])
    sql += " ORDER BY batteryName ASC"
    try:
        rows = mysql_query(sql, tuple(params), database=os.getenv("DB_NAME", "master") or "master")
    except Exception as e:
        raise HTTPException(502, f"Couldn't fetch batteries from master database: {e}")
    return {"batteries": rows}


def _parse_single_id_json(raw: str) -> str:
    try:
        parsed = json.loads(raw.strip())
    except Exception:
        raise HTTPException(400, "EOL ID must be valid JSON like [123]")
    if (
        not isinstance(parsed, list)
        or len(parsed) != 1
        or isinstance(parsed[0], bool)
        or not isinstance(parsed[0], int)
    ):
        raise HTTPException(400, "EOL ID must be a JSON array with a single integer, e.g. [123]")
    return json.dumps(parsed)


class EolUpdateIn(BaseModel):
    eol_program_id: str
    comment: str = Field(min_length=1, max_length=70)


@app.get("/api/eol/history")
def list_eol_history(battery_id: int | None = None, user=Depends(current_user)):
    if battery_id is not None:
        rows = query(
            "SELECT id, rds_log_id, battery_id, battery_name, update_type, previous_value, updated_value, comment, username, created_at "
            "FROM eol_update_logs WHERE battery_id=%s ORDER BY id DESC LIMIT 100",
            (battery_id,),
        )
    else:
        rows = query(
            "SELECT id, rds_log_id, battery_id, battery_name, update_type, previous_value, updated_value, comment, username, created_at "
            "FROM eol_update_logs ORDER BY id DESC LIMIT 100"
        )
    return {"history": rows}


@app.put("/api/eol/batteries/{battery_id}/eol-program")
def update_eol_program(battery_id: int, data: EolUpdateIn, user=Depends(current_user)):
    comment = data.comment.strip()
    if not comment:
        raise HTTPException(400, "Comment is required")
    if len(comment) > 70:
        raise HTTPException(400, "Comment must be 70 characters or less")

    new_json = _parse_single_id_json(data.eol_program_id)
    master_db = os.getenv("DB_NAME", "master") or "master"

    conn = None
    try:
        conn = get_conn(database=master_db, autocommit=False)
        with conn.cursor() as cur:
            cur.execute(
                f"SELECT batteryName_id, batteryName, status, eolProgram_id FROM `{master_db}`.`batteryName` WHERE batteryName_id=%s",
                (battery_id,),
            )
            row = cur.fetchone()
            if not row:
                raise HTTPException(404, "Battery not found")
            if (row.get("status") or "").strip().lower() != "ok":
                raise HTTPException(400, "Only batteries with OK status can be updated")

            prev_raw = row.get("eolProgram_id")
            prev_json = to_json_column_value(prev_raw)

            cur.execute(
                f"UPDATE `{master_db}`.`batteryName` SET eolProgram_id=%s WHERE batteryName_id=%s",
                (new_json, battery_id),
            )
            user_cred_id = resolve_user_credentials_id(cur, master_db, user)
            cur.execute(
                "INSERT INTO `vidurLogs`.`id_updation` "
                "(`batteryName_id`, `batteryName`, `update_type`, `Privious_value`, `updated_value`, "
                "`vidurVersion_id`, `userCredentials_id`, `softwareId_id`, `remarks`, `comment`) "
                "VALUES (%s, %s, %s, %s, %s, '1', %s, '1', NULL, %s)",
                (row["batteryName_id"], row["batteryName"], "EOL ID", prev_json, new_json, user_cred_id, comment),
            )
            rds_log_id = cur.lastrowid
        conn.commit()
    except HTTPException:
        if conn:
            conn.rollback()
        raise
    except Exception as e:
        if conn:
            conn.rollback()
        raise HTTPException(502, f"Database update failed: {e}")
    finally:
        if conn:
            conn.close()

    prev_display = str(prev_raw) if prev_raw is not None else "null"
    log_id = execute(
        "INSERT INTO eol_update_logs (rds_log_id, battery_id, battery_name, update_type, previous_value, updated_value, comment, username) "
        "VALUES (%s, %s, %s, %s, %s, %s, %s, %s)",
        (rds_log_id, row["batteryName_id"], row["batteryName"], "EOL ID", prev_display, new_json, comment, user["username"]),
    )
    entry = query(
        "SELECT id, rds_log_id, battery_id, battery_name, update_type, previous_value, updated_value, comment, username, created_at "
        "FROM eol_update_logs WHERE id=%s",
        (log_id,),
        one=True,
    )
    return {
        "battery": {
            "batteryName_id": row["batteryName_id"],
            "batteryName": row["batteryName"],
            "eolProgram_id": new_json,
        },
        "log": entry,
    }


@app.get("/api/data/{name}")
def list_rows(name: str, q: str = "", user=Depends(current_user)):
    r = get_res(name)
    cols = [f for f, _ in r["fields"]]
    sql = f"SELECT id, {', '.join(cols)} FROM {r['table']}"
    params = ()
    if q:
        sql += " WHERE " + " OR ".join(f"{c} LIKE %s" for c in cols)
        params = tuple(f"%{q}%" for _ in cols)
    sql += " ORDER BY id DESC LIMIT 500"
    return {
        "title": r["title"],
        "fields": [{"key": k, "label": l} for k, l in r["fields"]],
        "rows": query(sql, params),
    }


def clean_payload(r, body: dict):
    keys = [f for f, _ in r["fields"]]
    vals = {k: (str(body.get(k, "")).strip() or None) for k in keys}
    if not vals[keys[0]]:
        raise HTTPException(400, f"{r['fields'][0][1]} is required")
    return vals


@app.post("/api/data/{name}", status_code=201)
def create_row(name: str, body: dict, user=Depends(current_user)):
    r = get_res(name)
    vals = clean_payload(r, body)
    cols = list(vals)
    try:
        new_id = execute(
            f"INSERT INTO {r['table']} ({', '.join(cols)}) VALUES ({', '.join(['%s'] * len(cols))})",
            tuple(vals.values()),
        )
    except Exception as e:
        if "Duplicate" in str(e) or "UNIQUE" in str(e):
            raise HTTPException(409, "This ID already exists")
        raise
    return {"id": new_id, **vals}


@app.put("/api/data/{name}/{row_id}")
def update_row(name: str, row_id: int, body: dict, user=Depends(current_user)):
    r = get_res(name)
    vals = clean_payload(r, body)
    sets = ", ".join(f"{c}=%s" for c in vals)
    execute(f"UPDATE {r['table']} SET {sets} WHERE id=%s", (*vals.values(), row_id))
    return {"id": row_id, **vals}


@app.delete("/api/data/{name}/{row_id}")
def delete_row(name: str, row_id: int, user=Depends(current_user)):
    r = get_res(name)
    execute(f"DELETE FROM {r['table']} WHERE id=%s", (row_id,))
    return {"ok": True}


@app.get("/")
def root():
    return {"ok": True, "service": "TRC Portal API", "health": "/api/health"}


@app.get("/api/health")
def health():
    return {"ok": True}


if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="127.0.0.1", port=int(os.getenv("PORT", "8000")))