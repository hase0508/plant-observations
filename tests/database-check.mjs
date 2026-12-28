import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
const { PGlite } = await import(process.env.PGLITE_MODULE ? pathToFileURL(process.env.PGLITE_MODULE).href : "@electric-sql/pglite");

const db = new PGlite();
await db.exec(`
  create role anon;
  create role authenticated;
  create role service_role bypassrls;
  create schema auth;
  create schema storage;
  create table auth.users(id uuid primary key, is_anonymous boolean not null default false, created_at timestamptz default now());
  create function auth.jwt() returns jsonb language sql stable as
    $$ select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
  create function auth.uid() returns uuid language sql stable as
    $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  grant usage on schema auth to anon, authenticated, service_role;
  create table storage.buckets(id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
`);
for (const name of ["202612220001_initial", "202612220002_map_frame", "202612220003_moderation", "202612220004_admin_feed", "202612220005_judge_access"]) {
  const migration = await readFile(new URL("../supabase/migrations/" + name + ".sql", import.meta.url), "utf8");
  try { await db.exec(migration); } catch (error) { console.error(error.message, "position:", error.position); throw error; }
}
console.log("Migration applied successfully (mock Supabase auth and storage schemas).");
const alice = "00000000-0000-0000-0000-000000000001";
const bob = "00000000-0000-0000-0000-000000000002";
await db.query("insert into auth.users(id) values($1),($2)", [alice, bob]);
const query = (sql, placeholders = []) => db.query(sql, placeholders);
const scalar = async (sql, parameters = []) => Object.values((await query(sql, parameters)).rows[0] || {})[0];

const first = await scalar("select public.claim_species($1,$2,$3)", ["Prunus serrulata", "Japanese cherry", "gbif:1"]);
assert.ok(first.claimed);
const second = await scalar("select public.claim_species($1,$2,$3)", [" Prunus  serrulata ", "Cherry", "gbif:1"]);
assert.equal(first.id, second.id);
assert.equal(second.claimed, false);
await query("select public.complete_species_enrichment($1,$2,$3,$4,$5,$6)", [first.id, first.token, "ready", "Test source", "https://example.org", "test"]);
assert.equal((await scalar("select public.claim_species($1,$2,$3)", ["Prunus serrulata", "Cherry", "gbif:1"])).claimed, false);
assert.equal(await scalar("select count(*)::int from public.species"), 1);
console.log("PASS species first claim, same-name replay, enrichment reuse");
const maple = await scalar("select public.claim_species($1,$2,$3)", ["Acer palmatum", "Maple", null]);
const id1 = "10000000-0000-0000-0000-000000000001", id2 = "10000000-0000-0000-0000-000000000002", id3 = "10000000-0000-0000-0000-000000000003";
for (const [id, uid, sid, lat, lng] of [[id1, alice, first.id, 35.65, 139.65], [id2, bob, first.id, 35.75, 139.65], [id3, bob, maple.id, 35.65, 139.65]]) {
  await query("insert into public.observations(id,user_id,species_id,image_path,public_latitude,public_longitude,observed_day,idempotency_key) values($1,$2,$3,$4,$5,$6,'2026-12-22',$1)", [id, uid, sid, uid+"/"+id+".jpg", lat, lng]);
}
await assert.rejects(query("insert into public.observations(user_id,image_path,observed_day,idempotency_key) values($1,'duplicate.jpg','2026-12-22',$2)", [alice,id1]), /duplicate key/);
console.log("PASS duplicate observation constraint");

await db.exec("set role anon");
assert.equal(await scalar("select count(*)::int from public.observation_feed"), 3);
const mapped = await scalar("select public.map_observations(30,40,130,145,4,null,null,null)");
assert.equal(mapped.observations, 3); assert.equal(mapped.species, 2);
assert.equal(mapped.groups.length, 2);
assert.equal(mapped.groups.find(group => group.species_id === first.id).count, 2);
const zoomed = await scalar("select public.map_observations(30,40,130,145,18,null,null,null)");
assert.equal(zoomed.groups.length, 3);
await assert.rejects(query("select * from public.rate_limits"), /permission denied/);
await assert.rejects(query("select public.claim_species('Fake plant','Fake',null)"), /permission denied/);
console.log("PASS anonymous read, group query, zoom and internal data isolation");
await db.exec("reset role");

await db.exec(`set role authenticated; set request.jwt.claim.sub = '${alice}'`);
await query("insert into public.likes(user_id,observation_id) values($1,$2)", [alice,id2]);
assert.equal(await scalar("select like_count from public.observations where id=$1", [id2]), 1);
await assert.rejects(query("insert into public.likes(user_id,observation_id) values($1,$2)", [alice,id2]), /duplicate key/);
await assert.rejects(query("insert into public.likes(user_id,observation_id) values($1,$2)", [bob,id1]), /row-level security/);
await assert.rejects(query("update public.observations set occurrence_status='wild' where id=$1", [id2]), /permission denied/);
await assert.rejects(query("select public.remove_observation($1,$2)", [id2,alice]), /permission denied/);
await query("insert into public.correction_requests(observation_id,requested_by,proposal,reason) values($1,$2,'A change','A reason')", [id2,alice]);
assert.equal(await scalar("select count(*)::int from public.correction_requests"), 1);
await query("insert into public.feedback(id,sender_id,title,body,category) values($1,$2,'Test','Message','bug')", [id3,alice]);
await assert.rejects(query("select * from public.feedback"), /permission denied/);
await assert.rejects(query("insert into public.feedback(id,sender_id,title,body,category) values($1,$2,'Test','Message','bug')", [id2,bob]), /row-level security/);
await assert.rejects(query("select public.review_correction($1,null,null,null,null,null)", [id2]), /permission denied/);
await query("insert into public.correction_requests(observation_id,requested_by,proposal,reason,proposed_name) values($1,$2,'Maple','Leaf','Acer palmatum')", [id2,alice]);
await query("delete from public.likes where user_id=$1 and observation_id=$2", [alice,id2]);
assert.equal(await scalar("select like_count from public.observations where id=$1", [id2]), 0);
await db.exec("reset role");
console.log("PASS RLS user ownership, duplicate likes, counters, correction requests");
await db.exec("set role service_role");
assert.equal(await scalar("select count(*)::int from public.feedback"), 1);
const requestId = await scalar("select id from public.correction_requests where proposed_name is not null");
const review = (expected, score) => query("select public.review_correction($1,$2,'Acer palmatum','Maple',null,$3)", [requestId,expected,score]);
await assert.rejects(review(first.id, 0.79), /Unconfirmed match/);
await assert.rejects(review(maple.id, 0.9), /Observation changed/);
await review(first.id, 0.8);
await assert.rejects(review(first.id, 0.8), /Already reviewed/);
assert.equal(await scalar("select species_id from public.observation_feed where id=$1", [id2]), maple.id);
assert.equal(await scalar("select species_id from public.observation_feed where id=$1", [id1]), first.id);
await db.exec("reset role");
console.log("PASS feedback privacy, moderation access, AI threshold, stale review and duplicate review");
const guest = "00000000-0000-0000-0000-000000000003";
await query("insert into auth.users(id,is_anonymous) values($1,true)", [guest]);
assert.equal(await scalar("select count(*)::int from public.profiles where id=$1", [guest]), 0);
await db.exec(`set role authenticated; set request.jwt.claim.sub = '${alice}'; set request.jwt.claims = '{"is_anonymous":true}'`);
await assert.rejects(query("insert into public.likes(user_id,observation_id) values($1,$2)", [alice,id2]), /row-level security/);
await assert.rejects(query("insert into public.favorites(user_id,observation_id) values($1,$2)", [alice,id2]), /row-level security/);
await assert.rejects(query("insert into public.feedback(id,sender_id,title,body,category) values($1,$2,'Test','Message','bug')", [id2,alice]), /row-level security/);
await assert.rejects(query("insert into public.correction_requests(observation_id,requested_by,proposal,reason) values($1,$2,'Test','Reason')", [id2,alice]), /row-level security/);
await db.exec("reset role; reset request.jwt.claims");
await query("update auth.users set is_anonymous=false where id=$1", [guest]);
assert.equal(await scalar("select count(*)::int from public.profiles where id=$1", [guest]), 1);
console.log("PASS anonymous restrictions and profile on conversion");
// Execute the scheduled SQL against fixtures, without requiring the pg_cron extension.
const cleanup = await readFile(new URL("../supabase/migrations/202612220006_guest_cleanup.sql", import.meta.url), "utf8");
const job = cleanup.split("$job$")[1];
const oldGuest = crypto.randomUUID();
const recentGuest = crypto.randomUUID();
await query("insert into auth.users(id,is_anonymous,created_at) values($1,true,now()-interval '31 days'),($2,true,now()-interval '29 days')", [oldGuest,recentGuest]);
await query("update auth.users set created_at=now()-interval '31 days' where id=$1", [guest]);
await db.exec("insert into public.rate_limits values('judge:old',current_date-10,1),('judge:recent',current_date,1)");
await db.exec(job);
assert.equal(await scalar("select count(*)::int from auth.users where id=$1", [oldGuest]), 0);
assert.equal(await scalar("select count(*)::int from auth.users where id in ($1,$2)", [recentGuest,guest]), 2);
assert.equal(await scalar("select count(*)::int from public.rate_limits where scope like 'judge:%'"), 1);
console.log("PASS guest cleanup preserves recent and converted accounts");
assert.equal(await scalar("select public.consume_quota('test',2)"), true);
assert.equal(await scalar("select public.consume_quota('test',2)"), true);
assert.equal(await scalar("select public.consume_quota('test',2)"), false);
assert.equal(await scalar("select public.remove_observation($1,$2)", [id2,alice]), null);
const path = await scalar("select public.remove_observation($1,$2)", [id1,alice]);
assert.ok(path.endsWith(".jpg"));
assert.equal(await scalar("select public.remove_observation($1,$2)", [id1,alice]), path);
assert.equal(await scalar("select count(*)::int from public.observations"), 2);
console.log("PASS quota and owner-only removal with retryable photo cleanup");
await db.close();
