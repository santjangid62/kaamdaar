import test from "node:test";
import assert from "node:assert/strict";
import { gridDisk, latLngToCell, isValidCell } from "h3-js";

const jaipur = { lat: 26.9124, lng: 75.7873 };
const origin = latLngToCell(jaipur.lat, jaipur.lng, 8);

test("Kaamdaar resolution-8 H3 cell is valid", () => {
  assert.equal(isValidCell(origin), true);
});

test("K=1 returns the origin plus six neighboring cells", () => {
  const cells = gridDisk(origin, 1);
  assert.equal(cells.length, 7);
  assert.ok(cells.includes(origin));
});

test("K=2 expands to 19 cells and includes every K=1 cell", () => {
  const k1 = new Set(gridDisk(origin, 1));
  const k2 = new Set(gridDisk(origin, 2));
  assert.equal(k2.size, 19);
  for (const cell of k1) assert.ok(k2.has(cell));
});

test("invalid coordinate ranges are rejected before H3 indexing", () => {
  const valid = (lat, lng) => Number.isFinite(lat) && Number.isFinite(lng) &&
    lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180;
  assert.equal(valid(91, jaipur.lng), false);
  assert.equal(valid(jaipur.lat, 181), false);
  assert.equal(valid(jaipur.lat, jaipur.lng), true);
});
