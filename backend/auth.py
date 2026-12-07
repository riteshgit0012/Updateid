import os
import datetime as dt

import bcrypt
import jwt
from dotenv import load_dotenv
from fastapi import HTTPException, Header

from db import query

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
load_dotenv(os.path.join(BASE_DIR, ".env"))

JWT_SECRET = os.getenv("JWT_SECRET", "dev-secret-change-me")
JWT_EXPIRE_HOURS = int(os.getenv("JWT_EXPIRE_HOURS", "12"))


def utcnow() -> dt.datetime:
    return dt.datetime.now(dt.timezone.utc).replace(tzinfo=None)


def parse_dt(val):
    if isinstance(val, str):
        return dt.datetime.strptime(val[:19], "%Y-%m-%d %H:%M:%S")
    return val


def hash_pw(pw: str) -> str:
    return bcrypt.hashpw(pw.encode()[:72], bcrypt.gensalt()).decode()


def check_pw(pw: str, hashed: str) -> bool:
    return bcrypt.checkpw(pw.encode()[:72], hashed.encode())


def make_token(user_id: int) -> str:
    exp = utcnow() + dt.timedelta(hours=JWT_EXPIRE_HOURS)
    return jwt.encode({"sub": str(user_id), "exp": exp}, JWT_SECRET, algorithm="HS256")


def current_user(authorization: str = Header(default="")):
    if not authorization.startswith("Bearer "):
        raise HTTPException(401, "Please sign in")
    try:
        data = jwt.decode(authorization[7:], JWT_SECRET, algorithms=["HS256"])
    except jwt.PyJWTError:
        raise HTTPException(401, "Session expired. Please sign in again")
    user = query(
        "SELECT id, name, username, email, avatar, is_verified, created_at FROM users WHERE id=%s",
        (int(data["sub"]),), one=True,
    )
    if not user:
        raise HTTPException(401, "Account not found")
    return user


def public_user(u):
    return {
        "id": u["id"], "name": u["name"], "username": u["username"],
        "email": u["email"], "avatar": u.get("avatar") or "",
        "created_at": str(u.get("created_at", "")),
    }
