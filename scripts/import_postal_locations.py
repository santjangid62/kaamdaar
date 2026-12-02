#!/usr/bin/env python3
"""Idempotently import India Post Office workbook rows into MongoDB postalLocations."""
from __future__ import annotations
import argparse, hashlib, math, os
from pathlib import Path
from openpyxl import load_workbook

INDIA_BOUNDS = (6.0, 38.0, 68.0, 98.0)
SOURCE = "India_Post_Offices_PIN_Lat_Long_Directory.xlsx"

def text_value(value):
    return "" if value is None else str(value).strip()

def number_value(value):
    if value is None or value == "": return None
    try:
        number = float(value)
        return number if math.isfinite(number) else None
    except (TypeError, ValueError):
        return None

def pin_value(value):
    raw = text_value(value)
    if raw.endswith(".0"): raw = raw[:-2]
    digits = "".join(ch for ch in raw if ch.isdigit())
    return digits.zfill(6) if digits else ""

def make_doc(row_number, values):
    state, district, office, pin, office_type, delivery, division, region, circle, raw_lat, raw_lng = values
    state, district, office = text_value(state), text_value(district), text_value(office)
    pin_code = pin_value(pin)
    source_lat, source_lng = number_value(raw_lat), number_value(raw_lng)
    lat, lng = source_lat, source_lng
    if lat is None or lng is None:
        status = "missing"
    elif INDIA_BOUNDS[0] <= lat <= INDIA_BOUNDS[1] and INDIA_BOUNDS[2] <= lng <= INDIA_BOUNDS[3]:
        status = "in_bounds"
    elif INDIA_BOUNDS[2] <= lat <= INDIA_BOUNDS[3] and INDIA_BOUNDS[0] <= lng <= INDIA_BOUNDS[1]:
        # A small subset of source rows has latitude/longitude columns swapped.
        # Correct only when swapping puts both values inside India's bounds.
        lat, lng = source_lng, source_lat
        status = "swapped"
    else:
        status = "outside_india"
    key = "|".join((str(row_number), state, district, office, pin_code))
    identifier = "po_" + hashlib.sha256(key.encode("utf-8")).hexdigest()[:28]
    doc = {
        "_id": identifier, "id": identifier, "state": state, "district": district,
        "locality": office, "pinCode": pin_code, "officeType": text_value(office_type),
        "deliveryStatus": text_value(delivery), "postalDivision": text_value(division),
        "postalRegion": text_value(region), "postalCircle": text_value(circle),
        "latitude": lat, "longitude": lng, "coordinateStatus": status,
        "sourceLatitude": source_lat, "sourceLongitude": source_lng,
        "qualityFlags": [
            flag for flag, missing in (
                ("missing_state", not state),
                ("missing_district", not district),
            ) if missing
        ],
        "source": SOURCE, "sourceRow": row_number,
    }
    if status in ("in_bounds", "swapped"):
        doc["location"] = {"type": "Point", "coordinates": [lng, lat]}
    return doc, status

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("workbook", type=Path)
    parser.add_argument("--database", default=os.getenv("MONGODB_DB", "kaamdaar"))
    parser.add_argument("--batch-size", type=int, default=500)
    parser.add_argument("--dry-run", action="store_true")
    args = parser.parse_args()
    if not args.workbook.is_file(): parser.error(f"Workbook not found: {args.workbook}")
    if not 1 <= args.batch_size <= 5000: parser.error("--batch-size must be between 1 and 5000")
    workbook = load_workbook(args.workbook, read_only=True, data_only=True)
    if "All India Post Offices" not in workbook.sheetnames:
        parser.error("Workbook must contain the 'All India Post Offices' sheet")
    sheet = workbook["All India Post Offices"]
    client = collection = None
    if not args.dry_run:
        uri = os.getenv("MONGODB_URI", "").strip()
        if not uri: parser.error("Set MONGODB_URI in the shell environment; never commit it")
        try:
            from pymongo import MongoClient, ReplaceOne
        except ImportError: parser.error("Install dependencies: pip install openpyxl pymongo")
        client = MongoClient(uri, serverSelectionTimeoutMS=15000, retryWrites=True)
        client.admin.command("ping")
        collection = client[args.database]["postalLocations"]
    total = in_bounds = swapped = missing = outside_india = written = 0
    batch = []
    try:
        for row_number, values in enumerate(sheet.iter_rows(min_row=2, values_only=True), start=2):
            if not values or all(v is None for v in values): continue
            doc, status = make_doc(row_number, values)
            total += 1
            if status == "in_bounds": in_bounds += 1
            elif status == "swapped": swapped += 1
            elif status == "missing": missing += 1
            else: outside_india += 1
            if not args.dry_run:
                from pymongo import ReplaceOne
                batch.append(ReplaceOne({"_id": doc["_id"]}, doc, upsert=True))
                if len(batch) >= args.batch_size:
                    result = collection.bulk_write(batch, ordered=False)
                    written += result.upserted_count + result.modified_count
                    batch.clear()
        if not args.dry_run and batch:
            result = collection.bulk_write(batch, ordered=False)
            written += result.upserted_count + result.modified_count
        if not args.dry_run:
            collection.create_index([("location", "2dsphere")], name="location_2dsphere")
            collection.create_index([("pinCode", 1)], name="pinCode_1")
            collection.create_index([("state", 1), ("district", 1)], name="state_district_1")
        print(f"Rows processed: {total}")
        print(
            f"Coordinates in India bounds: {in_bounds}; swapped-axis corrected: {swapped}; "
            f"missing: {missing}; outside India bounds: {outside_india}"
        )
        if args.dry_run: print("DRY RUN: MongoDB unchanged.")
        else: print(f"Upserted/updated: {written} in {args.database}.postalLocations; no deletes performed.")
    finally:
        workbook.close()
        if client is not None: client.close()

if __name__ == "__main__":
    main()
