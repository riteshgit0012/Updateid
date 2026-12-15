import os

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel

from auth import current_user
from db import get_conn

router = APIRouter(prefix="/api/mapping", tags=["mapping"])


class MappingCheckIn(BaseModel):
    stack_serial_no: str = ""
    bms_number: str = ""
    battery_barcode: str = ""


def _fetch_battery_name(cur, master_db: str, battery_name_id: int | None):
    if battery_name_id is None:
        return None
    cur.execute(
        f"SELECT batteryName_id, batteryName, batteryType, batteryCategory, status "
        f"FROM `{master_db}`.`batteryName` WHERE batteryName_id=%s LIMIT 1",
        (battery_name_id,),
    )
    return cur.fetchone()


def _fetch_battery_barcode_by_id(cur, master_db: str, barcode_id: int | None):
    if barcode_id is None:
        return None
    cur.execute(
        f"SELECT batteryBarcode_id, batteryBarcode, batteryName_id, currentStatus, stack_id, batteryCategory, bmsCode_id "
        f"FROM `{master_db}`.`batteryBarcode` WHERE batteryBarcode_id=%s LIMIT 1",
        (barcode_id,),
    )
    return cur.fetchone()


def _fetch_bms_by_id(cur, master_db: str, bms_id: int | None):
    if bms_id is None:
        return None
    cur.execute(
        f"SELECT bmsBarcode_id, bmsBarcode, manufactureBarcode, usedinStackId, usedinBatteryId "
        f"FROM `{master_db}`.`bmsBarcode` WHERE bmsBarcode_id=%s LIMIT 1",
        (bms_id,),
    )
    return cur.fetchone()


def _fetch_stack_by_id_or_barcode(cur, stack_id: int | None, barcode_id: int | None):
    if stack_id is not None:
        cur.execute(
            "SELECT id, batteryBarcode_id, stackSerialNo, stackCode_id, batteryName_id, status, department "
            "FROM `workStation`.`stackPreparation` WHERE id=%s LIMIT 1",
            (stack_id,),
        )
        row = cur.fetchone()
        if row:
            return row
    if barcode_id is not None:
        cur.execute(
            "SELECT id, batteryBarcode_id, stackSerialNo, stackCode_id, batteryName_id, status, department "
            "FROM `workStation`.`stackPreparation` WHERE batteryBarcode_id=%s ORDER BY id DESC LIMIT 1",
            (barcode_id,),
        )
        return cur.fetchone()
    return None


def _fetch_charge_discharge(cur, barcode_id: int | None):
    if barcode_id is None:
        return None
    cur.execute(
        "SELECT id, batteryBarcode_id, bmsBarcode, bmsBarcode_id, status, customerCode_id "
        "FROM `workStation`.`chargeDischarge` "
        "WHERE batteryBarcode_id=%s AND LOWER(TRIM(COALESCE(status, ''))) = 'ok' "
        "ORDER BY id DESC LIMIT 1",
        (barcode_id,),
    )
    return cur.fetchone()


def _fetch_customer_code(cur, customer_code_id: int | None):
    if customer_code_id is None:
        return None
    cur.execute(
        "SELECT customerCode_id, customerCode, customerName, status "
        "FROM `inventory`.`customerCode` WHERE customerCode_id=%s LIMIT 1",
        (customer_code_id,),
    )
    return cur.fetchone()


def _fetch_topcover(cur, barcode_id: int | None):
    if barcode_id is None:
        return None
    cur.execute(
        "SELECT id, batteryBarcode_id, iotCode, companyCode, status "
        "FROM `workStation`.`topCoverTigntening` "
        "WHERE batteryBarcode_id=%s "
        "ORDER BY (LOWER(TRIM(COALESCE(status, ''))) = 'ok') DESC, id DESC LIMIT 1",
        (barcode_id,),
    )
    return cur.fetchone()


def _fetch_pdi(cur, barcode_id: int | None):
    if barcode_id is None:
        return None
    cur.execute(
        "SELECT id, batteryBarcode_id, iotCode, companyCode, status "
        "FROM `workStation`.`pdi` "
        "WHERE batteryBarcode_id=%s "
        "ORDER BY (LOWER(TRIM(COALESCE(status, ''))) = 'ok') DESC, id DESC LIMIT 1",
        (barcode_id,),
    )
    return cur.fetchone()


@router.post("/check")
def check_mapping(data: MappingCheckIn, user=Depends(current_user)):
    stack_no = data.stack_serial_no.strip()
    bms_no = data.bms_number.strip()
    battery_bc = data.battery_barcode.strip()

    if not stack_no and not bms_no and not battery_bc:
        raise HTTPException(400, "Enter Stack Serial Number, BMS Number, or Battery Barcode")

    master_db = os.getenv("DB_NAME", "master") or "master"
    conn = None
    try:
        conn = get_conn(database=master_db)
        with conn.cursor() as cur:
            stack_row = None
            barcode_row = None
            bms_row = None
            battery_name_row = None

            if stack_no:
                cur.execute(
                    "SELECT id, batteryBarcode_id, stackSerialNo, stackCode_id, batteryName_id, status, department "
                    "FROM `workStation`.`stackPreparation` WHERE TRIM(stackSerialNo)=%s ORDER BY id DESC LIMIT 1",
                    (stack_no,),
                )
                stack_row = cur.fetchone()
                if not stack_row:
                    raise HTTPException(404, f"Stack Serial Number '{stack_no}' not found in stackPreparation")

                barcode_row = _fetch_battery_barcode_by_id(cur, master_db, stack_row.get("batteryBarcode_id"))
                bn_id = (
                    barcode_row.get("batteryName_id")
                    if barcode_row
                    else stack_row.get("batteryName_id")
                )
                battery_name_row = _fetch_battery_name(cur, master_db, bn_id)
                if barcode_row and barcode_row.get("bmsCode_id"):
                    bms_row = _fetch_bms_by_id(cur, master_db, barcode_row.get("bmsCode_id"))

            elif battery_bc:
                cur.execute(
                    f"SELECT batteryBarcode_id, batteryBarcode, batteryName_id, currentStatus, stack_id, batteryCategory, bmsCode_id "
                    f"FROM `{master_db}`.`batteryBarcode` WHERE TRIM(batteryBarcode)=%s LIMIT 1",
                    (battery_bc,),
                )
                barcode_row = cur.fetchone()
                if not barcode_row:
                    raise HTTPException(404, f"Battery Barcode '{battery_bc}' not found in batteryBarcode")

                battery_name_row = _fetch_battery_name(cur, master_db, barcode_row.get("batteryName_id"))
                stack_row = _fetch_stack_by_id_or_barcode(
                    cur, barcode_row.get("stack_id"), barcode_row.get("batteryBarcode_id")
                )
                if barcode_row.get("bmsCode_id"):
                    bms_row = _fetch_bms_by_id(cur, master_db, barcode_row.get("bmsCode_id"))

            else:
                cur.execute(
                    f"SELECT bmsBarcode_id, bmsBarcode, manufactureBarcode, usedinStackId, usedinBatteryId "
                    f"FROM `{master_db}`.`bmsBarcode` "
                    f"WHERE TRIM(bmsBarcode)=%s OR TRIM(manufactureBarcode)=%s "
                    f"ORDER BY bmsBarcode_id DESC LIMIT 1",
                    (bms_no, bms_no),
                )
                bms_row = cur.fetchone()
                if not bms_row:
                    raise HTTPException(404, f"BMS Number '{bms_no}' not found in bmsBarcode")

                barcode_row = _fetch_battery_barcode_by_id(cur, master_db, bms_row.get("usedinBatteryId"))
                if not barcode_row:
                    cur.execute(
                        f"SELECT batteryBarcode_id, batteryBarcode, batteryName_id, currentStatus, stack_id, batteryCategory, bmsCode_id "
                        f"FROM `{master_db}`.`batteryBarcode` WHERE bmsCode_id=%s ORDER BY batteryBarcode_id DESC LIMIT 1",
                        (bms_row.get("bmsBarcode_id"),),
                    )
                    barcode_row = cur.fetchone()

                stack_row = _fetch_stack_by_id_or_barcode(
                    cur,
                    bms_row.get("usedinStackId") or (barcode_row.get("stack_id") if barcode_row else None),
                    barcode_row.get("batteryBarcode_id") if barcode_row else None,
                )
                bn_id = (
                    barcode_row.get("batteryName_id")
                    if barcode_row
                    else (stack_row.get("batteryName_id") if stack_row else None)
                )
                battery_name_row = _fetch_battery_name(cur, master_db, bn_id)

            barcode_id = barcode_row.get("batteryBarcode_id") if barcode_row else None
            cd_row = _fetch_charge_discharge(cur, barcode_id)
            customer_row = _fetch_customer_code(cur, cd_row.get("customerCode_id") if cd_row else None)
            topcover_row = _fetch_topcover(cur, barcode_id)
            pdi_row = _fetch_pdi(cur, barcode_id)

            return {
                "mapped": bool(barcode_row and barcode_row.get("batteryBarcode")),
                "stack": {
                    "stack_id": stack_row.get("id") if stack_row else None,
                    "stackSerialNo": stack_row.get("stackSerialNo") if stack_row else None,
                    "batteryBarcode_id": stack_row.get("batteryBarcode_id") if stack_row else None,
                    "status": stack_row.get("status") if stack_row else None,
                    "department": stack_row.get("department") if stack_row else None,
                } if stack_row else None,
                "battery_barcode": {
                    "batteryBarcode_id": barcode_row.get("batteryBarcode_id"),
                    "batteryBarcode": barcode_row.get("batteryBarcode"),
                    "batteryName_id": barcode_row.get("batteryName_id"),
                    "currentStatus": barcode_row.get("currentStatus"),
                    "batteryCategory": barcode_row.get("batteryCategory"),
                } if barcode_row else None,
                "battery_name": {
                    "batteryName_id": battery_name_row.get("batteryName_id"),
                    "batteryName": battery_name_row.get("batteryName"),
                    "batteryType": battery_name_row.get("batteryType"),
                    "batteryCategory": battery_name_row.get("batteryCategory"),
                    "status": battery_name_row.get("status"),
                } if battery_name_row else None,
                "bms": {
                    "bmsBarcode_id": bms_row.get("bmsBarcode_id"),
                    "bmsBarcode": bms_row.get("bmsBarcode"),
                    "manufactureBarcode": bms_row.get("manufactureBarcode"),
                } if bms_row else None,
                "charge_discharge": {
                    "id": cd_row.get("id"),
                    "bmsBarcode": cd_row.get("bmsBarcode"),
                    "status": cd_row.get("status"),
                    "customerCode_id": cd_row.get("customerCode_id"),
                } if cd_row else None,
                "customer": {
                    "customerCode_id": customer_row.get("customerCode_id"),
                    "customerCode": customer_row.get("customerCode"),
                    "customerName": customer_row.get("customerName"),
                    "status": customer_row.get("status"),
                } if customer_row else None,
                "topcover": {
                    "id": topcover_row.get("id"),
                    "iotCode": topcover_row.get("iotCode"),
                    "companyCode": topcover_row.get("companyCode"),
                    "status": topcover_row.get("status"),
                } if topcover_row else None,
                "pdi": {
                    "id": pdi_row.get("id"),
                    "iotCode": pdi_row.get("iotCode"),
                    "companyCode": pdi_row.get("companyCode"),
                    "status": pdi_row.get("status"),
                } if pdi_row else None,
            }
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(502, f"Database query failed: {e}")
    finally:
        if conn:
            conn.close()
