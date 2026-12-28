import { config } from "./config.js";
import { icon } from "./icons.js";

const palette = ["#347556", "#956d42", "#5e8545", "#786a91", "#af735f"];
function colorFor(id) {
  let total = 0;
  for (const char of String(id || "")) total = (total * 31 + char.charCodeAt(0)) >>> 0;
  return palette[total % palette.length];
}

export function createMap({ onRefresh, onSelectGroup, onPickLocation }) {
  const L = window.L;
  const map = L.map("map", { zoomControl: false, minZoom: 2, maxZoom: 18, worldCopyJump: true, maxBounds: [[-85, -540], [85, 540]] })
    .setView([35.8, 138.9], window.innerWidth < 640 ? 5 : 6);
  L.control.zoom({ position: "topright" }).addTo(map);
  map.attributionControl.setPrefix(false);
  map.createPane("offline-map");
  map.getPane("offline-map").style.zIndex = "190";
  map.createPane("offline-labels");
  map.getPane("offline-labels").style.zIndex = "195";
  map.getPane("offline-labels").style.pointerEvents = "none";
  const offlineLabels = L.layerGroup().addTo(map);
  let countries = [], cities = [];
  function drawLabels() {
    offlineLabels.clearLayers();
    const zoom = map.getZoom(), bounds = map.getBounds().pad(.08), cells = new Set();
    const places = zoom <= 4 ? countries : cities;
    for (const place of places) {
      if (!Number.isFinite(place.lat) || !Number.isFinite(place.lng) || !bounds.contains([place.lat, place.lng])) continue;
      if (zoom <= 4 && place.rank > zoom + 2) continue;
      if (zoom > 4 && place.rank > zoom - 2) continue;
      const point = map.latLngToLayerPoint([place.lat, place.lng]);
      const cell = Math.floor(point.x / 94) + "|" + Math.floor(point.y / 36);
      if (cells.has(cell)) continue;
      cells.add(cell);
      const label = document.createElement("span");
      label.textContent = place.name;
      L.marker([place.lat, place.lng], {
        pane: "offline-labels", interactive: false, keyboard: false,
        icon: L.divIcon({ className: zoom <= 4 ? "offline-label country-label" : "offline-label city-label", html: label, iconSize: [100, 18], iconAnchor: [50, 9] }),
      }).addTo(offlineLabels);
    }
  }
  // The local world polygons stay beneath the tile pane, so the map works offline.
  const worldData = window.__PLANT_OFFLINE__?.world
    ? Promise.resolve(window.__PLANT_OFFLINE__.world)
    : fetch("assets/vendor/world.geojson").then(response => { if (!response.ok) throw new Error("Offline map file missing."); return response.json(); });
  worldData
    .then(data => {
      countries = data.features.map(feature => ({ name: feature.properties.name, lat: feature.properties.labelLat, lng: feature.properties.labelLng, rank: feature.properties.rank })).sort((a, b) => a.rank - b.rank);
      L.geoJSON(data, {
      pane: "offline-map", interactive: false,
      style: { color: "#a8bdae", weight: .75, fillColor: "#dce7ce", fillOpacity: 1 },
      attribution: '<a href="https://www.naturalearthdata.com/" target="_blank" rel="noopener">Natural Earth</a>',
      }).addTo(map);
      drawLabels();
    })
    .catch(error => console.warn(error.message));
  const placesData = window.__PLANT_OFFLINE__?.places
    ? Promise.resolve(window.__PLANT_OFFLINE__.places)
    : fetch("assets/vendor/places.json").then(response => response.ok ? response.json() : []);
  placesData.then(data => { cities = data; drawLabels(); }).catch(() => {});
  if (config.useOnlineTiles && !window.__PLANT_OFFLINE__) {
    L.tileLayer(config.tileUrl, {
      maxZoom: 18, noWrap: true,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap contributors</a>',
    }).addTo(map);
  }
  const markers = L.layerGroup().addTo(map);
  let picking = false;

  function currentBounds() {
    const bounds = map.getBounds();
    return { south: Math.max(-90, bounds.getSouth()), north: Math.min(90, bounds.getNorth()), west: bounds.getWest(), east: bounds.getEast() };
  }

  function draw(groups) {
    markers.clearLayers();
    const occupied = new Map();
    for (const group of groups) {
      const center = map.latLngToLayerPoint([group.lat, group.lng]);
      const key = Math.round(center.x / 19) + "|" + Math.round(center.y / 19);
      const nearby = occupied.get(key) || 0;
      occupied.set(key, nearby + 1);
      const shift = nearby ? [Math.cos(nearby * 2.4) * 22, Math.sin(nearby * 2.4) * 22] : [0, 0];
      const position = map.layerPointToLatLng(center.add(shift));
      const count = group.count;
      const color = colorFor(group.speciesId);
      const contents = count === 1
        ? `<span class="marker-single" style="--marker-color:${color}">${icon("leaf")}</span>`
        : `<span class="marker-cluster" style="--marker-color:${color}">${count}</span>`;
      const marker = L.marker(position, {
        icon: L.divIcon({ className: "plant-marker", html: contents, iconSize: count === 1 ? [34, 42] : [46, 46], iconAnchor: count === 1 ? [17, 38] : [23, 23] }),
        title: count === 1 ? "Plant observation" : `${count} observations of one species`,
        keyboard: true,
      }).addTo(markers);
      marker.on("click", async () => {
        if (picking) { onPickLocation(group.lat, group.lng); return; }
        marker.bindPopup('<div class="map-popup"><p>Loading observation…</p></div>', { maxWidth: 260 }).openPopup();
        try {
          const contents = await onSelectGroup(group);
          if (markers.hasLayer(marker)) marker.setPopupContent(contents);
        } catch (error) {
          const message = document.createElement("div");
          message.textContent = error.message;
          if (markers.hasLayer(marker)) marker.setPopupContent(message);
        }
      });
    }
  }

  map.on("moveend zoomend", () => { drawLabels(); onRefresh(); });
  map.on("click", event => {
    if (picking) onPickLocation(event.latlng.lat, ((event.latlng.lng + 180) % 360 + 360) % 360 - 180);
  });

  return {
    currentBounds, draw,
    zoom: () => map.getZoom(),
    zoomTo(lat, lng) { map.setView([lat, lng], Math.min(map.getZoom() + 2, 18)); },
    locate(lat, lng) { map.setView([lat, lng], 9); },
    setPicking(value) {
      picking = value;
      map.closePopup();
      map.getContainer().style.cursor = value ? "crosshair" : "";
      document.getElementById("mapPickBanner").hidden = !value;
    },
    show() { requestAnimationFrame(() => { map.invalidateSize(); onRefresh(); }); },
  };
}
