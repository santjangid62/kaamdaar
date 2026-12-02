# Kaamdaar location infrastructure

## Postal reference data
The workbook is imported into the separate `postalLocations` collection. It does not replace users, addresses, providers, bookings, wallets, or other operational collections.

Install dependencies: `python -m pip install openpyxl pymongo`.

Run a dry-run first, then import with the Production MongoDB URI supplied only in the shell environment:
```bash
python scripts/import_postal_locations.py /path/to/India_Post_Offices_PIN_Lat_Long_Directory.xlsx --dry-run
export MONGODB_DB=kaamdaar
export MONGODB_URI='YOUR_PRODUCTION_MONGODB_URI'
python scripts/import_postal_locations.py /path/to/India_Post_Offices_PIN_Lat_Long_Directory.xlsx
```
The importer reads `All India Post Offices`, stores every source row, keeps missing/invalid coordinates for PIN/locality lookup, and creates GeoJSON points only for coordinates within a broad India bounding box. It uses deterministic upserts and never drops/deletes records.

Source coordinates describe post-office/locality reference points, not rooftop addresses. Reverse lookup returns an approximate postal area label; Nominatim is the OpenStreetMap fallback.

## GPS and maps
Flutter uses device GPS through `geolocator`; web uses browser Geolocation. Provider profile GPS updates continue through authenticated `POST /api/location`, and active-job GPS continues through the booking tracking flow. Web uses Leaflet and mobile uses `flutter_map`, both with OpenStreetMap tiles; no Google Maps API key is required.

Public OSM tile servers are not unlimited production tile infrastructure. Use a compliant tile provider or self-hosted tile service for production-scale traffic.

## Self-hosted routing
The OSRM India preparation script and Docker Compose file are in `infra/osrm`. Run them on a VPS with sufficient RAM/disk, expose the OSRM endpoint behind HTTPS, and set Vercel `OSRM_BASE_URL` to that endpoint. Provider APK route requests go through the Kaamdaar API and therefore share the configured OSRM host.

This repository provides the self-hosting configuration, but it cannot provision a VPS, DNS, TLS, or a tile server without hosting access.
