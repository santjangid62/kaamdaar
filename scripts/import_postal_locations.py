#!/usr/bin/env python3
"""Idempotently import the India Post Office workbook into MongoDB postalLocations.

Usage:
  pip install openpyxl pymongo
  export MONGODB_URI='mongodb+srv://...'
  export MONGODB_DB='kaamdaar'
  python scripts/import_postal_locations.py /path/to/India_Post_Offices_PIN_Lat_Long_Directory.xlsx --dry-run
  python scripts/import_postal_locations.py /path/to/India_Post_Offices_PIN_Lat_Long_Directory.xlsx

This script never drops a collection or deletes existing documents. Each source row
has a deterministic _id and is upserted, so re-running it is safe.
"""
from __future__ import annotations

import argparse
import hashlib
import math
import os
import sys
from pathlib import Path

from openpyxl import load_workbook

INDIA_BOUNDS = (6.0, 38.0, 68.0, 98.0)  # min lat, max lat, min lng, max lng
SOURCE = "India_Post_Offices_PIN_Lat_Long_Directory.xlsx"


def clean_text(value: object) -> str:
    return "" if value is None else str(value).strip()


def as_number(value: object) -> float | None:
    if value is None or value == "":
        return None
    try:
        number = float(value)
        return number if math.isfinite(number) else None
    except (TypeError, ValueError):
        return None


def normalize_pin(value: object) -> str:
    raw = clean_text(value)
    if raw.endswith(".0"):
        raw = raw[:-2]
    digits = "".join(ch for ch in raw if ch.isdigit())
    return digits.zfill(6) if digits else ""


def build_document(row_number: int, values: tuple) -> tuple[dict, str]:
    (state, district, office, pin, office_type, delivery, division, region,
     circle, raw_lat, raw_lng) = values
    state = clean_text(state)
    district = clean_text(district)
    office = clean_text(office)
    pin_code = normalize_pin(pin)
    latitude = as_number(raw_lat)
    longitude = as_number(raw_lng)

    if latitude is None or longitude is None:
        coordinate_status = "missing"
    elif (INDIA_BOUNDS[0] <= latitude <= INDIA_BOUNDS[1] and
          INDIA_BOUNDS[2] <= longitude <= INDIA_BOUNDS[3]):
        coordinate_status = "valid"
    else:
        coordinate_status = "invalid"

    stable = "|".join((str(row_number), state, district, office, pin_code))
    identifier = "po_" + hashlib.sha256(stable.encode("utf-8")).hexdigest()[:28]
    doc = {
        "_id": identifier,
        "id": identifier,
        "state": state,
        "district": district,
        "locality": office,
        "pinCode": pin_code,
        "officeType": clean_text(office_type),
        "deliveryStatus": clean_text(delivery),
        "postalDivision": clean_text(division),
        "postalRegion": clean_text(region),
        "postalCircle": clean_text(circle),
        "latitude": latitude,
        "longitude": longitude,
        "coordinateStatus": coordinate_status,
        "source": SOURCE,
        "sourceRow": row_number,
    }
    if coordinate_status == "valid":
        doc["location"] = {
            "type": "Point",
            "coordinates": [longitude, latitude],
        }
    return doc, coordinate_status


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("workbook", type=Path)
    parser.add_argument("--database", default=os.getenv("MONGODB_DB", "kaamdaar"))
    parser.add_argument("--batch-size", type=int, default=500)
    parser.add_argument("--dry-run", action="store_true")
    args = parser.parse_args()

    if not args.workbook.is_file():
        parser.error(f"Workbook not found: {args.workbook}")
    if args.batch_size < 1 or args.batch_size > 5000:
        parser.error("--batch-size must be between 1 and 5000")

    workbook = load_workbook(args.workbook, read_only=True, data_only=True)
    if "All India Post Offices" not in workbook.sheetnames:
        parser.error("Workbook must contain the 'All India Post Offices' sheet")
    sheet = workbook["All India Post Offices"]
    rows = sheet.iter_rows(min_row=2, values_only=True)

    client = None
    collection = None
    if not args.dry_run:
        uri = os.getenv("MONGODB_URI", "").strip()
        if not uri:
            parser.error("Set MONGODB_URI in the environment; do not put credentials in source code")
        try:
            from pymongo import MongoClient, ReplaceOne
        except ImportError:
            parser.error("Install pymongo first: pip install pymongo")
        client = MongoClient(uri, serverSelectionTimeoutMS=15000, retryWrites=True)
        client.admin.command("ping")
        collection = client[args.database]["postalLocations"]

    batch = []
    total = valid = missing = invalid = written = 0
    try:
        for row_number, values in enumerate(rows, start=2):
            if not values or all(value is None for value in values):
                continue
            doc, status = build_document(row_number, values)
            total += 1
            if status == "valid":
                valid += 1
            elif status == "missing":
                missing += 1
            else:
                invalid += 1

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

        print(f"Source rows processed: {total}")
        print(f"Valid India coordinates: {valid}")
        print(f"Missing coordinates: {missing}")
        print(f"Out-of-India/invalid coordinates (retained without GeoJSON point): {invalid}")
        if args.dry_run:
            print("DRY RUN ONLY — MongoDB was not modified.")
        else:
            print(f"Upserted/updated documents: {written}")
            print(f"Database: {args.database}.postalLocations")
            print("No existing collection or records were deleted.")
    finally:
        workbook.close()
        if client is not None:
            client.close()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
