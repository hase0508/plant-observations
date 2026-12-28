// Supabase implementation of the same interface as the local demo store.
import { config } from "./config.js";

export function isRemoteConfigured() {
  return Boolean(config.supabaseUrl && config.supabasePublishableKey);
}

function expect(result) {
  if (result.error) throw new Error(result.error.message || "The request failed.");
  return result.data;
}

export function createRemoteStore(client = window.supabase.createClient(config.supabaseUrl, config.supabasePublishableKey)) {
  const bucket = client.storage.from("plant-photos");
  let user = null;
  const getUser = async () => {
    const { data, error } = await client.auth.getUser();
    if (error && !data?.user) { user = null; return null; }
    user = data.user;
    if (!user) return null;
    const profile = expect(await client.from("profiles").select("id,username").eq("id", user.id).single());
    return profile;
  };
  const requireUser = async () => {
    if (!user) await getUser();
    if (!user) throw new Error("Sign in to continue.");
    return user.id;
  };

  function speciesRow(row) {
    return { id: row.id, scientificName: row.scientific_name, commonName: row.common_name, description: row.description, sourceUrl: row.source_url, sourceLicense: row.source_license, informationStatus: row.information_status };
  }

  async function toObservation(row) {
    let liked = false, favorite = false;
    if (user) {
      [liked, favorite] = await Promise.all(["likes", "favorites"].map(async table => Boolean(expect(await client.from(table).select("observation_id").eq("user_id", user.id).eq("observation_id", row.id).maybeSingle()))));
    }
    return {
      id: row.id, userId: row.user_id, speciesId: row.species_id, commonName: row.common_name || "Unidentified plant",
      scientificName: row.scientific_name || "", description: row.description || "", sourceUrl: row.source_url,
      sourceLicense: row.source_license, username: row.username, imageUrl: bucket.getPublicUrl(row.image_path).data.publicUrl,
      mapPosition: row.map_position,
      lat: row.public_latitude, lng: row.public_longitude,
      region: row.public_latitude === null ? "Location hidden" : "Approximate location",
      observedDay: row.observed_day, createdAt: row.created_at, occurrence: row.occurrence_status,
      identification: row.identification_status, confidence: row.identification_confidence,
      likes: Number(row.like_count || 0), liked, favorite, sample: false,
    };
  }

  async function invoke(name, form) {
    await requireUser();
    const { data, error } = await client.functions.invoke(name, { body: form });
    if (error) {
      let message = error.message;
      try { const body = await error.context.json(); message = body.error || message; } catch { /* generic network error */ }
      throw new Error(message);
    }
    return data;
  }

  return {
    mode: "live", client, getUser,
    async signIn(email, password) { expect(await client.auth.signInWithPassword({ email, password })); return getUser(); },
    async signUp(email, password) {
      const data = expect(await client.auth.signUp({
        email, password, options: { emailRedirectTo: new URL("./", window.location.href).href },
      }));
      return Boolean(data.session);
    },
    async signOut() { expect(await client.auth.signOut()); user = null; },
    async listSpecies() { return expect(await client.from("species").select("id,scientific_name,common_name,description,source_url,source_license,information_status").order("common_name").limit(500)).map(speciesRow); },
    async listObservations(filters = {}) {
      let query = client.from("observation_feed").select("*").order("created_at", { ascending: false });
      if (filters.speciesId) query = query.eq("species_id", filters.speciesId);
      if (filters.userId) query = query.eq("user_id", filters.userId);
      if (filters.from) query = query.gte("observed_day", filters.from);
      if (filters.until) query = query.lt("observed_day", filters.until);
      const start = filters.offset || 0, limit = filters.limit || 50;
      if (filters.favorites) {
        const id = await requireUser();
        const favorites = expect(await client.from("favorites").select("observation_id").eq("user_id", id).order("created_at", { ascending: false }).range(start, start + limit - 1));
        if (!favorites.length) return [];
        query = query.in("id", favorites.map(item => item.observation_id));
      } else query = query.range(start, start + limit - 1);
      return Promise.all(expect(await query).map(toObservation));
    },
    async getObservation(id) {
      const row = expect(await client.from("observation_feed").select("*").eq("id", id).single());
      return toObservation(row);
    },
    async mapGroups(filters, bounds, zoom) {
      const data = expect(await client.rpc("map_observations", {
        south: bounds.south, north: bounds.north, west: bounds.west, east: bounds.east,
        map_zoom: Math.floor(zoom), filter_species: filters.speciesId || null,
        date_from: filters.from || null, date_until: filters.until || null,
      }));
      return {
        observations: Number(data.observations || 0), species: Number(data.species || 0), limited: data.limited,
        groups: (data.groups || []).map((group, index) => ({
          key: String(index), speciesId: group.species_id, lat: group.lat, lng: group.lng,
          count: Number(group.count), ids: group.ids, commonName: group.common_name, records: [],
        })),
      };
    },
    async getProfile(id) {
      const profileId = id || await requireUser();
      return expect(await client.rpc("profile_stats", { profile_id: profileId }));
    },
    async rename(username) {
      const id = await requireUser();
      expect(await client.from("profiles").update({ username }).eq("id", id));
    },
    async identify(image) {
      const form = new FormData();
      form.append("image", image, "plant.jpg");
      return invoke("identify", form);
    },
    async publish(draft) {
      const form = new FormData();
      form.append("image", draft.image, "plant.jpg");
      form.append("metadata", JSON.stringify({
        identificationId: draft.identificationId || null, candidate: draft.candidate,
        candidateSource: draft.choice.startsWith("candidate-") && draft.source === "live" ? "provider" : "manual",
        location: draft.location, occurrence: draft.occurrence,
        mapPosition: draft.mapPosition,
        observedDay: draft.observedDay, idempotencyKey: draft.idempotencyKey,
      }));
      return (await invoke("publish", form)).id;
    },
    async toggleSocial(kind, observationId) {
      const id = await requireUser();
      const row = expect(await client.from(kind).select("observation_id").eq("user_id", id).eq("observation_id", observationId).maybeSingle());
      if (row) expect(await client.from(kind).delete().eq("user_id", id).eq("observation_id", observationId));
      else expect(await client.from(kind).insert({ user_id: id, observation_id: observationId }));
    },
    async sendFeedback({ id, title, body, category }) {
      const sender_id = await requireUser();
      const result = await client.from("feedback").insert({ id, sender_id, title, body, category });
      if (result.error?.code !== "23505") expect(result);
    },
    async proposeCorrection(observationId, proposal, reason, proposedName = null) {
      const id = await requireUser();
      expect(await client.from("correction_requests").insert({ requested_by: id, observation_id: observationId, proposal, reason, proposed_name: proposedName }));
    },
    async deleteObservation(id) { await invoke("delete-observation", { id }); },
  };
}
