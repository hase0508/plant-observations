import { ApiError } from "./plantnet.js";

export function validateScientificName(value: unknown) {
  if (typeof value !== "string") throw new ApiError("A scientific name is required.");
  const name = value.trim().replace(/\s+/g, " ");
  if (name.length < 3 || name.length > 120 || !name.includes(" ") || !/^[\p{L}][\p{L} .\-×]+$/u.test(name)) {
    throw new ApiError("Enter a valid scientific name or keep the plant unidentified.");
  }
  return name;
}

export function toPublicLocation(value: unknown) {
  if (value === null || value === undefined) return { lat: null, lng: null };
  if (typeof value !== "object") throw new ApiError("Invalid location.");
  const { lat, lng } = value as { lat: unknown; lng: unknown };
  if (typeof lat !== "number" || typeof lng !== "number" ||
      !Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
    throw new ApiError("Invalid location.");
  }
  return {
    lat: Number(Math.min(89.95, Math.floor(lat * 10) / 10 + .05).toFixed(2)),
    lng: Number(Math.min(179.95, Math.floor(lng * 10) / 10 + .05).toFixed(2)),
  };
}

export async function fetchSpeciesInformation(scientificName: string) {
  // An exact article title (including redirects), no generative description.
  const url = new URL("https://en.wikipedia.org/w/api.php");
  for (const [key, value] of Object.entries({
    action: "query", format: "json", formatversion: "2", titles: scientificName,
    prop: "extracts|info|pageprops", inprop: "url", exintro: "1", explaintext: "1",
    exsentences: "2", redirects: "1",
  })) url.searchParams.set(key, value);
  try {
    const response = await fetch(url, {
      headers: { "User-Agent": "PlantObservationHackathon/0.1 (educational prototype)" },
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) return { status: "failed", description: "", sourceUrl: null, license: null };
    const data = await response.json();
    const page = data.query?.pages?.[0];
    if (!page || page.missing || page.pageprops?.disambiguation !== undefined || typeof page.extract !== "string" || !page.extract.trim()) {
      return { status: "unavailable", description: "", sourceUrl: null, license: null };
    }
    // Wikimedia text requires attribution to the article and the source license.
    return { status: "ready", description: page.extract.trim().slice(0, 1600),
      sourceUrl: `https://en.wikipedia.org/?curid=${Number(page.pageid)}`,
      license: "CC BY-SA 4.0 (Wikipedia extract; see article history and source license)" };
  } catch { return { status: "failed", description: "", sourceUrl: null, license: null }; }
}
