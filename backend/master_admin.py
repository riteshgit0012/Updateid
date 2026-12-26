import os
import hmac
import json

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from auth import current_user
from db import get_conn, mysql_query, parse_json_safe

router = APIRouter(prefix="/api", tags=["master-admin"])

BATTERY_JSON_FIELDS = (
    "specialAccessJson",
    "bcJson",
    "stackConditionsJson",
    "laserMarkingJson",
    "iqcJson",
    "chargeDischargeJson",
    "topCoverTighteningJson",
    "pdiJson",
)

BATTERY_SELECT_COLS = (
    "batteryName_id, batteryName, status, specialAccessJson, batteryType, bmsParameters_id, "
    "batteryCategory, cellTypeCode, bcJson, bmsName, dbcFileName, stackConditionsJson, "
    "laserMarkingJson, iqcJson, chargeDischargeJson, topCoverTighteningJson, pdiJson"
)


def _validate_optional_json(raw: str | None, field_name: str):
    if raw is None:
        return None, None
    text = raw.strip()
    if not text or text.lower() == "null":
        return None, None
    try:
        parsed = json.loads(text)
    except Exception:
        raise HTTPException(400, f"{field_name} must be valid JSON (or empty for null)")
    return json.dumps(parsed), parsed


class PasscodeIn(BaseModel):
    passcode: str


@router.post("/master-admin/verify-passcode")
def verify_master_passcode(data: PasscodeIn, user=Depends(current_user)):
    expected = os.getenv("MASTER_ADMIN_PASSCODE", "0025")
    if not hmac.compare_digest(data.passcode.strip(), expected):
        raise HTTPException(403, "Incorrect password")
    return {"ok": True}


class MasterUserUpdateIn(BaseModel):
    userName: str = Field(min_length=1, max_length=25)
    password: str = Field(min_length=1, max_length=25)
    status: str = Field(min_length=1, max_length=45)
    specialAccessJson: str | None = None


class BatteryInfoUpdateIn(BaseModel):
    batteryName: str = Field(min_length=1, max_length=50)
    batteryType: str | None = Field(default=None, max_length=20)
    bmsParameters_id: int | None = None
    batteryCategory: str | None = Field(default=None, max_length=20)
    cellTypeCode: str | None = Field(default=None, max_length=15)
    bmsName: str | None = Field(default=None, max_length=25)
    dbcFileName: str | None = Field(default=None, max_length=50)
    specialAccessJson: str | None = None
    bcJson: str | None = None
    stackConditionsJson: str | None = None
    laserMarkingJson: str | None = None
    iqcJson: str | None = None
    chargeDischargeJson: str | None = None
    topCoverTighteningJson: str | None = None
    pdiJson: str | None = None


@router.get("/master-users")
def list_master_users(q: str = "", user=Depends(current_user)):
    master_db = os.getenv("DB_NAME", "master") or "master"
    sql = (
        "SELECT userCredentials_id, userName, password, status, specialAccessJson "
        "FROM userCredentials"
    )
    params = []
    if q.strip():
        like = f"%{q.strip().lower()}%"
        sql += " WHERE LOWER(userName) LIKE %s OR CAST(userCredentials_id AS CHAR) LIKE %s"
        params.extend([like, like])
    sql += " ORDER BY userCredentials_id DESC"
    try:
        rows = mysql_query(sql, tuple(params), database=master_db)
    except Exception as e:
        raise HTTPException(502, f"Couldn't fetch users from master database: {e}")
    return {"users": rows}


@router.put("/master-users/{user_cred_id}")
def update_master_user(user_cred_id: int, data: MasterUserUpdateIn, user=Depends(current_user)):
    uname = data.userName.strip()
    pw = data.password.strip()
    st = data.status.strip()
    if not uname or not pw or not st:
        raise HTTPException(400, "userName, password, and status are required")

    special_json, special_parsed = _validate_optional_json(data.specialAccessJson, "specialAccessJson")
    master_db = os.getenv("DB_NAME", "master") or "master"
    conn = None
    try:
        conn = get_conn(database=master_db, autocommit=False)
        with conn.cursor() as cur:
            cur.execute(
                f"SELECT userCredentials_id, userName, password, status, specialAccessJson "
                f"FROM `{master_db}`.`userCredentials` WHERE userCredentials_id=%s",
                (user_cred_id,),
            )
            row = cur.fetchone()
            if not row:
                raise HTTPException(404, "User not found")

            if (
                (row.get("userName") or "").strip() == uname
                and (row.get("password") or "").strip() == pw
                and (row.get("status") or "").strip() == st
                and parse_json_safe(row.get("specialAccessJson")) == special_parsed
            ):
                raise HTTPException(400, "No changes detected.")

            cur.execute(
                f"UPDATE `{master_db}`.`userCredentials` "
                "SET userName=%s, password=%s, status=%s, specialAccessJson=%s "
                "WHERE userCredentials_id=%s",
                (uname, pw, st, special_json, user_cred_id),
            )
            cur.execute(
                f"SELECT userCredentials_id, userName, password, status, specialAccessJson "
                f"FROM `{master_db}`.`userCredentials` WHERE userCredentials_id=%s",
                (user_cred_id,),
            )
            updated = cur.fetchone()
        conn.commit()
        return {"user": updated}
    except HTTPException:
        if conn:
            conn.rollback()
        raise
    except Exception as e:
        if conn:
            conn.rollback()
        if "Duplicate" in str(e):
            raise HTTPException(409, f"Username '{uname}' already exists")
        raise HTTPException(502, f"Database update failed: {e}")
    finally:
        if conn:
            conn.close()


@router.get("/battery-info")
def list_battery_info(q: str = "", user=Depends(current_user)):
    master_db = os.getenv("DB_NAME", "master") or "master"
    sql = (
        f"SELECT {BATTERY_SELECT_COLS} "
        "FROM batteryName "
        "WHERE batteryName IS NOT NULL AND TRIM(batteryName) <> ''"
    )
    params = []
    if q.strip():
        like = f"%{q.strip().lower()}%"
        sql += " AND (LOWER(batteryName) LIKE %s OR CAST(batteryName_id AS CHAR) LIKE %s)"
        params.extend([like, like])
    sql += " ORDER BY batteryName ASC"
    try:
        rows = mysql_query(sql, tuple(params), database=master_db)
    except Exception as e:
        raise HTTPException(502, f"Couldn't fetch batteryName info: {e}")
    return {"batteries": rows}


@router.put("/battery-info/{battery_id}")
def update_battery_info(battery_id: int, data: BatteryInfoUpdateIn, user=Depends(current_user)):
    clean_name = data.batteryName.strip()
    if not clean_name:
        raise HTTPException(400, "batteryName is required")

    clean_type = data.batteryType.strip() if data.batteryType and data.batteryType.strip() else None
    clean_cat = data.batteryCategory.strip() if data.batteryCategory and data.batteryCategory.strip() else None
    clean_cell = data.cellTypeCode.strip() if data.cellTypeCode and data.cellTypeCode.strip() else None
    clean_bms_name = data.bmsName.strip() if data.bmsName and data.bmsName.strip() else None
    clean_dbc = data.dbcFileName.strip() if data.dbcFileName and data.dbcFileName.strip() else None

    json_strs = {}
    json_parsed = {}
    for jf in BATTERY_JSON_FIELDS:
        jstr, jval = _validate_optional_json(getattr(data, jf), jf)
        json_strs[jf] = jstr
        json_parsed[jf] = jval

    master_db = os.getenv("DB_NAME", "master") or "master"
    conn = None
    try:
        conn = get_conn(database=master_db, autocommit=False)
        with conn.cursor() as cur:
            cur.execute(
                f"SELECT {BATTERY_SELECT_COLS} FROM `{master_db}`.`batteryName` WHERE batteryName_id=%s",
                (battery_id,),
            )
            row = cur.fetchone()
            if not row:
                raise HTTPException(404, "Battery not found")

            same_scalars = (
                (row.get("batteryName") or "").strip() == clean_name
                and ((row.get("batteryType") or "").strip() or None) == clean_type
                and row.get("bmsParameters_id") == data.bmsParameters_id
                and ((row.get("batteryCategory") or "").strip() or None) == clean_cat
                and ((row.get("cellTypeCode") or "").strip() or None) == clean_cell
                and ((row.get("bmsName") or "").strip() or None) == clean_bms_name
                and ((row.get("dbcFileName") or "").strip() or None) == clean_dbc
            )
            same_json = all(
                parse_json_safe(row.get(jf)) == json_parsed[jf] for jf in BATTERY_JSON_FIELDS
            )
            if same_scalars and same_json:
                raise HTTPException(400, "No changes detected.")

            cur.execute(
                f"UPDATE `{master_db}`.`batteryName` SET "
                "batteryName=%s, batteryType=%s, bmsParameters_id=%s, batteryCategory=%s, "
                "cellTypeCode=%s, bmsName=%s, dbcFileName=%s, "
                "specialAccessJson=%s, bcJson=%s, stackConditionsJson=%s, laserMarkingJson=%s, "
                "iqcJson=%s, chargeDischargeJson=%s, topCoverTighteningJson=%s, pdiJson=%s "
                "WHERE batteryName_id=%s",
                (
                    clean_name,
                    clean_type,
                    data.bmsParameters_id,
                    clean_cat,
                    clean_cell,
                    clean_bms_name,
                    clean_dbc,
                    json_strs["specialAccessJson"],
                    json_strs["bcJson"],
                    json_strs["stackConditionsJson"],
                    json_strs["laserMarkingJson"],
                    json_strs["iqcJson"],
                    json_strs["chargeDischargeJson"],
                    json_strs["topCoverTighteningJson"],
                    json_strs["pdiJson"],
                    battery_id,
                ),
            )
            cur.execute(
                f"SELECT {BATTERY_SELECT_COLS} FROM `{master_db}`.`batteryName` WHERE batteryName_id=%s",
                (battery_id,),
            )
            updated = cur.fetchone()
        conn.commit()
        return {"battery": updated}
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
