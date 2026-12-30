import { icon } from "./icons.js";
import { sampleImageUrl } from "./sample-data.js";

export function escape(value = "") {
  return String(value ?? "").replace(/[&<>"']/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char]));
}

function safeImage(url) {
  if (typeof url !== "string") return "";
  if (url.startsWith("data:image/jpeg;base64,")) return url;
  try {
    const parsed = new URL(url);
    return ["https:", "http:"].includes(parsed.protocol) ? parsed.href : "";
  } catch { return ""; }
}
function safeLink(url) {
  try { const parsed = new URL(url); return parsed.protocol === "https:" ? parsed.href : ""; } catch { return ""; }
}

export function photo(item, extraClass = "", action = "") {
  const imageUrl = safeImage(item.imageUrl);
  const sampleIndex = Number.isInteger(item.sampleIndex) && item.sampleIndex >= 0 && item.sampleIndex <= 3 ? item.sampleIndex : null;
  const url = imageUrl || (sampleIndex !== null ? sampleImageUrl(sampleIndex) : "");
  const attrs = action ? ` data-action="detail" data-id="${escape(action)}" aria-label="View plant observation"` : "";
  const tag = action ? "button" : "div";
  const className = "photo " + extraClass + (url ? "" : " photo-missing");
  // With cover, only the axis that overflows moves.
  const position = Number.isInteger(item.mapPosition) ? item.mapPosition : 50;
  const frame = extraClass === "map-frame" ? ` style="object-position:${position}% ${position}%"` : "";
  return `<${tag} class="${className}"${attrs}>${url ? `<img src="${escape(url)}" alt="${escape(item.commonName || "Plant photograph")}" loading="lazy"${frame}>` : icon("leaf")}</${tag}>`;
}

export function badges(item) {
  const occurrence = { wild: "Nature", cultivated: "Artificial", unknown: "Origin unknown" }[item.occurrence] || "Origin unknown";
  return `<div class="badges"><span class="badge">${occurrence}</span><span class="badge muted">${item.identification === "verified" ? "Verified" : "Unverified"}</span>${item.sample ? '<span class="badge sample">Demo record</span>' : ""}</div>`;
}

export function sourceLink(item) {
  const src = safeLink(item.sourceUrl);
  const label = src && new URL(src).hostname === "en.wikipedia.org" ? "Read on Wikipedia" : "Source / species information";
  return src ? `<a class="text-button" href="${escape(src)}" target="_blank" rel="noopener noreferrer">${label} ${icon("arrow-right")}</a>` : "";
}

export function recentCard(item) {
  return `<button class="recent-card" data-action="detail" data-id="${escape(item.id)}">
    ${photo(item)}
    <span><strong>${escape(item.commonName)}</strong><em>${escape(item.scientificName)}</em><small>${escape(item.region)} · ${escape(item.observedDay)}</small></span>${icon("chevron")}
  </button>`;
}

export function guideCard(item) {
  return `<article class="guide-card">
    ${photo(item, "", item.id)}
    <div class="guide-card-body">
      <button class="plant-title" data-action="${item.speciesId ? "species" : "detail"}" data-id="${escape(item.speciesId || item.id)}">${escape(item.commonName)}</button>
      <p class="scientific">${escape(item.scientificName)}</p>${badges(item)}
      <p class="card-description">${escape(item.description || "An observation entry in the field guide.")}</p>
      <button class="text-button" data-action="detail" data-id="${escape(item.id)}">View observation ${icon("arrow-right")}</button>
    </div></article>`;
}

export function empty(title, body = "") {
  return `<div class="empty-state">${icon("leaf")}<strong>${escape(title)}</strong>${escape(body)}</div>`;
}

export function heading(title, subtitle = "", action = "") {
  return `<div class="page-heading"><div><h1>${escape(title)}</h1>${subtitle ? `<p>${escape(subtitle)}</p>` : ""}</div>${action}</div>`;
}

export function wrap(body, narrow = false) {
  return `<div class="content-inner${narrow ? " narrow" : ""}">${body}</div>`;
}

export function back(label = "Back", action = "back") {
  return `<button class="back-link" data-action="${action}">${icon("arrow-left")} ${escape(label)}</button>`;
}

export function profileView(profile, observations, own) {
  return wrap(heading(own ? "My profile" : "Observer profile") + `
    <article class="profile-card">
      <div class="profile-top"><span class="avatar">${icon("user")}</span><div><h2>${escape(profile.username)}</h2><p>Level ${profile.level} · ${profile.xp} XP</p></div>${own ? '<button class="text-button" data-action="settings-account" style="margin-left:auto">Edit profile</button>' : ""}</div>
      <div class="level-progress"><div><span>Level ${profile.level}</span><span>${100 - profile.xp % 100} XP to next level</span></div><div class="xp-track"><span style="width:${profile.xp % 100}%"></span></div></div>
      <div class="profile-stats"><div><strong>${profile.observations}</strong><small>Observations</small></div><div><strong>${profile.species}</strong><small>Species discovered</small></div><div><strong>${profile.likes}</strong><small>Likes received</small></div></div>
    </article><h2 style="font-size:18px;margin:21px 0 13px">${own ? "My observations" : "Observations"}</h2>
    <div class="guide-grid">${observations.map(guideCard).join("") || empty("No observations yet", "Record a plant to contribute to the field guide.")}</div>`);
}
