import { authenticate, checked, handler, json, limitedForm, validUuid } from "../_shared/http.ts";
import { ApiError, imageHash, sanitizeJpeg } from "../_shared/plantnet.js";
import { fetchSpeciesInformation, toPublicLocation, validateScientificName } from "../_shared/species.ts";

Deno.serve(handler(async request => {
  const { admin, user } = await authenticate(request);
  if (user.is_anonymous) throw new ApiError("Demo records stay on this device.", 403);
  const form = await limitedForm(request);
  const photo = form.get("image");
  if (!(photo instanceof File) || photo.type !== "image/jpeg") throw new ApiError("Choose a JPEG image.");
  const bytes = sanitizeJpeg(await photo.arrayBuffer());
  let metadata;
  try { metadata = JSON.parse(String(form.get("metadata"))); } catch { throw new ApiError("Invalid observation data."); }
  if (!metadata || typeof metadata !== "object" || !validUuid(metadata.idempotencyKey)) throw new ApiError("Invalid observation ID.");
  if (!["unknown", "wild", "cultivated"].includes(metadata.occurrence)) throw new ApiError("Invalid growing condition.");
  const day = metadata.observedDay;
  const mapPosition = metadata.mapPosition ?? 50;
  if (!Number.isInteger(mapPosition) || mapPosition < 0 || mapPosition > 100) {
    throw new ApiError("Invalid map preview position.");
  }
  if (typeof day !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(day) ||
      !Number.isFinite(Date.parse(day)) || new Date(day).toISOString().slice(0, 10) !== day ||
      day > new Date(Date.now() + 86400000).toISOString().slice(0, 10) || day < "1900-01-01") throw new ApiError("Choose a valid observation date.");
  const location = toPublicLocation(metadata.location);

  const existing = checked(await admin.from("observations").select("id").eq("user_id", user.id).eq("idempotency_key", metadata.idempotencyKey).maybeSingle());
  if (existing) return json(request, 200, { id: existing.id });
  if (!checked(await admin.rpc("consume_quota", { p_scope: "publish:" + user.id, p_limit: 30 }))) throw new ApiError("Your daily posting limit has been reached.", 429);

  let speciesId: string | null = null, confidence: number | null = null;
  if (metadata.candidate) {
    let scientificName = validateScientificName(metadata.candidate.scientificName);
    let commonName = scientificName;
    let taxonomyKey = null;
    if (metadata.candidateSource === "provider") {
      if (!validUuid(metadata.identificationId)) throw new ApiError("Please identify the photo again.");
      const session = checked(await admin.from("identification_sessions").select("candidates,image_hash")
        .eq("id", metadata.identificationId).eq("user_id", user.id)
        .gt("created_at", new Date(Date.now() - 60 * 60 * 1000).toISOString()).maybeSingle());
      if (!session || session.image_hash !== await imageHash(bytes)) throw new ApiError("The identification has expired or the photo changed.");
      const candidate = session.candidates.find((item: { scientificName: string }) => item.scientificName === scientificName);
      if (!candidate) throw new ApiError("Please select a returned identification candidate.");
      scientificName = candidate.scientificName;
      commonName = candidate.commonName || scientificName;
      taxonomyKey = candidate.taxonomyKey || null;
      confidence = candidate.score;
    }
    const claim = checked(await admin.rpc("claim_species", {
      p_scientific_name: scientificName, p_common_name: commonName, p_taxonomy_key: taxonomyKey,
    }));
    speciesId = claim.id;
    if (claim.claimed) {
      const info = await fetchSpeciesInformation(claim.scientificName);
      // A stale claim token cannot overwrite a more recent enrichment.
      await admin.rpc("complete_species_enrichment", {
        p_id: speciesId, p_token: claim.token, p_status: info.status,
        p_description: info.description, p_source_url: info.sourceUrl, p_license: info.license,
      });
    }
  }

  const id = crypto.randomUUID();
  const imagePath = `${user.id}/${id}.jpg`;
  checked(await admin.storage.from("plant-photos").upload(imagePath, bytes, { contentType: "image/jpeg", upsert: false }));
  const result = await admin.from("observations").insert({
    id, user_id: user.id, species_id: speciesId, image_path: imagePath,
    map_position: mapPosition,
    public_latitude: location.lat, public_longitude: location.lng, observed_day: day,
    occurrence_status: metadata.occurrence, identification_status: "unverified",
    identification_confidence: confidence, idempotency_key: metadata.idempotencyKey,
  }).select("id").single();
  if (result.error) {
    // Remove this attempt's unique image; a concurrent request may have won.
    await admin.storage.from("plant-photos").remove([imagePath]);
    const winner = checked(await admin.from("observations").select("id").eq("user_id", user.id).eq("idempotency_key", metadata.idempotencyKey).maybeSingle());
    if (winner) return json(request, 200, { id: winner.id });
    throw new ApiError("Observation could not be saved. Please try again.", 500);
  }
  return json(request, 201, { id: result.data.id });
}));
