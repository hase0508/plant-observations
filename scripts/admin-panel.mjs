import { randomBytes } from "node:crypto";
import { spawn } from "node:child_process";
import { createAdminStore } from "./admin-store.mjs";

export function createAdminPanel(port) {
  const store = createAdminStore();
  const origin = "http://127.0.0.1:" + port;
  const secret = () => randomBytes(32).toString("base64url");
  let code = secret();
  const session = secret();
  const assets = new Set(["/", "/js/admin.js", "/js/icons.js", "/js/views.js", "/js/sample-data.js",
    "/js/model.js", "/styles/admin.css", "/assets/vendor/leaflet.css", "/assets/vendor/leaflet.js"]);
  function open() {
    console.log("Admin panel started. Press Ctrl+C to stop.");
    spawn("rundll32.exe", ["url.dll,FileProtocolHandler", origin + "/#" + code], { windowsHide: true, stdio: "ignore" });
  }
  async function handle(request, response, path, json) {
    if (request.headers.origin !== origin || request.headers["content-type"] !== "application/json") {
      return json(response, 403, {});
    }
    const chunks = [];
    let length = 0;
    for await (const chunk of request) {
      length += chunk.length;
      if (length > 4096) return json(response, 413, {});
      chunks.push(chunk);
    }
    const args = JSON.parse(Buffer.concat(chunks).toString());
    if (path === "/admin/connect" && code && code === args.code) {
      code = null;
      response.setHeader("Set-Cookie", "plant_admin=" + session + "; Path=/admin/; HttpOnly; SameSite=Strict");
      return json(response, 200, {});
    }
    if (!request.headers.cookie?.split("; ").includes("plant_admin=" + session)) return json(response, 401, {});
    const operation = path.slice(7);
    if (!path.startsWith("/admin/") || !Object.hasOwn(store, operation)) return json(response, 404, {});
    try {
      json(response, 200, { data: await store[operation](args) });
    } catch (error) {
      json(response, 400, { error: error.message });
    }
  }
  return { open, assets, handle };
}
