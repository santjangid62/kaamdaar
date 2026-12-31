import { strict as assert } from "node:assert";
import test from "node:test";

const { H3_RESOLUTION, h3Cell, h3Ring, h3Center, tryH3Cell } = await import("../src/lib/h3.ts");

test("H3_RESOLUTION is 8", () => {
  assert.equal(H3_RESOLUTION, 8);
});

test("h3Cell returns a 15-char cell for valid coordinates", () => {
  const cell = h3Cell(26.9124, 75.7873); // Jaipur
  assert.equal(typeof cell, "string");
  assert.equal(cell.length, 15);
});

test("h3Cell is deterministic", () => {
  assert.equal(h3Cell(26.9124, 75.7873), h3Cell(26.9124, 75.7873));
});

test("tryH3Cell returns null for non-finite input", () => {
  assert.equal(tryH3Cell(NaN, 75.7873), null);
  assert.equal(tryH3Cell(26.9124, Infinity), null);
  assert.equal(tryH3Cell(26.9124, 75.7873), h3Cell(26.9124, 75.7873));
});

test("h3Ring contains the origin cell and grows with k", () => {
  const origin = h3Cell(26.9124, 75.7873);
  const ring0 = h3Ring(26.9124, 75.7873, 0);
  assert.ok(ring0.includes(origin));
  assert.equal(ring0.length, 1);
  const ring1 = h3Ring(26.9124, 75.7873, 1);
  assert.ok(ring1.length > ring0.length);
  assert.ok(ring1.includes(origin));
});

test("h3Center round-trips close to the input", () => {
  const lat = 26.9124;
  const lng = 75.7873;
  const center = h3Center(h3Cell(lat, lng));
  assert.ok(Math.abs(center.lat - lat) < 0.01);
  assert.ok(Math.abs(center.lng - lng) < 0.01);
});

test("different resolutions produce different cell lengths", () => {
  const r7 = h3Cell(26.9124, 75.7873, 7);
  const r8 = h3Cell(26.9124, 75.7873, 8);
  assert.notEqual(r7, r8);
});