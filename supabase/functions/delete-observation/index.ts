import { authenticate, checked, handler, json, validUuid } from "../_shared/http.ts";
import { ApiError } from "../_shared/plantnet.js";

Deno.serve(handler(async request => {
  const { admin, user } = await authenticate(request);
  if (user.is_anonymous) throw new ApiError("Demo records stay on this device.", 403);
  if (Number(request.headers.get("content-length")) > 1024) throw new ApiError("Request is too large.", 413);
  let body;
  try { body = await request.json(); } catch { throw new ApiError("Invalid request."); }
  if (!validUuid(body?.id)) throw new ApiError("Invalid observation ID.");
  const photoPath = checked(await admin.rpc("remove_observation", { p_id: body.id, p_user: user.id }));
  if (!photoPath) throw new ApiError("Observation not found or you do not own it.", 404);
  const removal = await admin.storage.from("plant-photos").remove([photoPath]);
  if (removal.error) throw new ApiError("The record was removed. Photo cleanup needs a retry.", 502);
  checked(await admin.from("pending_photo_deletions").delete().eq("observation_id", body.id).eq("user_id", user.id));
  return json(request, 200, { deleted: true });
}));
