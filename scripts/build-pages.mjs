import { copyFile, mkdir, readdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { publicConfig } from "./public-config.mjs";

const config = publicConfig({ pages: true });
const root = fileURLToPath(new URL("../", import.meta.url));
const dist = path.join(root, "dist");
const files = [
  "index.html", "styles/app.css",
  ...["app", "cluster", "demo-store", "icons", "judge-store", "map", "media", "model", "remote-store", "sample-data", "views"]
    .map(name => "js/" + name + ".js"),
  ...["leaflet.js", "leaflet.css", "leaflet-LICENSE.txt", "supabase.js", "supabase-LICENSE.txt",
    "places.json", "world.geojson"].map(name => "assets/vendor/" + name),
  ...["cherry", "maple", "dandelion", "fern"].map(name => "assets/plants/" + name + ".jpg"),
];
const expected = new Set([...files, "_headers", "404.html", "js/config.js"]);
await mkdir(dist, { recursive: true });
for (const entry of await readdir(dist, { recursive: true, withFileTypes: true })) {
  const relative = path.relative(dist, path.join(entry.parentPath, entry.name)).split(path.sep).join("/");
  if (entry.isDirectory()) continue;
  if (!entry.isFile() || !expected.has(relative)) throw new Error("Unexpected file in dist: " + relative);
}
for (const file of files) {
  const output = path.join(dist, file);
  await mkdir(path.dirname(output), { recursive: true });
  await copyFile(path.join(root, "frontend", file), output);
}
await writeFile(path.join(dist, "js/config.js"), "export const config = " + JSON.stringify(config) + ";\n");
await writeFile(path.join(dist, "404.html"), '<!doctype html><html lang="en"><title>Page unavailable</title><a href="/">Go to the observation map</a></html>');
const csp = [
  "default-src 'self'", "script-src 'self'", "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https://tile.openstreetmap.org " + config.supabaseUrl,
  "connect-src 'self' https://en.wikipedia.org " + config.supabaseUrl, "media-src 'self' blob:",
  "frame-ancestors 'none'", "object-src 'none'", "base-uri 'self'", "form-action 'self'",
].join("; ");
await writeFile(path.join(dist, "_headers"), `/*
  Content-Security-Policy: ${csp}
  X-Content-Type-Options: nosniff
  Referrer-Policy: strict-origin-when-cross-origin
  Permissions-Policy: camera=(self), geolocation=(self), microphone=()
  X-Frame-Options: DENY
/js/config.js
  Cache-Control: no-store
`);
console.log("Pages build ready in dist (" + expected.size + " files).");
