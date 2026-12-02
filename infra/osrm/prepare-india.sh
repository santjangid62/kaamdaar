#!/usr/bin/env bash
set -euo pipefail
mkdir -p data
cd data
if [[ ! -f india-latest.osm.pbf ]]; then
  curl -L --fail --retry 3 -o india-latest.osm.pbf https://download.geofabrik.de/asia/india-latest.osm.pbf
fi
docker run --rm -t -v "$PWD:/data" osrm/osrm-backend:latest \
  osrm-extract -p /opt/car.lua /data/india-latest.osm.pbf
docker run --rm -t -v "$PWD:/data" osrm/osrm-backend:latest \
  osrm-partition /data/india-latest.osrm
docker run --rm -t -v "$PWD:/data" osrm/osrm-backend:latest \
  osrm-customize /data/india-latest.osrm
echo "OSRM India dataset prepared. Start it with: docker compose up -d"
