// Opt-in smoke test for a dedicated development project.
// Secrets live only in environment variables and are never printed.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { sanitizeJpeg } from "../supabase/functions/_shared/plantnet.js";

const { SUPABASE_URL: url, SUPABASE_PUBLISHABLE_KEY: publicKey,
  SUPABASE_ADMIN_KEY: adminKey, PLANT_TEST_IMAGE: imagePath } = process.env;
if (!url || !publicKey || !adminKey || !imagePath) {
  throw new Error("Set the development server URL, publishable key, admin key and test JPEG path in the environment.");
}
const urlObject = new URL(url);
if (urlObject.protocol !== "https:" || !urlObject.hostname.endsWith(".supabase.co")) {
  throw new Error("The smoke test requires a dedicated hosted Supabase project.");
}
const image = new Blob([sanitizeJpeg(await readFile(imagePath))], { type: "image/jpeg" });
const testUsers = [], testObservations = [];
let candidateSpeciesId = null, speciesBefore = new Set(), signedIn = null;

async function request(route, { method = "GET", key = publicKey, token, body, allowError = false } = {}) {
  const headers = { apikey: key };
  if (token) headers.Authorization = "Bearer " + token;
  if (key.startsWith("eyJ") && key === adminKey) headers.Authorization = "Bearer " + key;
  if (body && !(body instanceof FormData)) {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify(body);
  }
  if (method === "DELETE" || method === "POST") headers.Prefer = "return=representation";
  const response = await fetch(new URL(route, url), { method, headers, body, signal: AbortSignal.timeout(60000) });
  let data;
  try { data = await response.json(); } catch { data = null; }
  if (!response.ok && !allowError) {
    // Do not dump raw API responses or credentials.
    const detail = typeof data?.error === "string" && data.error.length <= 200 ? ": " + data.error : "";
    throw new Error(method + " " + route.split("?")[0] + " returned HTTP " + response.status + detail);
  }
  return { status: response.status, data };
}

async function createTestUser() {
  const email = "plant-smoke-" + crypto.randomUUID() + "@example.com";
  const password = crypto.randomUUID() + "A!3";
  const response = await request("/auth/v1/admin/users", {
    method: "POST", key: adminKey, body: { email, password, email_confirm: true },
  });
  const id = response.data?.id || response.data?.user?.id;
  assert.ok(id, "test user should have an ID");
  testUsers.push(id);
  const login = await request("/auth/v1/token?grant_type=password", { method: "POST", body: { email, password } });
  assert.ok(login.data?.access_token, "sign-in should return a session");
  return { id, token: login.data.access_token };
}

function form(metadata) {
  const data = new FormData();
  data.append("image", image, "test-plant.jpg");
  if (metadata) data.append("metadata", JSON.stringify(metadata));
  return data;
}
const call = (name, auth, body, allowError = false) =>
  request("/functions/v1/" + name, { method: "POST", token: auth?.token, body, allowError });
const rest = (table, parameters, options) => request("/rest/v1/" + table + "?" + new URLSearchParams(parameters), options);

try {
  const existing = await rest("species", { select: "id" });
  speciesBefore = new Set(existing.data.map(row => row.id));
  await rest("observation_feed", { select: "id", limit: "1" });
  const unauthorized = await call("identify", null, form(), true);
  assert.ok([401, 403].includes(unauthorized.status), "unauthenticated recognition must be rejected");
  console.log("PASS public reads and unauthenticated recognition denied");

  const first = await createTestUser();
  signedIn = first;
  const second = await createTestUser();
  console.log("PASS two test users created and signed in (no emails sent)");

  const identification = (await call("identify", first, form())).data;
  assert.ok(Array.isArray(identification.candidates) && identification.candidates.length > 0, "real photo should have at least one candidate");
  const expectedName = process.env.PLANT_EXPECTED_SCIENTIFIC_NAME;
  const candidate = expectedName
    ? identification.candidates.find(item => item.scientificName.toLowerCase() === expectedName.toLowerCase())
    : identification.candidates[0];
  assert.ok(candidate, "expected scientific name should appear among the model's candidates");
  assert.equal(typeof identification.identificationId, "string");
  console.log("PASS live Pl@ntNet candidate: " + candidate.scientificName + " (" + Math.round(candidate.score * 100) + "%)");

  const metadata = {
    identificationId: identification.identificationId, candidate, candidateSource: "provider",
    // Synthetic example coordinates used only to exercise the map, cleaned up afterward.
    location: { lat: 35.68, lng: 139.76 }, occurrence: "unknown",
    observedDay: new Date().toISOString().slice(0, 10), idempotencyKey: crypto.randomUUID(),
  };
  const saved = (await call("publish", first, form(metadata))).data;
  testObservations.push(saved.id);
  const firstRow = (await rest("observation_feed", { select: "species_id", id: "eq." + saved.id })).data[0];
  candidateSpeciesId = firstRow?.species_id || null;
  const replay = (await call("publish", first, form(metadata))).data;
  assert.equal(replay.id, saved.id, "the same idempotency key should return the same observation");
  const another = (await call("publish", first, form({ ...metadata, idempotencyKey: crypto.randomUUID() }))).data;
  testObservations.push(another.id);
  const rows = (await rest("observation_feed", { select: "id,species_id,public_latitude,public_longitude,identification_confidence,identification_status", id: "in.(" + testObservations.join(",") + ")" })).data;
  assert.equal(rows.length, 2);
  candidateSpeciesId = rows[0].species_id;
  assert.ok(candidateSpeciesId);
  assert.ok(rows.every(row => row.species_id === candidateSpeciesId && row.identification_status === "unverified"));
  assert.ok(rows.every(row => Math.abs(Number(row.public_latitude) - 35.65) < .001 && Math.abs(Number(row.public_longitude) - 139.75) < .001));
  assert.ok(rows.every(row => Math.abs(row.identification_confidence - candidate.score) < .0001));
  console.log("PASS publish, idempotent retry, species reuse, candidate score and approximate location");

  const map = (await request("/rest/v1/rpc/map_observations", { method: "POST", body: {
    south: 35, north: 36, west: 139, east: 140, map_zoom: 6,
    filter_species: candidateSpeciesId, date_from: null, date_until: null,
  } })).data;
  assert.ok(map.groups.some(group => group.ids.includes(saved.id) && group.ids.includes(another.id)));
  console.log("PASS public map groups the two same-species observations");
  const species = (await rest("species", { select: "information_status,source_url", id: "eq." + candidateSpeciesId })).data[0];
  console.log("Species source enrichment: " + species.information_status + (species.source_url ? " (source link present)" : ""));
  if (process.env.REQUIRE_SPECIES_SOURCE === "1") {
    assert.equal(species.information_status, "ready", "the known species should have source information");
    assert.ok(species.source_url, "source information should include its attribution link");
  }

  const denied = await call("delete-observation", second, { id: saved.id }, true);
  assert.ok([403, 404].includes(denied.status), "another user must not delete the observation");
  await rest("likes", {}, { method: "POST", token: second.token, body: { user_id: second.id, observation_id: saved.id } });
  const duplicateLike = await rest("likes", {}, { method: "POST", token: second.token, body: { user_id: second.id, observation_id: saved.id }, allowError: true });
  assert.equal(duplicateLike.status, 409);
  await rest("favorites", {}, { method: "POST", token: second.token, body: { user_id: second.id, observation_id: saved.id } });
  const liked = (await rest("observation_feed", { select: "like_count", id: "eq." + saved.id })).data[0];
  assert.equal(Number(liked.like_count), 1);
  console.log("PASS other-user deletion denied, unique likes and favorites");
} finally {
  let cleanupFailed = false;
  if (signedIn) {
    for (const id of testObservations) {
      try { await call("delete-observation", signedIn, { id }); }
      catch { cleanupFailed = true; }
    }
  }
  if (candidateSpeciesId && !speciesBefore.has(candidateSpeciesId)) {
    try {
      const remaining = (await rest("observations", { select: "id", species_id: "eq." + candidateSpeciesId }, { key: adminKey })).data;
      if (!remaining.length) await rest("species", { id: "eq." + candidateSpeciesId }, { method: "DELETE", key: adminKey });
    } catch { cleanupFailed = true; }
  }
  for (const id of testUsers) {
    try { await request("/auth/v1/admin/users/" + id, { method: "DELETE", key: adminKey }); }
    catch { cleanupFailed = true; }
  }
  if (cleanupFailed) throw new Error("Smoke test cleanup was incomplete; inspect the dedicated development project.");
  if (testUsers.length) console.log("PASS test-only observations, species where appropriate, and accounts cleaned up");
}
