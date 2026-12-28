// Original, small line icons. All use currentColor for consistent UI styling.
const paths = {
  leaf: '<path d="M20 4c-8 0-14 4-14 10a5 5 0 0 0 5 5c6 0 10-6 9-15Z"/><path d="M4 21 15 10M10 15l-1-4"/>',
  user: '<circle cx="12" cy="8" r="3.5"/><path d="M4.5 21v-2a7.5 7.5 0 0 1 15 0v2"/>',
  book: '<path d="M4 5a2 2 0 0 1 2-2h13v17H6a2 2 0 0 1 0-4h13M8 3v13M12 7h4m-4 4h4"/>',
  camera: '<path d="M3 8a2 2 0 0 1 2-2h3l2-3h4l2 3h3a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z"/><circle cx="12" cy="12.5" r="4"/>',
  settings: '<circle cx="12" cy="12" r="3.2"/><path d="m10 2-.6 3-2 .9-2.6-1.7-2.5 2.5 1.8 2.6-.9 2L1 12v2l3.2.6.9 2-1.8 2.6 2.5 2.5 2.6-1.7 2 .9.6 3h3l.6-3 2-.9 2.6 1.7 2.5-2.5-1.8-2.6.9-2 3.2-.6v-2l-3.2-.7-.9-2 1.8-2.6-2.5-2.5-2.6 1.7-2-.9-.6-3Z" transform="translate(1 1) scale(.91)"/>',
  map: '<path d="m3 5 6-2 6 2 6-2v16l-6 2-6-2-6 2V5Zm6-2v16m6-14v16"/>',
  'map-pin': '<path d="M19 10c0 5-7 10-7 10S5 15 5 10a7 7 0 1 1 14 0Z"/><circle cx="12" cy="10" r="2.5"/>',
  locate: '<circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2"/><path d="M12 2v3m0 14v3M2 12h3m14 0h3"/>',
  chevron: '<path d="m9 5 7 7-7 7"/>',
  'arrow-right': '<path d="M4 12h15m-6-6 6 6-6 6"/>',
  'arrow-left': '<path d="M20 12H5m6-6-6 6 6 6"/>',
  heart: '<path d="M20.7 8.5c0 4.4-8.7 9.7-8.7 9.7S3.3 12.9 3.3 8.5a4.5 4.5 0 0 1 8.7-1.7 4.5 4.5 0 0 1 8.7 1.7Z"/>',
  bookmark: '<path d="M6 4h12v17l-6-4-6 4V4Z"/>',
  image: '<rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="m3 17 5-5 4 4 3-4 6 6"/>',
  check: '<path d="m4 12 5 5L20 6"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4m10-4v4M3 10h18"/>',
  edit: '<path d="m4 16-1 5 5-1L20 8l-4-4L4 16Zm10-10 4 4"/>',
  x: '<path d="m6 6 12 12M18 6 6 18"/>',
  globe: '<circle cx="12" cy="12" r="9"/><ellipse cx="12" cy="12" rx="4" ry="9"/><path d="M3 12h18"/>',
  shield: '<path d="m12 3 8 3v5c0 6-8 10-8 10s-8-4-8-10V6l8-3Z"/><path d="m8 12 3 3 5-6"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5m0-8h.01"/>',
  upload: '<path d="M12 16V3m-5 5 5-5 5 5M3 16v4a1 1 0 0 0 1 1h16a1 1 0 0 0 1-1v-4"/>',
  logout: '<path d="M10 4H4v16h6m3-12 5 4-5 4m5-4H9"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  trash: '<path d="M4 6h16M9 6V3h6v3m3 0-1 15H7L6 6m4 4v7m4-7v7"/>',
};
export function icon(name) {
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[name] || paths.leaf}</svg>`;
}
export function mountIcons(root = document) {
  for (const element of root.querySelectorAll("[data-icon]")) {
    element.innerHTML = icon(element.dataset.icon);
  }
}
