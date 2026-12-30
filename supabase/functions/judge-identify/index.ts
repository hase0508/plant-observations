import { checked, handler, json, limitedForm, serverClient } from "../_shared/http.ts";
import { ApiError, identifyPlant, sanitizeJpeg } from "../_shared/plantnet.js";

// The network limit is a secondary safeguard. The shared daily cap is authoritative.
async function networkScope(request: Request) {
  const address = request.headers.get("cf-connecting-ip") || request.headers.get("x-real-ip") ||
    request.headers.get("x-forwarded-for")?.split(",").at(-1)?.trim() || "unknown";
  const salt = Deno.env.get("JUDGE_RATE_SECRET");
  if (!salt) throw new ApiError("Demo identification is temporarily unavailable.", 503);
  const day = new Date().toISOString().slice(0, 10);
  const bytes = new TextEncoder().encode([salt, day, address].join(":"));
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return "judge:" + Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
}

Deno.serve(handler(async request => {
  const origin = request.headers.get("origin");
  if (!origin || origin !== Deno.env.get("APP_ORIGIN")) throw new ApiError("Origin not allowed.", 403);
  const key = Deno.env.get("PLANTNET_API_KEY");
  if (!key) throw new ApiError("Demo identification is temporarily unavailable.", 503);
  const form = await limitedForm(request);
  const photo = form.get("image");
  if (!(photo instanceof File) || photo.type !== "image/jpeg") throw new ApiError("Choose a JPEG image.");
  const bytes = sanitizeJpeg(await photo.arrayBuffer());
  const admin = serverClient();
  const network = await networkScope(request);
  for (const [scope, limit] of [[network, 20], ["identify:guests", 50], ["identify:global", 450]] as const) {
    const allowed = checked(await admin.rpc("consume_quota", { p_scope: scope, p_limit: limit }));
    if (!allowed) throw new ApiError("Daily demo limit reached. Try a sample photo or enter a name.", 429);
  }
  const candidates = await identifyPlant(bytes, key);
  return json(request, 200, { candidates, source: "live" });
}));
