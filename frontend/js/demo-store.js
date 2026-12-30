import { createSampleState } from "./sample-data.js";
import { filterObservations, normalizeName, profileStats, approximateLocation } from "./model.js";
import { groupObservations, inBounds } from "./cluster.js";

const USER = "local-explorer";
const DB_NAME = "plant-observation-local-v1";

function openDatabase(name) {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(name, 1);
    request.onupgradeneeded = () => request.result.createObjectStore("state");
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function readState(db) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction("state");
    const request = tx.objectStore("state").get("app");
    request.onsuccess = () => resolve(request.result || createSampleState());
    request.onerror = () => reject(request.error);
  });
}

function mutateState(db, callback) {
  // Read and write in one transaction so two open tabs cannot overwrite each other.
  return new Promise((resolve, reject) => {
    const tx = db.transaction("state", "readwrite");
    const store = tx.objectStore("state");
    const request = store.get("app");
    let result;
    let failure;
    request.onsuccess = () => {
      try {
        const state = request.result || createSampleState();
        result = callback(state);
        store.put(state, "app");
      } catch (error) {
        failure = error;
        tx.abort();
      }
    };
    tx.oncomplete = () => resolve(result);
    tx.onabort = () => reject(failure || tx.error || new Error("Couldn't save the local record."));
    tx.onerror = () => reject(tx.error);
  });
}

function joinObservation(state, item) {
  const species = state.species.find(record => record.id === item.speciesId);
  const author = state.profiles.find(profile => profile.id === item.userId);
  return {
    ...item,
    commonName: species?.commonName || "Unidentified plant",
    scientificName: species?.scientificName || "",
    description: species?.description || "",
    sourceUrl: species?.sourceUrl || null,
    sourceLicense: species?.sourceLicense || null,
    username: author?.username || "Explorer",
    likes: (item.baseLikes || 0) + state.likes.filter(like => like.observationId === item.id).length,
    liked: state.likes.some(like => like.observationId === item.id && like.userId === USER),
    favorite: state.favorites.some(favorite => favorite.observationId === item.id && favorite.userId === USER),
  };
}

export async function createDemoStore(name = DB_NAME) {
  const db = await openDatabase(name);
  const read = () => readState(db);
  const write = callback => mutateState(db, callback);
  return {
    mode: "demo",
    async getUser() { return (await read()).profiles.find(profile => profile.id === USER); },
    async listSpecies() { return (await read()).species; },
    async saveSpeciesInfo(id, info) {
      return write(state => {
        const species = state.species.find(item => item.id === id);
        if (species && !species.sourceUrl) Object.assign(species, info);
      });
    },
    async listObservations(filters = {}) {
      const state = await read();
      let result = filterObservations(state.observations, filters);
      if (filters.favorites) result = result.filter(item => state.favorites.some(f => f.observationId === item.id && f.userId === USER));
      result.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      return result.slice(filters.offset || 0, (filters.offset || 0) + (filters.limit || 50)).map(item => joinObservation(state, item));
    },
    async getObservation(id) {
      const state = await read();
      const item = state.observations.find(record => record.id === id);
      if (!item) throw new Error("This observation is no longer available.");
      return joinObservation(state, item);
    },
    async mapGroups(filters, bounds, zoom) {
      const state = await read();
      const matching = filterObservations(state.observations, filters);
      const visible = matching.filter(item => inBounds(item, bounds)).map(item => joinObservation(state, item));
      return { groups: groupObservations(visible, zoom), observations: visible.length, species: new Set(visible.map(item => item.speciesId).filter(Boolean)).size };
    },
    async getProfile(id = USER) {
      const state = await read();
      const profile = state.profiles.find(item => item.id === id);
      if (!profile) throw new Error("This profile is unavailable.");
      return { ...profile, ...profileStats(state.observations.map(item => joinObservation(state, item)), id) };
    },
    async rename(username) {
      return write(state => { state.profiles.find(item => item.id === USER).username = username; });
    },
    async identify(image) {
      // Optional local server bridge; the real service is only available with a configured secret.
      if (window.__PLANT_OFFLINE__) throw new Error("This offline demo has no live identification connection. Use a scientific name, an unidentified record, or the labeled sample photo.");
      const form = new FormData();
      form.append("image", image, "plant.jpg");
      try {
        const response = await fetch("/api/identify", { method: "POST", body: form });
        const body = await response.json();
        if (!response.ok) throw new Error(body.error || "Identification failed.");
        return body;
      } catch (error) {
        throw new Error(error.message || "Identification is unavailable.");
      }
    },
    async publish(draft) {
      return write(state => {
        const existing = state.observations.find(item => item.userId === USER && item.idempotencyKey === draft.idempotencyKey);
        if (existing) return existing.id;
        let speciesId = null;
        if (draft.candidate) {
          const name = normalizeName(draft.candidate.scientificName);
          if (!name) throw new Error("Enter a scientific name or leave the plant unidentified.");
          let species = state.species.find(item => normalizeName(item.scientificName) === name);
          if (!species) {
            species = {
              id: crypto.randomUUID(), scientificName: draft.candidate.scientificName.trim(),
              commonName: draft.candidate.commonName || draft.candidate.scientificName.trim(),
              description: "", sourceUrl: null, sourceLicense: null,
            };
            state.species.push(species);
          }
          speciesId = species.id;
        }
        const location = draft.location ? approximateLocation(draft.location.lat, draft.location.lng) : null;
        const id = crypto.randomUUID();
        state.observations.push({
          id, userId: USER, speciesId, imageUrl: draft.imageUrl, sampleIndex: draft.sampleIndex,
          mapPosition: draft.mapPosition,
          lat: location?.lat ?? null, lng: location?.lng ?? null, region: location ? "Approximate location" : "Location hidden",
          occurrence: draft.occurrence, observedDay: draft.observedDay, createdAt: new Date().toISOString(),
          identification: "unverified", confidence: draft.source === "live" ? draft.candidate?.score ?? null : null,
          sample: true, baseLikes: 0, idempotencyKey: draft.idempotencyKey,
        });
        return id;
      });
    },
    async toggleSocial(kind, observationId) {
      if (!["likes", "favorites"].includes(kind)) throw new Error("Invalid action.");
      return write(state => {
        if (!state.observations.some(item => item.id === observationId)) throw new Error("Observation not found.");
        const index = state[kind].findIndex(item => item.userId === USER && item.observationId === observationId);
        if (index < 0) state[kind].push({ userId: USER, observationId });
        else state[kind].splice(index, 1);
      });
    },
    async sendFeedback(feedback) {
      return write(state => {
        state.feedback ??= [];
        if (!state.feedback.some(item => item.id === feedback.id)) {
          state.feedback.push({ ...feedback, userId: USER, createdAt: new Date().toISOString() });
        }
      });
    },
    async proposeCorrection(observationId, proposal, reason, proposedName = null) {
      return write(state => state.corrections.push({ id: crypto.randomUUID(), observationId, userId: USER, proposal, reason, proposedName, status: "pending", createdAt: new Date().toISOString() }));
    },
    async deleteObservation(id) {
      return write(state => {
        const index = state.observations.findIndex(item => item.id === id && item.userId === USER);
        if (index < 0) throw new Error("You can only remove your own observations.");
        state.observations.splice(index, 1);
        for (const key of ["likes", "favorites", "corrections"]) state[key] = state[key].filter(item => item.observationId !== id);
      });
    },
  };
}
