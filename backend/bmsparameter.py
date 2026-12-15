import os
import json

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from auth import current_user
from db import execute, get_conn, mysql_query, query, parse_json_safe, resolve_user_credentials_id, fetch_id_updation_history

router = APIRouter(prefix="/api/bms", tags=["bms"])


class BmsUpdateIn(BaseModel):
    bmsName: str = Field(min_length=1, max_length=30)
    bmsSpecification: str = Field(min_length=1, max_length=20)
    status: str | None = Field(default="OK", max_length=45)
    remarks: str | None = Field(default=None, max_length=45)
    bmsSignalsJson: str
    bmsSignalCount: int | None = Field(default=None, ge=0)
    canIdJson: str | None = None
    comment: str = Field(min_length=1, max_length=70)


def _parse_json_str(raw: str, field_name: str, allow_null: bool = False):
    text = (raw or "").strip()
    if not text:
        if allow_null:
            return None, None
        raise HTTPException(400, f"{field_name} is required and must be valid JSON")
    try:
        parsed = json.loads(text)
    except Exception:
        raise HTTPException(400, f"{field_name} must be valid JSON")
    return json.dumps(parsed), parsed


def _build_bms_log_snapshot(bms_id: int | None, signals_parsed, row_meta: dict | None = None) -> str:
    if isinstance(signals_parsed, dict):
        payload = {"bms_id": bms_id, **signals_parsed}
    else:
        payload = {"bms_id": bms_id, "bmsSignalsJson": signals_parsed}
        if row_meta:
            payload.update({
                "bmsName": row_meta.get("bmsName"),
                "bmsSpecification": row_meta.get("bmsSpecification"),
                "status": row_meta.get("status"),
                "remarks": row_meta.get("remarks"),
                "bmsSignalCount": row_meta.get("bmsSignalCount"),
            })
    return json.dumps(payload)


@router.get("/batteries")
def list_bms_batteries(q: str = "", user=Depends(current_user)):
    sql = (
        "SELECT batteryName_id, batteryName, batteryType, batteryCategory, status, "
        "bmsParameters_id, bmsName, dbcFileName "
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


@router.get("/parameters/{bms_id}")
def get_bms_parameter(bms_id: int, user=Depends(current_user)):
    master_db = os.getenv("DB_NAME", "master") or "master"
    try:
        row = mysql_query(
            "SELECT bmsParameters_id, bmsName, bmsSpecification, status, remarks, "
            "bmsSignalsJson, bmsSignalCount, vidurVersion_id, userCredentials_id, softwareId_id, canIdJson "
            "FROM bmsParameters WHERE bmsParameters_id=%s",
            (bms_id,),
            one=True,
            database=master_db,
        )
    except Exception as e:
        raise HTTPException(502, f"Couldn't fetch BMS parameters: {e}")
    if not row:
        raise HTTPException(404, f"BMS Parameter ID {bms_id} not found")
    return {"parameter": row}


@router.get("/history")
def list_bms_history(battery_id: int | None = None, user=Depends(current_user)):
    return {
        "history": fetch_id_updation_history(
            "BMS Parameter New Version",
            "bms_update_logs",
            battery_id,
            extract_bms_id=True,
        )
    }


@router.put("/batteries/{battery_id}/bms-parameter")
def update_bms_parameter(battery_id: int, data: BmsUpdateIn, user=Depends(current_user)):
    comment = data.comment.strip()
    if not comment:
        raise HTTPException(400, "Comment is required")

    bms_name = data.bmsName.strip()
    bms_spec = data.bmsSpecification.strip()
    if not bms_name or not bms_spec:
        raise HTTPException(400, "bmsName and bmsSpecification are required")

    status_val = data.status.strip() if data.status and data.status.strip() else None
    remarks_val = data.remarks.strip() if data.remarks and data.remarks.strip() else None

    signals_json, signals_parsed = _parse_json_str(data.bmsSignalsJson, "bmsSignalsJson", allow_null=False)
    can_json, _ = _parse_json_str(data.canIdJson or "", "canIdJson", allow_null=True)

    if data.bmsSignalCount is not None:
        signal_count = data.bmsSignalCount
    elif isinstance(signals_parsed, (dict, list)):
        signal_count = len(signals_parsed)
    else:
        signal_count = 0

    master_db = os.getenv("DB_NAME", "master") or "master"
    conn = None
    try:
        conn = get_conn(database=master_db, autocommit=False)
        with conn.cursor() as cur:
            cur.execute(
                f"SELECT batteryName_id, batteryName, status, bmsParameters_id, bmsName, dbcFileName "
                f"FROM `{master_db}`.`batteryName` WHERE batteryName_id=%s",
                (battery_id,),
            )
            battery_row = cur.fetchone()
            if not battery_row:
                raise HTTPException(404, "Battery not found")
            if (battery_row.get("status") or "").strip().lower() != "ok":
                raise HTTPException(400, "Only batteries with OK status can be updated")

            old_bms_id = battery_row.get("bmsParameters_id")
            old_bms = None
            if old_bms_id is not None:
                cur.execute(
                    f"SELECT bmsParameters_id, bmsName, bmsSpecification, status, remarks, "
                    f"bmsSignalsJson, bmsSignalCount, canIdJson, userCredentials_id "
                    f"FROM `{master_db}`.`bmsParameters` WHERE bmsParameters_id=%s",
                    (old_bms_id,),
                )
                old_bms = cur.fetchone()

            if old_bms:
                old_signals_cmp = parse_json_safe(old_bms.get("bmsSignalsJson"))
                if old_signals_cmp == signals_parsed:
                    raise HTTPException(
                        400,
                        "Please update bmsSignalsJson first before submitting — JSON change is required.",
                    )

            user_cred_id = resolve_user_credentials_id(
                cur, master_db, user, old_bms.get("userCredentials_id") if old_bms else 135
            ) or 135

            # Create a NEW row in master.bmsParameters (old row stays untouched)
            cur.execute(
                f"INSERT INTO `{master_db}`.`bmsParameters` "
                "(`bmsName`, `bmsSpecification`, `status`, `remarks`, `bmsSignalsJson`, `bmsSignalCount`, "
                "`vidurVersion_id`, `userCredentials_id`, `softwareId_id`, `canIdJson`) "
                "VALUES (%s, %s, %s, %s, %s, %s, 1, %s, 1, %s)",
                (bms_name, bms_spec, status_val, remarks_val, signals_json, signal_count, user_cred_id, can_json),
            )
            new_bms_id = cur.lastrowid

            # Update batteryName.bmsParameters_id to point to the newly created ID
            cur.execute(
                f"UPDATE `{master_db}`.`batteryName` SET bmsParameters_id=%s WHERE batteryName_id=%s",
                (new_bms_id, battery_id),
            )

            old_signals_parsed = None
            if old_bms and old_bms.get("bmsSignalsJson") is not None:
                raw_old = old_bms["bmsSignalsJson"]
                if isinstance(raw_old, str):
                    try:
                        old_signals_parsed = json.loads(raw_old)
                    except Exception:
                        old_signals_parsed = raw_old
                else:
                    old_signals_parsed = raw_old

            prev_snapshot = _build_bms_log_snapshot(old_bms_id, old_signals_parsed, old_bms)
            new_snapshot = _build_bms_log_snapshot(
                new_bms_id,
                signals_parsed,
                {
                    "bmsName": bms_name,
                    "bmsSpecification": bms_spec,
                    "status": status_val,
                    "remarks": remarks_val,
                    "bmsSignalCount": signal_count,
                },
            )

            cur.execute(
                "INSERT INTO `vidurLogs`.`id_updation` "
                "(`batteryName_id`, `batteryName`, `update_type`, `Privious_value`, `updated_value`, "
                "`vidurVersion_id`, `userCredentials_id`, `softwareId_id`, `remarks`, `comment`) "
                "VALUES (%s, %s, %s, %s, %s, '1', %s, '1', NULL, %s)",
                (
                    battery_row["batteryName_id"],
                    battery_row["batteryName"],
                    "BMS Parameter New Version",
                    prev_snapshot,
                    new_snapshot,
                    user_cred_id,
                    comment,
                ),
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

    prev_display = f"ID: {old_bms_id}" if old_bms_id is not None else "null"
    new_display = f"ID: {new_bms_id}"
    log_id = execute(
        "INSERT INTO bms_update_logs (rds_log_id, battery_id, battery_name, update_type, previous_value, updated_value, comment, username) "
        "VALUES (%s, %s, %s, %s, %s, %s, %s, %s)",
        (
            rds_log_id,
            battery_row["batteryName_id"],
            battery_row["batteryName"],
            "BMS Parameter New Version",
            prev_display,
            new_display,
            comment,
            user["username"],
        ),
    )
    entry = query(
        "SELECT id, rds_log_id, battery_id, battery_name, update_type, previous_value, updated_value, comment, username, created_at "
        "FROM bms_update_logs WHERE id=%s",
        (log_id,),
        one=True,
    )
    return {
        "battery": {
            "batteryName_id": battery_row["batteryName_id"],
            "batteryName": battery_row["batteryName"],
            "bmsParameters_id": new_bms_id,
            "bmsName": battery_row.get("bmsName"),
            "dbcFileName": battery_row.get("dbcFileName"),
        },
        "parameter": {
            "bmsParameters_id": new_bms_id,
            "bmsName": bms_name,
            "bmsSpecification": bms_spec,
            "status": status_val,
            "remarks": remarks_val,
            "bmsSignalsJson": signals_json,
            "bmsSignalCount": signal_count,
            "vidurVersion_id": 1,
            "userCredentials_id": user_cred_id,
            "softwareId_id": 1,
            "canIdJson": can_json,
        },
        "log": entry,
    }
