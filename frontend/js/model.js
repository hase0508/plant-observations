export function normalizeName(name) {
  return String(name || "").trim().replace(/\s+/g, " ").toLowerCase();
}

export function localDate(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function approximateLocation(lat, lng) {
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
    throw new Error("Choose a valid location.");
  }
  // Cell centres; raw coordinates are never stored. Avoid returning a point outside the world.
  return {
    lat: Number(Math.min(89.95, Math.floor(lat * 10) / 10 + .05).toFixed(2)),
    lng: Number(Math.min(179.95, Math.floor(lng * 10) / 10 + .05).toFixed(2)),
  };
}

export function periodBounds(period, now = new Date()) {
  if (period === "all") return {};
  const date = days => new Date(now.getTime() - days * 86400000).toISOString().slice(0, 10);
  if (period === "recent") return { from: date(30), until: date(-1) };
  if (period === "previous") return { from: date(60), until: date(30) };
  return {};
}

export function filterObservations(observations, { speciesId, from, until, userId } = {}) {
  return observations.filter(item =>
    (!speciesId || item.speciesId === speciesId) &&
    (!from || item.observedDay >= from) &&
    (!until || item.observedDay < until) &&
    (!userId || item.userId === userId)
  );
}

export function profileStats(observations, userId) {
  const own = observations.filter(item => item.userId === userId);
  const species = new Set(own.map(item => item.speciesId).filter(Boolean));
  // Provisional scoring agreed as a reversible MVP proposal.
  // Sample observations count only within the local demonstration profile.
  const xp = own.length * 10 + species.size * 20;
  return { observations: own.length, species: species.size, likes: own.reduce((sum, item) => sum + (item.likes || 0), 0), xp, level: Math.floor(xp / 100) + 1 };
}
