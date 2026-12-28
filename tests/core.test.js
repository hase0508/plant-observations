import test from "node:test";
import assert from "node:assert/strict";
import { approximateLocation, filterObservations, normalizeName, periodBounds, profileStats } from "../frontend/js/model.js";
import { groupObservations, inBounds } from "../frontend/js/cluster.js";
import { identifyPlant, parseCandidates, sanitizeJpeg } from "../supabase/functions/_shared/plantnet.js";

test("privacy cells are stable, approximate and valid at geographic edges", () => {
  assert.deepEqual(approximateLocation(35.6895, 139.6917), { lat: 35.65, lng: 139.65 });
  const first = approximateLocation(-.03, -179.99);
  assert.deepEqual(approximateLocation(first.lat, first.lng), first);
  assert.deepEqual(approximateLocation(90, 180), { lat: 89.95, lng: 179.95 });
  assert.throws(() => approximateLocation(91, 0));
  assert.throws(() => approximateLocation(NaN, 0));
});

test("species-specific groups merge at coarse zoom but split at higher zoom", () => {
  const items = [
    { id: "a", speciesId: "cherry", lat: 35.65, lng: 139.75 },
    { id: "b", speciesId: "cherry", lat: 35.655, lng: 139.755 },
    { id: "c", speciesId: "maple", lat: 35.65, lng: 139.75 },
    { id: "d", speciesId: null, lat: 35.65, lng: 139.75 },
    { id: "e", speciesId: null, lat: 35.65, lng: 139.75 },
    { id: "f", speciesId: "maple", lat: null, lng: null },
  ];
  const groups = groupObservations(items, 4);
  assert.equal(groups.length, 4);
  assert.deepEqual(groups.find(group => group.speciesId === "cherry").ids, ["a", "b"]);
  assert.ok(groups.every(group => new Set(group.records.map(item => item.speciesId)).size === 1));
  assert.equal(groupObservations(items, 18).length, 5);
  assert.equal(groups.reduce((total, group) => total + group.count, 0), 5);
});

test("viewport wraps correctly at the antimeridian, including global bounds", () => {
  const bounds = { south: -20, north: 20, west: 160, east: 200 };
  assert.equal(inBounds({ lat: 5, lng: 175 }, bounds), true);
  assert.equal(inBounds({ lat: 5, lng: -175 }, bounds), true);
  assert.equal(inBounds({ lat: 5, lng: 0 }, bounds), false);
  assert.equal(inBounds({ lat: 5, lng: 0 }, { ...bounds, west: -200, east: 200 }), true);
});

test("date filters are adjacent and profile XP derives from unique species", () => {
  const now = new Date("2026-12-22T12:00:00Z");
  const previous = periodBounds("previous", now);
  const recent = periodBounds("recent", now);
  assert.equal(previous.until, recent.from);
  const records = [
    { userId: "u", speciesId: "a", observedDay: recent.from, likes: 3 },
    { userId: "u", speciesId: "a", observedDay: previous.from, likes: 1 },
    { userId: "u", speciesId: "b", observedDay: recent.from, likes: 0 },
  ];
  assert.equal(filterObservations(records, recent).length, 2);
  assert.equal(filterObservations(records, { ...previous, speciesId: "a" }).length, 1);
  assert.deepEqual(profileStats(records, "u"), { observations: 3, species: 2, likes: 4, xp: 70, level: 1 });
  assert.equal(normalizeName(" Prunus  SERRULATA "), "prunus serrulata");
});

test("identification normalizes provider candidates and rejects invalid scores", () => {
  const candidates = parseCandidates({ results: [
    { score: .8, species: { scientificNameWithoutAuthor: "Acer palmatum", commonNames: ["Japanese maple"] }, gbif: { id: 1 } },
    { score: 2, species: { scientificNameWithoutAuthor: "Invalid score" } },
    { score: .5, species: {} },
    { score: 0, species: { scientificName: "Taraxacum officinale" } },
  ] });
  assert.equal(candidates.length, 2);
  assert.deepEqual(candidates[0], { scientificName: "Acer palmatum", commonName: "Japanese maple", score: .8, taxonomyKey: "gbif:1" });
});

test("provider no-match, API quota, invalid responses and timeout are distinct", async () => {
  const bytes = new Uint8Array([1, 2, 3]);
  await assert.rejects(identifyPlant(bytes, ""), error => error.status === 503);
  assert.deepEqual(await identifyPlant(bytes, "test", async () => new Response(null, { status: 404 })), []);
  await assert.rejects(identifyPlant(bytes, "test", async () => new Response(null, { status: 429 })), error => error.status === 429);
  await assert.rejects(identifyPlant(bytes, "test", async () => new Response(null, { status: 500 })), error => error.status === 502);
  await assert.rejects(identifyPlant(bytes, "test", async () => { throw new DOMException("timeout", "TimeoutError"); }), error => error.status === 504);
});

test("JPEG parser rejects invalid bytes and strips APP metadata", () => {
  assert.throws(() => sanitizeJpeg(new Uint8Array([1, 2, 3])));
  // Small structural fixture; actual photo re-encoding is separately browser-tested.
  const bytes = new Uint8Array([
    0xff, 0xd8,
    0xff, 0xe1, 0, 6, 0x45, 0x58, 0x49, 0x46,
    0xff, 0xc0, 0, 8, 8, 0, 10, 0, 10, 1,
    0xff, 0xda, 0, 2, 0x11, 0xff, 0, 0x12, 0xff, 0xd9,
  ]);
  const clean = sanitizeJpeg(bytes);
  assert.equal(clean.length, bytes.length - 8);
  assert.equal(clean[3], 0xc0);
  const oversized = bytes.slice();
  oversized[15] = 7;
  assert.throws(() => sanitizeJpeg(oversized));
});
