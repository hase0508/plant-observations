// Shared by the local development bridge and the hosted identification function.
export class ApiError extends Error {
  constructor(message, status = 400) { super(message); this.status = status; }
}

// Remove application/comment segments before the JPEG scan, including EXIF/IPTC.
// The client has already decoded and re-encoded the image. This provides server
// validation of the container, dimensions, size and metadata before forwarding.
export function sanitizeJpeg(input) {
  const bytes = new Uint8Array(input);
  if (bytes.length < 20 || bytes.length > 3 * 1024 * 1024 ||
      bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes.at(-2) !== 0xff || bytes.at(-1) !== 0xd9) {
    throw new ApiError("Choose a JPEG image under 3 MB.", 400);
  }
  const parts = [bytes.slice(0, 2)];
  let position = 2, dimensions = false, scanned = false;
  const frameMarkers = new Set([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf]);
  while (position < bytes.length - 2) {
    const start = position;
    if (bytes[position++] !== 0xff) throw new ApiError("Invalid JPEG structure.");
    while (bytes[position] === 0xff) position++;
    const marker = bytes[position++];
    if (position + 2 > bytes.length) throw new ApiError("Invalid JPEG structure.");
    const size = bytes[position] * 256 + bytes[position + 1];
    const end = position + size;
    if (size < 2 || end > bytes.length) throw new ApiError("Invalid JPEG structure.");
    if (frameMarkers.has(marker)) {
      if (size < 8) throw new ApiError("Invalid JPEG dimensions.");
      const height = bytes[position + 3] * 256 + bytes[position + 4];
      const width = bytes[position + 5] * 256 + bytes[position + 6];
      if (!width || !height || width > 1600 || height > 1600) throw new ApiError("Photo dimensions cannot exceed 1600 pixels.");
      dimensions = true;
    }
    if (marker === 0xda) {
      // Only a single baseline scan is accepted. Client-produced JPEGs use this
      // format. Reject extra marker segments inside or after the scan.
      if (!dimensions) throw new ApiError("Invalid JPEG frame.");
      let scan = end;
      while (scan < bytes.length - 2) {
        if (bytes[scan++] !== 0xff) continue;
        while (bytes[scan] === 0xff) scan++;
        const next = bytes[scan++];
        if (next !== 0 && (next < 0xd0 || next > 0xd7)) throw new ApiError("Unsupported JPEG scan.");
      }
      parts.push(bytes.slice(start));
      scanned = true;
      break;
    }
    if (marker < 0xe0 || marker > 0xef) {
      if (marker !== 0xfe) parts.push(bytes.slice(start, end));
    }
    position = end;
  }
  if (!scanned) throw new ApiError("JPEG image has no valid scan.");
  const result = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let offset = 0;
  for (const part of parts) { result.set(part, offset); offset += part.length; }
  return result;
}

export async function imageHash(bytes) {
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  return Array.from(digest, byte => byte.toString(16).padStart(2, "0")).join("");
}

export function parseCandidates(response) {
  return (Array.isArray(response.results) ? response.results : []).slice(0, 5).flatMap(item => {
    const species = item.species || {};
    const scientificName = species.scientificNameWithoutAuthor || species.scientificName;
    if (typeof scientificName !== "string" || !scientificName.trim() || scientificName.length > 120 ||
        typeof item.score !== "number" || !Number.isFinite(item.score) || item.score < 0 || item.score > 1) return [];
    const commonName = Array.isArray(species.commonNames) ? species.commonNames.find(name => typeof name === "string" && name.length <= 120) : null;
    const gbifId = item.gbif?.id;
    return [{
      scientificName: scientificName.trim(), commonName: commonName || scientificName,
      score: item.score, taxonomyKey: gbifId && /^\d+$/.test(String(gbifId)) ? "gbif:" + gbifId : null,
    }];
  });
}

export async function identifyPlant(bytes, key, fetchImpl = fetch) {
  if (!key) throw new ApiError("Live identification is unavailable. Enter a name or keep the plant unidentified.", 503);
  const form = new FormData();
  form.append("images", new Blob([bytes], { type: "image/jpeg" }), "plant.jpg");
  form.append("organs", "auto");
  const url = new URL("https://my-api.plantnet.org/v2/identify/all");
  url.searchParams.set("api-key", key);
  url.searchParams.set("lang", "en");
  url.searchParams.set("nb-results", "5");
  let response;
  try { response = await fetchImpl(url, { method: "POST", body: form, signal: AbortSignal.timeout(20000) }); }
  catch (error) {
    const timeout = error?.name === "TimeoutError" || error?.name === "AbortError";
    throw new ApiError(timeout ? "Identification timed out. Please try again." : "Could not reach the plant identification service.", timeout ? 504 : 502);
  }
  if (response.status === 404) return [];
  if (response.status === 429) throw new ApiError("Identification quota reached. Try another time or enter a name.", 429);
  if (!response.ok) throw new ApiError("The plant identification service could not complete the request.", 502);
  try { return parseCandidates(await response.json()); }
  catch { throw new ApiError("The plant identification service returned an unexpected response.", 502); }
}
