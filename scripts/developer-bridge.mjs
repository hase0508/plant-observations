import { randomBytes } from "node:crypto";
import { connectDeveloper } from "./developer-account.mjs";

const token = () => randomBytes(32).toString("base64url");

export async function createBridge(port) {
  const store = await connectDeveloper();
  const sessions = new Map();
  const codes = new Map();
  const local = "http://localhost:" + port;
  const origins = new Set([local]);
  const operations = new Set([
    "getUser", "listSpecies", "listObservations", "getObservation", "mapGroups",
    "getProfile", "rename", "toggleSocial", "proposeCorrection", "deleteObservation",
    "identify", "publish", "sendFeedback",
  ]);

  function invite(origin = local) {
    origins.add(origin);
    const code = token();
    codes.set(code, { origin, expires: Date.now() + 10 * 60_000 });
    return origin + "/#" + code;
  }

  async function handle(request, response, operation, json) {
    const origin = request.headers.origin;
    if (!origins.has(origin)) return json(response, 403, {});
    const chunks = [];
    let size = 0;
    for await (const chunk of request) {
      size += chunk.length;
      if (size > 4 * 1024 * 1024) return json(response, 413, { error: "Photo too large." });
      chunks.push(chunk);
    }
    const bytes = Buffer.concat(chunks);
    if (operation === "pair") {
      const code = bytes.toString();
      const invitation = codes.get(code);
      if (!invitation || invitation.origin !== origin || invitation.expires < Date.now()) {
        return json(response, 403, {});
      }
      codes.delete(code);
      const session = token();
      sessions.set(session, origin);
      const secure = origin === local ? "" : "; Secure";
      response.setHeader("Set-Cookie", "plant_dev=" + session + "; HttpOnly; Path=/dev/; SameSite=Strict" + secure);
      return json(response, 200, {});
    }
    const session = request.headers.cookie?.match(/(?:^|; )plant_dev=([^;]+)/)?.[1];
    if (sessions.get(session) !== origin) return json(response, 401, {});
    if (!operations.has(operation)) return json(response, 404, {});
    try {
      const form = await new Response(bytes, { headers: { "Content-Type": request.headers["content-type"] } }).formData();
      const args = JSON.parse(form.get("args"));
      if (!Array.isArray(args)) throw new Error();
      if (operation === "toggleSocial" && !["likes", "favorites"].includes(args[0])) throw new Error();
      if (operation === "identify") args[0] = form.get("image");
      if (operation === "publish") args[0].image = form.get("image");
      const data = await store[operation](...args);
      json(response, 200, { data });
    } catch {
      json(response, 400, { error: "Could not complete " + operation + ". Check the input and connection." });
    }
  }
  return { invite, handle };
}
