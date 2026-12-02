# Kaamdaar location infrastructure

## Postal reference data

The India Post Office workbook is imported into the separate `postalLocations`
collection. It does not replace users, addresses, providers, bookings, wallets or
any other operational collection.

Install the local importer dependencies:

```bash
python -m pip install openpyxl pymongo
```

Run a dry-run first, then import using the Production MongoDB URI supplied through
your shell environment (never commit it):

```bash
python scripts/import_postal_locations.py /path/to/India_Post_Offices_PIN_Lat_Long_Directory.xlsx --dry-run
export MONGODB_DB=kaamdaar
export MONGODB_URI='YOUR_PRODUCTION_MONGODB_URI'
python scripts/import_postal_locations.py /path/to/India_Post_Offices_PIN_Lat_Long_Directory.xlsx
```

The importer reads only the `All India Post Offices` sheet, stores every source
row, retains missing/invalid coordinate records for PIN/locality search, and only
creates GeoJSON points for coordinates within the broad India bounding box.
Writes are deterministic upserts in batches; it never drops the collection or
deletes existing records. The `location` field is indexed as 2dsphere.

The source coordinates describe post offices/locality reference points, not
rooftop-level addresses. The reverse-geocoder therefore returns an approximate
postal area label. Nominatim (OpenStreetMap) is used only as a fallback for
street-level labels.

## GPS and live tracking

- Flutter apps use device GPS through `geolocator`.
- Provider profile coordinates are updated through the authenticated
  `POST /api/location` endpoint; provider job GPS continues to update the
  active booking while enroute.
- Web geolocation uses the browser's Geolocation API.
- MongoDB stores a GeoJSON `location` point alongside the existing lat/lng fields.

## Maps and routing

The existing web map uses Leaflet with OpenStreetMap tiles, and the Flutter
screens use `flutter_map` with OpenStreetMap tiles. These do not require a
Google Maps API key. Public OSM tile servers have a usage policy and should not
be treated as unlimited production tile infrastructure.

The routing API proxies OSRM. For production self-hosting, deploy the included
`infra/osrm` service on a VPS with sufficient RAM/disk, prepare the India
Geofabrik extract, and set the Vercel environment variable `OSRM_BASE_URL`
to the reachable HTTPS endpoint. Provider APK route requests go through the
Kaamdaar API, so they use the same configured OSRM host.

This repository includes the self-hosting configuration, but it does not
provision a VPS, DNS, TLS certificate, or external tile server. Those require
hosting access and infrastructure credentials.
