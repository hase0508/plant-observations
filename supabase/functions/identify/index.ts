import { authenticate, checked, handler, json, limitedForm } from "../_shared/http.ts";
import { ApiError, identifyPlant, imageHash, sanitizeJpeg } from "../_shared/plantnet.js";

Deno.serve(handler(async request => {
  const { admin, user } = await authenticate(request);
  const key = Deno.env.get("PLANTNET_API_KEY");
  if (!key) throw new ApiError("Plant identification has not been configured.", 503);
  const form = await limitedForm(request);
  const photo = form.get("image");
  if (!(photo instanceof File) || photo.type !== "image/jpeg") throw new ApiError("Choose a JPEG image.");
  const bytes = sanitizeJpeg(await photo.arrayBuffer());
  const guest = user.is_anonymous === true;
  const allowed = checked(await admin.rpc("consume_quota", { p_scope: "identify:" + user.id, p_limit: guest ? 5 : 20 }));
  if (!allowed) throw new ApiError("Your daily identification limit has been reached.", 429);
  if (guest) {
    const available = checked(await admin.rpc("consume_quota", { p_scope: "identify:guests", p_limit: 50 }));
    if (!available) throw new ApiError("Daily demo limit reached. Try a sample photo.", 429);
  }
  const globalAllowed = checked(await admin.rpc("consume_quota", { p_scope: "identify:global", p_limit: 450 }));
  if (!globalAllowed) throw new ApiError("Daily identification capacity has been reached.", 429);
  const candidates = await identifyPlant(bytes, key);
  if (guest) return json(request, 200, { candidates, source: "live" });
  const digest = await imageHash(bytes);
  const session = checked(await admin.from("identification_sessions").insert({ user_id: user.id, image_hash: digest, candidates }).select("id").single());
  // Old identification sessions are no longer useful after the review window.
  await admin.from("identification_sessions").delete().eq("user_id", user.id).lt("created_at", new Date(Date.now() - 86400000).toISOString());
  return json(request, 200, { candidates, identificationId: session.id, source: "live" });
}));
