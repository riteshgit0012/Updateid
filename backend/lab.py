import os
import json

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from auth import current_user
from db import execute, get_conn, mysql_query, query, to_json_column_value, resolve_user_credentials_id

router = APIRouter(prefix="/api/lab", tags=["lab"])


class LabUpdateIn(BaseModel):
    lab_program_id: str
    comment: str = Field(min_length=1, max_length=70)


def _parse_lab_json(raw: str) -> str:
    try:
        parsed = json.loads(raw.strip())
    except Exception:
        raise HTTPException(400, "labTestingProgram_id must be valid JSON")
    if not isinstance(parsed, (dict, list)):
        raise HTTPException(400, "labTestingProgram_id must be a valid JSON object or array")
    return json.dumps(parsed)


@router.get("/batteries")
def list_lab_batteries(q: str = "", user=Depends(current_user)):
    sql = (
        "SELECT batteryName_id, batteryName, batteryType, batteryCategory, status, labTestingProgram_id "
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


@router.get("/history")
def list_lab_history(battery_id: int | None = None, user=Depends(current_user)):
    if battery_id is not None:
        rows = query(
            "SELECT id, rds_log_id, battery_id, battery_name, update_type, previous_value, updated_value, comment, username, created_at "
            "FROM lab_update_logs WHERE battery_id=%s ORDER BY id DESC LIMIT 100",
            (battery_id,),
        )
    else:
        rows = query(
            "SELECT id, rds_log_id, battery_id, battery_name, update_type, previous_value, updated_value, comment, username, created_at "
            "FROM lab_update_logs ORDER BY id DESC LIMIT 100"
        )
    return {"history": rows}


@router.put("/batteries/{battery_id}/lab-program")
def update_lab_program(battery_id: int, data: LabUpdateIn, user=Depends(current_user)):
    comment = data.comment.strip()
    if not comment:
        raise HTTPException(400, "Comment is required")
    if len(comment) > 70:
        raise HTTPException(400, "Comment must be 70 characters or less")

    new_json = _parse_lab_json(data.lab_program_id)
    master_db = os.getenv("DB_NAME", "master") or "master"

    conn = None
    try:
        conn = get_conn(database=master_db, autocommit=False)
        with conn.cursor() as cur:
            cur.execute(
                f"SELECT batteryName_id, batteryName, status, labTestingProgram_id FROM `{master_db}`.`batteryName` WHERE batteryName_id=%s",
                (battery_id,),
            )
            row = cur.fetchone()
            if not row:
                raise HTTPException(404, "Battery not found")
            if (row.get("status") or "").strip().lower() != "ok":
                raise HTTPException(400, "Only batteries with OK status can be updated")

            prev_raw = row.get("labTestingProgram_id")
            prev_json = to_json_column_value(prev_raw)

            cur.execute(
                f"UPDATE `{master_db}`.`batteryName` SET labTestingProgram_id=%s WHERE batteryName_id=%s",
                (new_json, battery_id),
            )
            user_cred_id = resolve_user_credentials_id(cur, master_db, user)
            cur.execute(
                "INSERT INTO `vidurLogs`.`id_updation` "
                "(`batteryName_id`, `batteryName`, `update_type`, `Privious_value`, `updated_value`, "
                "`vidurVersion_id`, `userCredentials_id`, `softwareId_id`, `remarks`, `comment`) "
                "VALUES (%s, %s, %s, %s, %s, '1', %s, '1', NULL, %s)",
                (row["batteryName_id"], row["batteryName"], "LAB ID", prev_json, new_json, user_cred_id, comment),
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
        "INSERT INTO lab_update_logs (rds_log_id, battery_id, battery_name, update_type, previous_value, updated_value, comment, username) "
        "VALUES (%s, %s, %s, %s, %s, %s, %s, %s)",
        (rds_log_id, row["batteryName_id"], row["batteryName"], "LAB ID", prev_display, new_json, comment, user["username"]),
    )
    entry = query(
        "SELECT id, rds_log_id, battery_id, battery_name, update_type, previous_value, updated_value, comment, username, created_at "
        "FROM lab_update_logs WHERE id=%s",
        (log_id,),
        one=True,
    )
    return {
        "battery": {
            "batteryName_id": row["batteryName_id"],
            "batteryName": row["batteryName"],
            "labTestingProgram_id": new_json,
        },
        "log": entry,
    }
