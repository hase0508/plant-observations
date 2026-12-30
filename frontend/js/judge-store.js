import { config } from "./config.js";
import { createDemoStore } from "./demo-store.js";

// Only the scientific name is sent. The photo and observation stay in IndexedDB.
async function wikipediaInfo(scientificName) {
  const url = new URL("https://en.wikipedia.org/w/api.php");
  url.search = new URLSearchParams({
    action: "query", format: "json", formatversion: "2", origin: "*",
    titles: scientificName, prop: "extracts|pageprops", redirects: "1",
    exintro: "1", explaintext: "1", exsentences: "2",
  });
  const response = await fetch(url, {
    credentials: "omit", referrerPolicy: "no-referrer", signal: AbortSignal.timeout(5000),
  });
  if (!response.ok) return null;
  const page = (await response.json()).query?.pages?.[0];
  if (!Number.isSafeInteger(page?.pageid) || page.pageid < 1 || page.pageprops?.disambiguation !== undefined) return null;
  return {
    description: page.extract?.trim().slice(0, 1600) || "",
    sourceUrl: "https://en.wikipedia.org/?curid=" + page.pageid,
    sourceLicense: "CC BY-SA 4.0 (Wikipedia extract; see article history and source license)",
  };
}

// The public demo never creates a user or writes to the community database.
export async function createJudgeStore() {
  const store = await createDemoStore("plant-observation-judge-v1");
  const pending = new Map();
  async function enrich(item) {
    const id = item.speciesId || item.id;
    if (!item.scientificName || item.sourceUrl) return item;
    if (!pending.has(id)) {
      const lookup = wikipediaInfo(item.scientificName).then(async info => {
        if (info) await store.saveSpeciesInfo(id, info);
        return info;
      }).catch(() => null).finally(() => pending.delete(id));
      pending.set(id, lookup);
    }
    return { ...item, ...await pending.get(id) };
  }
  return {
    ...store, judge: true,
    async publish(draft) {
      const id = await store.publish(draft);
      // Save first so an unavailable encyclopedia cannot block the observation.
      if (draft.candidate) void store.getObservation(id).then(enrich).catch(() => {});
      return id;
    },
    async getObservation(id) {
      return enrich(await store.getObservation(id));
    },
    async getSpecies(id) {
      const item = (await store.listSpecies()).find(species => species.id === id);
      return item && enrich(item);
    },
    async identify(image) {
      if (config.localJudge) return store.identify(image);
      const form = new FormData();
      form.append("image", image, "plant.jpg");
      const response = await fetch(config.supabaseUrl + "/functions/v1/judge-identify", {
        method: "POST", headers: { apikey: config.supabasePublishableKey }, body: form,
      });
      const data = await response.json();
      if (!response.ok) throw new Error(response.status === 429
        ? "Daily demo limit reached. Try a sample photo or enter a name."
        : "Identification unavailable. Try a sample photo or enter a name.");
      return data;
    },
  };
}
