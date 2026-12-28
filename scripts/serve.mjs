import http from "node:http";
import { createReadStream } from "node:fs";
import { readFile, stat } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { publicConfig } from "./public-config.mjs";
import { sanitizeJpeg, identifyPlant, ApiError } from "../supabase/functions/_shared/plantnet.js";

const root = fileURLToPath(new URL("../frontend/", import.meta.url));
const developer = process.argv.includes("--developer");
const admin = process.argv.includes("--admin");
const judge = process.argv.includes("--judge");
if (judge && (developer || admin || process.argv.includes("--mobile"))) throw new Error("Use a separate server for the judge preview.");
if (admin && (developer || process.argv.includes("--mobile"))) throw new Error("Admin is PC only.");
const port = admin ? 4180 : judge ? 4181 : Number(process.env.PORT || (developer ? 4175 : 4173));
const panel = admin ? (await import("./admin-panel.mjs")).createAdminPanel(port) : null;
const bridge = developer ? await (await import("./developer-bridge.mjs")).createBridge(port) : null;
const settings = bridge || judge
  ? { developer, localJudge: judge, useOnlineTiles: true, tileUrl: "https://tile.openstreetmap.org/{z}/{x}/{y}.png" }
  : publicConfig();
const staticPreview = process.env.STATIC_PREVIEW === "1" || process.argv.includes("--preview");
const contentTypes = {
  ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8", ".json": "application/json; charset=utf-8",
  ".geojson": "application/geo+json; charset=utf-8", ".svg": "image/svg+xml",
  ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg",
  ".webp": "image/webp", ".txt": "text/plain; charset=utf-8", ".webmanifest": "application/manifest+json",
};

function json(response, status, value) {
  response.writeHead(status, { "Content-Type": contentTypes[".json"], "Cache-Control": "no-store" });
  response.end(JSON.stringify(value));
}

let quotaDate = "", requests = 0;
let judgeIdentifier;
async function identify(request, response) {
  if (!judge && !process.env.PLANTNET_API_KEY) return json(response, 503, { error: "Live identification is not configured. Try the labeled sample photo, enter a name, or save an unidentified plant." });
  if (judge && request.headers.origin !== "http://127.0.0.1:4181") return json(response, 403, {});
  if (request.headers.origin && request.headers.origin !== `http://localhost:${port}` && request.headers.origin !== `http://127.0.0.1:${port}`) return json(response, 403, { error: "Invalid origin." });
  let size = 0;
  const chunks = [];
  for await (const chunk of request) {
    size += chunk.length;
    if (size > 4 * 1024 * 1024) throw new ApiError("Photo too large.", 413);
    chunks.push(chunk);
  }
  const parsed = new Request("http://localhost/api/identify", { method: "POST", body: Buffer.concat(chunks), headers: { "Content-Type": request.headers["content-type"] || "" } });
  const form = await parsed.formData();
  const image = form.get("image");
  if (!(image instanceof File) || image.type !== "image/jpeg") throw new ApiError("Select a JPEG image.");
  const bytes = sanitizeJpeg(await image.arrayBuffer());
  const day = new Date().toISOString().slice(0, 10);
  if (day !== quotaDate) { quotaDate = day; requests = 0; }
  if (requests >= 30) throw new ApiError("Local daily identification limit reached.", 429);
  requests++;
  if (judge) {
    judgeIdentifier ??= await (await import("./developer-account.mjs")).connectDeveloper();
    const { candidates } = await judgeIdentifier.identify(new Blob([bytes], { type: "image/jpeg" }));
    return json(response, 200, { candidates, source: "live" });
  }
  const candidates = await identifyPlant(bytes, process.env.PLANTNET_API_KEY);
  json(response, 200, { candidates, source: "live" });
}

const server = http.createServer(async (request, response) => {
  response.setHeader("X-Content-Type-Options", "nosniff");
  response.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  response.setHeader("Permissions-Policy", "camera=(self), geolocation=(self), microphone=()");
  response.setHeader("Content-Security-Policy", "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https:; connect-src 'self' https: wss:; media-src 'self' blob:; frame-ancestors 'none'; object-src 'none'; base-uri 'self'; form-action 'self'");
  try {
    const url = new URL(request.url, "http://localhost");
    if (panel) {
      if (request.headers.host !== "127.0.0.1:4180") return json(response, 403, {});
      if (request.method === "POST") return await panel.handle(request, response, url.pathname, json);
      if (!panel.assets.has(url.pathname)) return json(response, 404, {});
      response.setHeader("Cache-Control", "no-store");
    }
    if (bridge && request.method === "POST" && url.pathname.startsWith("/dev/")) {
      return await bridge.handle(request, response, url.pathname.slice(5), json);
    }
    if (url.pathname === "/api/identify" && request.method === "POST" && !staticPreview && !bridge) return await identify(request, response);
    if (request.method !== "GET" && request.method !== "HEAD") return json(response, 405, { error: "Method not allowed." });
    const relative = decodeURIComponent(url.pathname === "/" ? (panel ? "/admin.html" : "/index.html") : url.pathname);
    const file = path.resolve(root, "." + relative);
    if (!file.startsWith(root)) return json(response, 403, { error: "Forbidden." });
    if (!panel && relative.toLowerCase() === "/js/config.js") {
      response.writeHead(200, { "Content-Type": contentTypes[".js"], "Cache-Control": "no-store" });
      return response.end("export const config = " + JSON.stringify(settings) + ";");
    }
    if (judge && !["/", "/index.html", "/styles/app.css"].includes(url.pathname) &&
        !/^\/(assets\/(vendor|plants)\/[\w.-]+|js\/(app|cluster|demo-store|icons|judge-store|map|media|model|remote-store|sample-data|views|config)\.js)$/.test(url.pathname)) {
      return json(response, 404, {});
    }
    if (bridge) {
      // Serve canonical paths only, including on case-insensitive Windows filesystems.
      if (!/^\/[a-zA-Z0-9_./-]+$/.test(relative) || relative.includes("..") || relative.includes("//")) {
        return json(response, 403, {});
      }
      let content;
      if (relative.toLowerCase() === "/index.html") {
        content = (await readFile(file, "utf8"))
          .replace('<script defer src="assets/vendor/supabase.js"></script>', '<link rel="manifest" href="/developer.webmanifest">')
          .replace("<title>Plant observations</title>", "<title>Plant observations · Developer</title>");
      }
      if (content) {
        response.writeHead(200, { "Content-Type": contentTypes[path.extname(file).toLowerCase()], "Cache-Control": "no-store" });
        return response.end(content);
      }
    }
    const info = await stat(file).catch(() => null);
    if (!info?.isFile()) return json(response, 404, { error: "Not found." });
    response.writeHead(200, {
      "Content-Type": contentTypes[path.extname(file)] || "application/octet-stream",
      "Content-Length": info.size,
      "Cache-Control": "no-cache",
    });
    if (request.method === "HEAD") return response.end();
    createReadStream(file).pipe(response);
  } catch (error) {
    if (!response.headersSent) json(response, error instanceof ApiError ? error.status : 500, { error: error instanceof ApiError ? error.message : "Request could not be completed." });
    else response.end();
  }
});

server.listen(port, "127.0.0.1", async () => {
  if (judge) console.log("Judge preview: http://127.0.0.1:4181/\nPress Ctrl+C to stop.");
  else if (panel) panel.open();
  else if (bridge) {
    const { launch } = await import("./developer-launch.mjs");
    await launch(bridge, port);
  } else console.log(`Plant observations: http://localhost:${port}\nPress Ctrl+C to stop.`);
});
