import { mountIcons, icon } from "./icons.js";
import { createDemoStore } from "./demo-store.js";
import { config } from "./config.js";
import { isRemoteConfigured, createRemoteStore } from "./remote-store.js";
import { createMap } from "./map.js";
import { approximateLocation, periodBounds, localDate } from "./model.js";
import { demoCandidates } from "./sample-data.js";
import { preparePhoto, captureVideo, getLocation, samplePhoto } from "./media.js";
import { escape, photo, badges, sourceLink, recentCard, guideCard, empty, heading, wrap, back, profileView } from "./views.js";

const $ = id => document.getElementById(id);
let store, user, map;
let species = [];
let route = { name: "map" };
let history = [];
let renderVersion = 0;
let mapRequest = 0;
let refreshTimer;
let toastTimer;
let cameraStream;
let guideTab = "all";
let guideLimit = 30;
let pickMode = false;

function newDraft() {
  return {
    image: null, imageUrl: null, sampleIndex: null, identificationId: null,
    candidates: [], candidate: null, source: null, location: null,
    occurrence: "unknown", observedDay: localDate(),
    manualName: "", choice: "unknown", idempotencyKey: crypto.randomUUID(),
  };
}
let draft = newDraft();

function toast(message) {
  clearTimeout(toastTimer);
  $("toast").textContent = message;
  $("toast").hidden = false;
  toastTimer = setTimeout(() => { $("toast").hidden = true; }, 4200);
}

async function withBusy(message, operation) {
  $("busyText").textContent = message;
  $("busy").hidden = false;
  try { return await operation(); }
  finally { $("busy").hidden = true; }
}

function stopCamera() {
  if (!cameraStream) return;
  for (const track of cameraStream.getTracks()) track.stop();
  cameraStream = null;
}

async function updateUser() {
  user = await store.getUser();
  $("accountName").textContent = user?.username || "Sign in";
  $("accountButton").classList.toggle("signed-out", !user);
  const stats = user ? await store.getProfile(user.id) : { level: 1, xp: 0 };
  $("levelText").textContent = user ? "Level " + stats.level : "Join the community";
  $("xpBar").style.width = (stats.xp % 100) + "%";
}

async function refreshSpecies() {
  species = await store.listSpecies();
  const previous = $("speciesFilter").value;
  $("speciesFilter").innerHTML = '<option value="">All species</option>' + species
    .map(item => `<option value="${escape(item.id)}">${escape(item.commonName || item.scientificName)}</option>`).join("");
  if (species.some(item => item.id === previous)) $("speciesFilter").value = previous;
}

function mapFilters() {
  return { speciesId: $("speciesFilter").value, ...periodBounds($("periodFilter").value) };
}

function scheduleMapRefresh() {
  clearTimeout(refreshTimer);
  refreshTimer = setTimeout(refreshMap, 100);
}

async function refreshMap() {
  if (!map || route.name !== "map") return;
  const request = ++mapRequest;
  try {
    const filters = mapFilters();
    const [data, recent] = await Promise.all([store.mapGroups(filters, map.currentBounds(), map.zoom()), store.listObservations({ ...filters, limit: 7 })]);
    if (request !== mapRequest || route.name !== "map") return;
    map.draw(data.groups);
    $("mapCount").textContent = `${data.observations} observation${data.observations === 1 ? "" : "s"} in view${data.limited ? " · Zoom for more" : ""}`;
    $("mapStats").innerHTML = `<div><strong>${data.observations}</strong><span>Observations in view</span></div><div><strong>${data.species}</strong><span>Species in view</span></div>`;
    $("recentList").innerHTML = recent.map(recentCard).join("") || empty("No observations", "Try another species or time period.");
  } catch (error) {
    if (request === mapRequest) { $("mapCount").textContent = "Map data unavailable"; toast(error.message); }
  }
}

async function groupPopup(group) {
  if (group.count === 1) {
    const item = group.records?.[0] || await store.getObservation(group.ids[0]);
    return `<div class="map-popup">${photo(item, "map-frame")}<h3>${escape(item.commonName)}</h3><p>${escape(item.region)} · ${escape(item.observedDay)}</p>${item.sample ? '<p>Illustrative demo record</p>' : ""}<button class="primary" data-action="detail" data-id="${escape(item.id)}">View observation</button></div>`;
  }
  const item = group.records?.[0] || await store.getObservation(group.ids[0]);
  const records = group.records?.slice(0, 12) || [];
  return `<div class="map-popup"><h3>${escape(item.commonName)}</h3><p>${group.count} observations in this map cell</p>
      <button class="primary" data-action="zoom" data-lat="${group.lat}" data-lng="${group.lng}">Zoom in</button>
      <div class="cluster-list">${records.length ? records.map(record => `<button data-action="detail" data-id="${escape(record.id)}">${escape(record.observedDay)} · ${escape(record.username)} ${icon("chevron")}</button>`).join("") : group.ids.slice(0, 12).map((id, i) => `<button data-action="detail" data-id="${escape(id)}">Observation ${i + 1} ${icon("chevron")}</button>`).join("")}</div></div>`;
}

function closeDrawer() {
  $("drawer").classList.remove("open");
  $("drawer").setAttribute("aria-hidden", "true");
  $("drawerBackdrop").hidden = true;
}

function openDrawer() {
  $("drawer").innerHTML = `<div class="drawer-head"><h2>Settings</h2><button data-action="close-menu" aria-label="Close settings">${icon("x")}</button></div>
  <div class="drawer-menu">
    <button data-action="settings-account">${icon("user")} Account <span>${icon("chevron")}</span></button>
    <button data-action="settings-display">${icon("globe")} Display & language <span>${icon("chevron")}</span></button>
    <button data-action="settings-privacy">${icon("shield")} Privacy <span>${icon("chevron")}</span></button>
    <button data-action="feedback">${icon("edit")} Feedback <span>${icon("chevron")}</span></button>
    <button data-action="about">${icon("info")} About & credits <span>${icon("chevron")}</span></button>
    ${store.mode === "live" && !store.developer ? `<button data-action="${user ? "signout" : "auth"}">${icon("logout")} ${user ? "Sign out" : "Sign in"} <span>${icon("chevron")}</span></button>` : ""}
  </div>`;
  $("drawerBackdrop").hidden = false;
  $("drawer").classList.add("open");
  $("drawer").setAttribute("aria-hidden", "false");
  $("drawer").querySelector("button").focus();
}

async function navigate(name, id = null, remember = true) {
  closeDrawer();
  stopCamera();
  if (remember && (route.name !== name || route.id !== id)) history.push({ ...route });
  route = { name, id };
  if (name !== "map") { pickMode = false; map?.setPicking(false); }
  $("navGuide").classList.toggle("active", ["guide", "species", "detail"].includes(name));
  $("navSettings").classList.toggle("active", name.startsWith("settings") || name === "about");
  $("navCamera").classList.toggle("active", name === "camera");
  $("mapView").hidden = name !== "map";
  $("contentView").hidden = name === "map";
  if (name === "map") {
    ++renderVersion;
    map?.show();
    return;
  }
  $("contentView").scrollTop = 0;
  await renderPage();
}

async function goBack() {
  const previous = history.pop() || { name: "map" };
  await navigate(previous.name, previous.id, false);
}

async function renderPage() {
  const version = ++renderVersion;
  const activeRoute = { ...route };
  if (activeRoute.name !== "camera") $("contentView").innerHTML = wrap(empty("Loading…"));
  let html;
  switch (activeRoute.name) {
    case "guide": html = await renderGuide(); break;
    case "detail": html = await renderDetail(activeRoute.id); break;
    case "species": html = await renderSpecies(activeRoute.id); break;
    case "profile": html = await renderProfile(activeRoute.id); break;
    case "camera": html = renderCamera(); break;
    case "correction": html = renderCorrection(activeRoute.id); break;
    case "feedback": html = renderFeedback(); break;
    case "auth": html = renderAuth(); break;
    case "settings-account": html = renderAccount(); break;
    case "settings-display": html = renderDisplay(); break;
    case "settings-privacy": html = renderPrivacy(); break;
    case "about": html = renderAbout(); break;
    default: html = wrap(empty("Page unavailable"));
  }
  if (version === renderVersion && route.name !== "map") $("contentView").innerHTML = html;
}

async function renderGuide() {
  const tabs = [
    ["all", "Explore", "globe"], ["mine", "Collection", "book"], ["favorites", "Favorites", "bookmark"],
  ].map(([id, label, glyph]) => `<button data-action="guide-tab" data-id="${id}" class="${guideTab === id ? "selected" : ""}">${icon(glyph)} ${label}</button>`).join("");
  let records = [];
  if (guideTab === "all" || user) {
    records = await store.listObservations({
      ...(guideTab === "mine" ? { userId: user.id } : {}),
      ...(guideTab === "favorites" ? { favorites: true } : {}), limit: guideLimit,
    });
  }
  const body = records.length ? `<div class="guide-grid">${records.map(guideCard).join("")}</div>` :
    empty(!user && guideTab !== "all" ? "Sign in to use your collection" : "Nothing here yet", guideTab === "favorites" ? "Save an observation to find it again." : "Find and record a plant to add to your field guide.");
  return wrap(heading("Field guide", "Browse plant observations and build your collection.", `<button class="primary" data-action="camera">${icon("camera")} New observation</button>`) +
    `<div class="tab-row">${tabs}</div>${body}${!user && guideTab !== "all" ? '<button class="primary" data-action="auth" style="margin-top:14px">Sign in</button>' : ""}${records.length === guideLimit ? '<button data-action="load-more" class="secondary" style="margin:20px auto;display:flex">Load more</button>' : ""}`);
}

async function renderDetail(id) {
  const item = await store.getObservation(id);
  const owner = user?.id === item.userId;
  const confidence = item.confidence == null ? "" : `<p class="notice">Plant identification model score: ${Math.round(item.confidence * 100)}%. Identification is unverified.</p>`;
  return wrap(back("Back") + `<article class="detail-card">
    ${photo(item, "detail-photo")}
    <div class="detail-info"><h1>${escape(item.commonName)}</h1><em class="scientific">${escape(item.scientificName)}</em>${badges(item)}
      <p>${escape(item.description || "Species information is not available yet.")}</p>${sourceLink(item)}
      ${item.sourceLicense ? `<p style="font-size:11px">Description license: ${escape(item.sourceLicense)}</p>` : ""}
      ${confidence}<div class="detail-facts"><div>${icon("calendar")} Observed ${escape(item.observedDay)}</div><div>${icon("map-pin")} ${escape(item.region)}${item.lat == null ? "" : ` · ${Number(item.lat).toFixed(2)}°, ${Number(item.lng).toFixed(2)}°`}</div></div>
      <button class="author" data-action="profile" data-id="${escape(item.userId)}"><span class="avatar">${icon("user")}</span>${escape(item.username)} ${icon("chevron")}</button>
      <div class="detail-actions">
        <button class="secondary social ${item.liked ? "active" : ""}" data-action="like" data-id="${escape(id)}" aria-pressed="${item.liked}">${icon("heart")} ${item.likes}</button>
        <button class="secondary social ${item.favorite ? "active" : ""}" data-action="favorite" data-id="${escape(id)}" aria-pressed="${item.favorite}">${icon("bookmark")} ${item.favorite ? "Saved" : "Save"}</button>
        <button class="secondary" data-action="correction" data-id="${escape(id)}">${icon("edit")} Suggest edit</button>
      </div>
      ${item.speciesId ? `<button class="primary full-width" data-action="species" data-id="${escape(item.speciesId)}">View species guide ${icon("arrow-right")}</button>` : ""}
      ${owner ? `<button class="danger full-width" data-action="delete" data-id="${escape(id)}">${icon("trash")} Remove observation</button>` : ""}
    </div></article>`);
}

async function renderSpecies(id) {
  const selected = store.judge ? await store.getSpecies(id) : species.find(item => item.id === id);
  if (!selected) return wrap(back() + empty("Species unavailable"));
  const observations = await store.listObservations({ speciesId: id, limit: 100 });
  const representative = [...observations].sort((a, b) => b.likes - a.likes)[0];
  return wrap(back() + heading(selected.commonName || selected.scientificName, selected.scientificName) +
    `<article class="detail-card">${photo(representative || selected, "detail-photo")}<div class="detail-info">
      <h2>About this species</h2><p>${escape(selected.description || "Species information is not available yet.")}</p>${sourceLink(selected)}
      ${selected.sourceLicense ? `<p style="font-size:11px">Description license: ${escape(selected.sourceLicense)}</p>` : ""}
      <p class="notice">${observations.length}${observations.length === 100 ? "+" : ""} recorded observation${observations.length === 1 ? "" : "s"}. These records reflect observed plants.</p>
      <button class="primary" data-action="map-species" data-id="${escape(id)}">${icon("map")} Explore on map</button></div></article>
      <div class="panel-section-title"><h2>Observations of this species</h2></div><div class="guide-grid">${observations.map(guideCard).join("") || empty("No observations")}</div>`);
}

async function renderProfile(id) {
  const profileId = id || user?.id;
  if (!profileId) return wrap(heading("My profile") + empty("Join the community", "Sign in to record plants and keep a field guide.") + '<button class="primary full-width" data-action="auth" style="margin-top:14px">Sign in</button>', true);
  const [profile, observations] = await Promise.all([store.getProfile(profileId), store.listObservations({ userId: profileId, limit: 60 })]);
  return profileView(profile, observations, user?.id === profileId);
}

function renderCamera() {
  if (store.mode === "live" && !user) return wrap(heading("New observation", "Sign in to identify and publish a plant.") + '<button class="primary" data-action="auth">Sign in</button>', true);
  const preview = draft.imageUrl ? photo({ imageUrl: draft.imageUrl, sampleIndex: draft.sampleIndex, commonName: "Selected plant" }) :
    `<div class="camera-empty"><span>${icon("camera")}</span><strong>Photograph a plant</strong><p>Capture a clear image of its leaves or flowers.</p></div>`;
  const candidates = draft.candidates.map((candidate, index) => `<label class="candidate"><input type="radio" name="candidate" value="candidate-${index}" ${draft.choice === "candidate-" + index ? "checked" : ""}><span class="candidate-text"><strong>${escape(candidate.commonName || candidate.scientificName)}</strong><em>${escape(candidate.scientificName)}</em></span>${candidate.score == null ? "" : `<span class="candidate-score">${Math.round(candidate.score * 100)}%</span>`}</label>`).join("");
  const positionText = draft.location ? `Approximate map location: ${draft.location.lat.toFixed(2)}°, ${draft.location.lng.toFixed(2)}°` : "No location selected.";
  return wrap(heading("New observation", "Add a plant to the observation map and field guide.") +
    `<form id="publishForm">
      <section class="form-card"><h2>Plant photo</h2><p>Choose or take one clear photo. Original location metadata is removed.</p>
        <div class="camera-preview" id="cameraPreview">${preview}</div>
        ${draft.image ? `<div class="frame-editor">
          <h2>Map preview</h2>
          ${photo(draft, "map-frame")}
          <label>Adjust visible area
            <input id="mapPosition" type="range" min="0" max="100" value="${draft.mapPosition}">
          </label>
          <p>Only the map preview changes. The full photo is saved.</p>
        </div>` : ""}
        <div class="field-row"><button type="button" class="primary" data-action="live-camera">${icon("camera")} Camera</button><button type="button" class="secondary" data-action="choose-photo">${icon("image")} Choose file</button></div>
        <input type="file" accept="image/*" id="photoInput" hidden>
        ${store.mode === "demo" ? '<button type="button" class="text-button" data-action="sample-photo">Use a sample plant photo</button>' : ""}
        ${store.judge ? '<p class="notice">Identify plant sends your chosen photo to Pl@ntNet. Sample photos use an illustrative result.</p>' : ""}
      </section>
      <section class="form-card"><h2>Identification</h2><p>Let the identification model suggest possible species, then choose the best match.</p>
        <button type="button" class="secondary full-width" data-action="identify" ${draft.image ? "" : "disabled"} style="margin-top:13px">${icon("leaf")} Identify plant</button>
        ${draft.source === "sample" ? '<p class="notice warning">Illustrative sample result. No live plant identification was performed.</p>' : ""}
        ${draft.source === "live" ? '<p class="notice">Candidates generated by Pl@ntNet. Results remain unverified until reviewed.</p>' : ""}
        ${draft.source === "live" && draft.candidates.length > 0 && Number(draft.candidates[0].score) < 0.5 ? '<p class="notice warning">Low confidence. Try another clear photograph or keep the plant unidentified for later review.</p>' : ""}
        <div class="candidate-list">${candidates}
          <label class="candidate"><input type="radio" name="candidate" value="manual" ${draft.choice === "manual" ? "checked" : ""}><span class="candidate-text"><strong>Enter a scientific name</strong><em>For a manually identified species</em></span></label>
          <input type="text" name="manualName" id="manualName" placeholder="e.g. Prunus serrulata" value="${escape(draft.manualName)}" maxlength="120" ${draft.choice === "manual" ? "" : "hidden"}>
          <label class="candidate"><input type="radio" name="candidate" value="unknown" ${draft.choice === "unknown" ? "checked" : ""}><span class="candidate-text"><strong>Unidentified plant</strong><em>Keep an unverified record for later review</em></span></label>
        </div>
      </section>
      <section class="form-card"><h2>Observation details</h2><div class="form-field"><label for="observedDay">Date observed</label><input type="date" id="observedDay" name="observedDay" value="${escape(draft.observedDay)}" max="${localDate()}" required></div>
        <div class="form-field"><label for="occurrence">Growing condition</label><select id="occurrence" name="occurrence"><option value="unknown" ${draft.occurrence === "unknown" ? "selected" : ""}>Unknown</option><option value="wild" ${draft.occurrence === "wild" ? "selected" : ""}>Wild / natural</option><option value="cultivated" ${draft.occurrence === "cultivated" ? "selected" : ""}>Cultivated / planted</option></select></div>
        <div class="form-field"><strong>${store.judge ? "Map location" : "Public location"}</strong><p>${escape(positionText)}</p><div class="field-row"><button type="button" class="secondary" data-action="geolocation">${icon("locate")} Use my location</button><button type="button" class="secondary" data-action="choose-location">${icon("map-pin")} Choose on map</button></div>
        ${draft.location ? '<button type="button" class="text-button" data-action="hide-location">Remove location</button>' : ""}
        <p class="notice">Only the centre of an approximate area is saved. Hide the location for a sensitive species or private place.</p></div>
      </section>
      <section class="form-card"><h2>${store.mode === "demo" ? "Review & save" : "Review & publish"}</h2><p>${store.mode === "demo" ? "This observation will be saved in this browser's local demo collection." : "Your photo and observation will be public. Check the image and the approximate location before publishing."}</p>
        <label class="candidate" style="margin:13px 0"><input type="checkbox" id="publishConsent" required><span class="candidate-text"><strong>${store.mode === "demo" ? "Save to local collection" : "I agree to publish this observation"}</strong><em>I have the right to share the photo and checked its privacy.</em></span></label>
        <button type="submit" class="primary full-width" ${draft.image ? "" : "disabled"}>${icon("upload")} ${store.mode === "demo" ? "Save observation" : "Publish observation"}</button><p id="publishError" class="form-error" hidden></p>
      </section>
    </form>`, true);
}

function feedbackKey() {
  return "feedback-draft:" + user.id;
}

function renderFeedback() {
  const saved = JSON.parse(localStorage.getItem(feedbackKey()) || "{}");
  const categories = { bug: "Bug", suggestion: "Suggestion", opinion: "Opinion" };
  return wrap(`<form class="form-card" id="feedbackForm" data-id="${escape(saved.id || crypto.randomUUID())}">
    <div class="drawer-head"><h2>Feedback</h2><button type="button" data-action="back" aria-label="Close">${icon("x")}</button></div>
    <div class="form-field"><label for="feedbackTitle">Title</label>
      <input id="feedbackTitle" name="title" maxlength="100" required value="${escape(saved.title)}"></div>
    <div class="form-field"><label for="feedbackBody">Message</label>
      <textarea id="feedbackBody" name="body" rows="8" maxlength="3000" required>${escape(saved.body)}</textarea></div>
    <fieldset class="feedback-types"><legend>Category</legend>
      ${Object.entries(categories).map(([value, label]) => `<label><input required type="radio" name="category" value="${value}" ${value === saved.category ? "checked" : ""}> ${label}</label>`).join("")}
    </fieldset>
    <div class="field-row"><button class="secondary" type="button" data-action="save-feedback">Save draft</button>
      <button class="primary" type="submit">Send</button></div>
    <p>${store.mode === "demo" ? "Local demo · Feedback stays on this device." : "Only the administrator can read your feedback."}</p>
  </form>`, true);
}

function feedbackData(form) {
  return { ...Object.fromEntries(new FormData(form)), id: form.dataset.id };
}

function renderCorrection(id) {
  const note = store.mode === "demo" ? "Your suggestion stays in this browser." : "Suggest a change for the administrator to review.";
  return wrap(back() + heading("Suggest a correction", note) + `
    <form class="form-card" id="correctionForm" data-id="${escape(id)}">
      <div class="form-field"><label for="proposedName">Corrected scientific name (optional)</label>
        <input id="proposedName" name="proposedName" maxlength="120" placeholder="e.g. Taraxacum officinale"></div>
      <div class="form-field"><label for="proposal">Suggested change</label><textarea id="proposal" name="proposal" required maxlength="500" rows="3"></textarea></div>
      <div class="form-field"><label for="reason">Reason or evidence</label><textarea id="reason" name="reason" required maxlength="1000" rows="4"></textarea></div>
      <button class="primary full-width">${store.mode === "demo" ? "Save suggestion" : "Submit suggestion"}</button></form>`, true);
}

function renderAuth() {
  if (store.mode === "demo") return wrap(heading("Local demo") + empty("You're using the demo account", "A Supabase project can enable email sign-in."), true);
  return wrap(back() + heading("Join the community", "Sign in to identify, save and share your plant observations.") + `
    <p class="notice">Only project team members can receive registration emails right now. <a href="?demo=1">Try the demo without signing in</a>.</p>
    <form id="authForm" class="form-card"><div class="form-field"><label for="authEmail">Email address</label><input type="email" id="authEmail" name="email" required autocomplete="email"></div><div class="form-field"><label for="authPassword">Password</label><input type="password" id="authPassword" name="password" required minlength="8" autocomplete="current-password"></div>
    <button class="primary full-width" name="intent" value="signin">Sign in</button><button class="secondary full-width" name="intent" value="signup" style="margin-top:9px">Create account</button></form>`, true);
}

function renderAccount() {
  return wrap(back() + heading("Account settings") + (user
    ? `<form class="form-card" id="renameForm"><div class="form-field"><label for="username">Display name</label><input name="username" id="username" required maxlength="40" minlength="2" value="${escape(user.username)}"></div><button class="primary full-width">Save profile</button></form>`
    : '<button class="primary" data-action="auth">Sign in</button>'), true);
}

function renderDisplay() {
  return wrap(back() + heading("Display & language") + '<section class="form-card"><h2>Language</h2><p>English</p></section>', true);
}

function renderPrivacy() {
  return wrap(back() + heading("Privacy") + `<section class="form-card"><h2>${icon("shield")} Observation locations</h2><p>GPS access requires your permission. Published positions are approximate 0.1° grid cell centres. You can choose to keep any observation's location hidden.</p><p class="notice">Keep locations hidden for sensitive plants and private places. Avoid images containing identifying details.</p></section><section class="form-card"><h2>Photo information</h2><p>Photos are resized and re-encoded before use. Identification sends the image to Pl@ntNet when connected. Your observations can be removed from their detail page.</p></section>`, true);
}

function renderAbout() {
  return wrap(back() + heading("About plant observations") + `<section class="form-card"><h2>Citizen science</h2><p>Record and explore plants with photographs, approximate locations and an evolving field guide. An observation count reflects reported records and can be influenced by where and when people observe.</p></section><section class="form-card"><h2>Credits</h2><p><a target="_blank" rel="noopener" href="https://leafletjs.com/">Leaflet</a> · <a target="_blank" rel="noopener" href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> · <a target="_blank" rel="noopener" href="https://www.naturalearthdata.com/">Natural Earth</a> · <a target="_blank" rel="noopener" href="https://my.plantnet.org/">Pl@ntNet</a> · <a target="_blank" rel="noopener" href="https://supabase.com/">Supabase</a></p><p class="notice">Local demo records use illustrative AI-generated sample photographs, dates and locations. The production identification provider is the Pl@ntNet recognition API.</p></section>`, true);
}

function syncDraft() {
  const form = $("publishForm");
  if (!form) return;
  const data = new FormData(form);
  draft.choice = data.get("candidate") || "unknown";
  draft.manualName = String(data.get("manualName") || "");
  draft.occurrence = data.get("occurrence") || "unknown";
  draft.observedDay = String(data.get("observedDay") || draft.observedDay);
}

function setPhoto(prepared, sampleIndex = null) {
  draft.image = prepared.blob;
  draft.mapPosition = 50;
  draft.imageUrl = prepared.dataUrl;
  draft.sampleIndex = sampleIndex;
  draft.candidates = []; draft.choice = "unknown";
  draft.source = null; draft.identificationId = null;
  draft.idempotencyKey = crypto.randomUUID();
}

function requireAccount() {
  if (user) return true;
  navigate("auth").catch(error => toast(error.message));
  return false;
}

async function action(name, element) {
  const id = element.dataset.id || null;
  switch (name) {
    case "map": pickMode = false; map.setPicking(false); return navigate("map");
    case "guide": guideTab = "all"; guideLimit = 30; return navigate("guide");
    case "camera": return navigate("camera");
    case "detail": return navigate("detail", id);
    case "species": return navigate("species", id);
    case "profile": return navigate("profile", id);
    case "map-species": $("speciesFilter").value = id; return navigate("map");
    case "menu": return openDrawer();
    case "close-menu": return closeDrawer();
    case "back": return goBack();
    case "feedback": if (requireAccount()) return navigate("feedback"); return;
    case "save-feedback":
      localStorage.setItem(feedbackKey(), JSON.stringify(feedbackData($("feedbackForm"))));
      return toast("Draft saved on this device.");
    case "settings-account": case "settings-display": case "settings-privacy": case "about": case "auth": return navigate(name);
    case "guide-tab": guideTab = id; guideLimit = 30; return renderPage();
    case "load-more": guideLimit += 30; return renderPage();
    case "zoom": return map.zoomTo(Number(element.dataset.lat), Number(element.dataset.lng));
    case "locate": {
      const pos = await withBusy("Finding your location…", getLocation);
      return map.locate(pos.lat, pos.lng);
    }
    case "choose-photo": syncDraft(); return $("photoInput").click();
    case "live-camera": {
      syncDraft();
      if (!navigator.mediaDevices?.getUserMedia) throw new Error("Camera access is unavailable. Choose an image file.");
      try {
        stopCamera();
        const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" } }, audio: false });
        if (route.name !== "camera") { stream.getTracks().forEach(track => track.stop()); return; }
        cameraStream = stream;
        $("cameraPreview").innerHTML = '<video id="liveVideo" autoplay playsinline muted></video><button type="button" class="primary preview-action" data-action="capture-photo">Take photo</button>';
        $("liveVideo").srcObject = cameraStream;
      } catch { toast("Camera permission or device unavailable. Choose a photo instead."); }
      return;
    }
    case "capture-photo": {
      const prepared = await captureVideo($("liveVideo"));
      stopCamera(); setPhoto(prepared); return renderPage();
    }
    case "sample-photo": {
      syncDraft(); stopCamera();
      const index = draft.sampleIndex === null ? 0 : (draft.sampleIndex + 1) % 4;
      const prepared = await samplePhoto(index);
      setPhoto(prepared, index); return renderPage();
    }
    case "identify": {
      syncDraft(); stopCamera();
      if (!draft.image) return;
      const activeImage = draft.image;
      const data = draft.sampleIndex !== null && store.mode === "demo"
        ? { candidates: [demoCandidates[draft.sampleIndex]], source: "sample", identificationId: null }
        : await withBusy("Identifying plant…", () => store.identify(draft.image));
      if (activeImage !== draft.image) return;
      draft.candidates = data.candidates || [];
      draft.source = data.source || "live";
      draft.identificationId = data.identificationId || null;
      // User selects a candidate; no candidate is approved automatically.
      draft.choice = "unknown";
      if (!draft.candidates.length) toast("No clear match. You can keep the plant unidentified.");
      return renderPage();
    }
    case "geolocation": {
      syncDraft(); stopCamera();
      const position = await withBusy("Finding your location…", getLocation);
      draft.location = approximateLocation(position.lat, position.lng); return renderPage();
    }
    case "choose-location": {
      syncDraft(); stopCamera(); pickMode = true;
      await navigate("map"); map.setPicking(true); return;
    }
    case "cancel-pick": pickMode = false; map.setPicking(false); return navigate("camera", null, false);
    case "hide-location": syncDraft(); draft.location = null; return renderPage();
    case "like": case "favorite":
      if (!requireAccount()) return;
      await store.toggleSocial(name === "like" ? "likes" : "favorites", id); return renderPage();
    case "correction": if (!requireAccount()) return; return navigate("correction", id);
    case "delete":
      if (!window.confirm("Remove this observation?")) return;
      await withBusy("Removing observation…", () => store.deleteObservation(id));
      await updateUser(); toast("Observation removed."); return navigate("guide");
    case "signout": await store.signOut(); await updateUser(); closeDrawer(); return navigate("map");
  }
}

document.addEventListener("click", event => {
  const button = event.target.closest("[data-action]");
  if (!button || button.disabled) return;
  Promise.resolve(action(button.dataset.action, button)).catch(error => {
    console.warn(error.message); toast(error.message || "The action failed.");
  });
});

document.addEventListener("input", event => {
  if (event.target.id !== "mapPosition") return;
  draft.mapPosition = event.target.valueAsNumber;
  document.querySelector(".frame-editor img").style.objectPosition = `${draft.mapPosition}% ${draft.mapPosition}%`;
});

document.addEventListener("change", async event => {
  const element = event.target;
  if (element.id === "speciesFilter" || element.id === "periodFilter") scheduleMapRefresh();
  if (element.id === "photoInput" && element.files[0]) {
    syncDraft(); stopCamera();
    try { setPhoto(await withBusy("Preparing photo…", () => preparePhoto(element.files[0]))); await renderPage(); }
    catch (error) { toast(error.message); }
  }
  if (element.name === "candidate") {
    syncDraft();
    $("manualName").hidden = draft.choice !== "manual";
    if (draft.choice === "manual") $("manualName").focus();
  }
});

document.addEventListener("submit", async event => {
  const form = event.target;
  event.preventDefault();
  const data = new FormData(form);
  try {
    if (form.id === "publishForm") {
      syncDraft();
      if (!draft.image) throw new Error("Choose a photo first.");
      const selected = draft.choice.startsWith("candidate-") ? draft.candidates[Number(draft.choice.split("-")[1])] : null;
      if (draft.choice === "manual") {
        const name = draft.manualName.trim();
        if (!name || name.length > 120 || !/^[\p{L}][\p{L}\s.\-×]+$/u.test(name) || !name.includes(" ")) throw new Error("Enter a scientific name with at least two words.");
        draft.candidate = { scientificName: name, commonName: name, score: null };
      } else draft.candidate = selected;
      if (!$("publishConsent").checked) throw new Error("Review the privacy confirmation.");
      const id = await withBusy("Saving observation…", () => store.publish(draft));
      const focus = draft.location;
      draft = newDraft();
      stopCamera();
      await refreshSpecies(); await updateUser();
      await navigate("map");
      if (focus) map.locate(focus.lat, focus.lng);
      toast(store.mode === "demo" ? "Observation saved to this browser. Open the field guide to view it." : "Observation published. Open the field guide to view it.");
      return;
    }
    if (form.id === "renameForm") {
      const name = String(data.get("username")).trim();
      if (name.length < 2 || name.length > 40) throw new Error("Display name must be 2–40 characters.");
      await store.rename(name); await updateUser(); toast("Profile saved."); return navigate("profile");
    }
    if (form.id === "feedbackForm") {
      const feedback = feedbackData(form);
      feedback.title = feedback.title.trim();
      feedback.body = feedback.body.trim();
      if (!feedback.title || !feedback.body) throw new Error("Enter a title and a message.");
      await withBusy("Sending feedback…", () => store.sendFeedback(feedback));
      localStorage.removeItem(feedbackKey());
      toast(store.mode === "demo" ? "Saved locally." : "Feedback sent.");
      return goBack();
    }
    if (form.id === "correctionForm") {
      const proposal = String(data.get("proposal")).trim(), reason = String(data.get("reason")).trim();
      if (!proposal || !reason) throw new Error("Include both a correction and a reason.");
      const name = String(data.get("proposedName")).trim().replace(/\s+/g, " ");
      if (name && (!name.includes(" ") || !/^[\p{L}][\p{L} .\-×]+$/u.test(name))) throw new Error("Enter a scientific name with at least two words.");
      await store.proposeCorrection(form.dataset.id, proposal, reason, name || null);
      toast(store.mode === "demo" ? "Suggestion saved in this browser." : "Correction request submitted.");
      return navigate("detail", form.dataset.id, false);
    }
    if (form.id === "authForm") {
      const email = String(data.get("email")), password = String(data.get("password"));
      const intent = event.submitter?.value || "signin";
      if (intent === "signup") {
        const loggedIn = await withBusy("Creating account…", () => store.signUp(email, password));
        if (!loggedIn) { toast("Check your email to confirm your account, then sign in."); return; }
      } else await withBusy("Signing in…", () => store.signIn(email, password));
      await updateUser(); return navigate("profile");
    }
  } catch (error) {
    toast(error.message);
    if (form.id === "publishForm" && $("publishError")) {
      $("publishError").textContent = error.message; $("publishError").hidden = false;
    }
  }
});

$("drawerBackdrop").addEventListener("click", closeDrawer);
document.addEventListener("keydown", event => { if (event.key === "Escape") closeDrawer(); });
window.addEventListener("pagehide", stopCamera);

async function init() {
  mountIcons();
  if (config.developer) {
    const { createDeveloperStore } = await import("./developer-store.js");
    store = await createDeveloperStore();
  }
  else if (config.localJudge || (isRemoteConfigured() && new URLSearchParams(location.search).get("demo") === "1")) {
    const { createJudgeStore } = await import("./judge-store.js");
    store = await createJudgeStore();
  } else store = isRemoteConfigured() ? createRemoteStore() : await createDemoStore();
  $("modeNotice").classList.toggle("live", store.mode === "live");
  $("modeNotice").innerHTML = icon("info") + (store.mode === "demo"
    ? store.judge ? "Judge demo · Sample map · Changes stay on this device" : "Local demo · Example observations and illustrative images · Changes stay on this device"
    : store.developer ? "Developer mode · Posts are public" : "Community observations · Public locations are approximate");
  await updateUser();
  await refreshSpecies();
  map = createMap({
    onRefresh: scheduleMapRefresh,
    onSelectGroup: groupPopup,
    onPickLocation(lat, lng) {
      if (!pickMode) return;
      try {
        draft.location = approximateLocation(lat, lng);
        pickMode = false; map.setPicking(false);
        navigate("camera", null, false).catch(error => toast(error.message));
      } catch (error) { toast(error.message); }
    },
  });
  map.show();
}

init().catch(error => {
  $("modeNotice").textContent = "Application could not start: " + error.message;
  toast(error.message);
  console.error(error);
});
