// Grid clustering in Web Mercator pixel coordinates, split by species.
// Unknown plants are kept individual. Each group contains original observation IDs.
export function worldPixel(lat, lng, zoom) {
  const size = 256 * 2 ** zoom;
  const clamped = Math.max(-85.05112878, Math.min(85.05112878, lat));
  const sin = Math.sin(clamped * Math.PI / 180);
  const wrapped = ((lng + 180) % 360 + 360) % 360;
  return { x: wrapped / 360 * size, y: (.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)) * size };
}

export function groupObservations(observations, zoom, cellSize = 64) {
  const groups = new Map();
  for (const item of observations) {
    if (!Number.isFinite(item.lat) || !Number.isFinite(item.lng)) continue;
    const point = worldPixel(item.lat, item.lng, zoom);
    const key = item.speciesId
      ? `${item.speciesId}|${Math.floor(point.x / cellSize)}|${Math.floor(point.y / cellSize)}`
      : `unknown|${item.id}`;
    if (!groups.has(key)) groups.set(key, { key, speciesId: item.speciesId, records: [], lat: 0, lng: 0 });
    const group = groups.get(key);
    group.records.push(item);
    group.lat += item.lat;
    group.lng += item.lng;
  }
  return [...groups.values()].map(group => ({
    ...group, count: group.records.length,
    lat: group.lat / group.records.length, lng: group.lng / group.records.length,
    ids: group.records.map(item => item.id),
  }));
}

export function inBounds(item, bounds) {
  if (!Number.isFinite(item.lat) || !Number.isFinite(item.lng)) return false;
  if (item.lat < bounds.south || item.lat > bounds.north) return false;
  if (bounds.east - bounds.west >= 360) return true;
  const wrap = lng => ((lng + 180) % 360 + 360) % 360 - 180;
  const west = wrap(bounds.west);
  const east = wrap(bounds.east);
  const lng = wrap(item.lng);
  return west <= east ? lng >= west && lng <= east : lng >= west || lng <= east;
}
