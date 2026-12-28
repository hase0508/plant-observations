// Only used by local demo mode. Locations, dates, users and photos are illustrative.
const species = [
  { id: "sample-cherry", scientificName: "Prunus serrulata", commonName: "Japanese cherry", description: "A deciduous cherry admired for its spring blossoms.", sampleIndex: 0 },
  { id: "sample-maple", scientificName: "Acer palmatum", commonName: "Japanese maple", description: "A maple with distinctive palm-shaped leaves and vivid seasonal colour.", sampleIndex: 1 },
  { id: "sample-dandelion", scientificName: "Taraxacum officinale", commonName: "Common dandelion", description: "A familiar flowering plant with yellow flower heads and wind-dispersed seeds.", sampleIndex: 2 },
  { id: "sample-fern", scientificName: "Dryopteris erythrosora", commonName: "Autumn fern", description: "A woodland fern with arching fronds and copper-coloured young growth.", sampleIndex: 3 },
];

export const demoCandidates = species.map(({ id, scientificName, commonName, sampleIndex }) =>
  ({ id, scientificName, commonName, sampleIndex, score: null }));

export function sampleImageUrl(index) {
  return window.__PLANT_OFFLINE__?.photos[index] || ["cherry", "maple", "dandelion", "fern"].map(name => "assets/plants/" + name + ".jpg")[index];
}

function dayAgo(days) {
  return new Date(Date.now() - days * 86400000).toISOString().slice(0, 10);
}

export function createSampleState() {
  const profiles = [
    { id: "local-explorer", username: "Field explorer" },
    { id: "sample-aki", username: "Aki" },
    { id: "sample-lina", username: "Lina" },
  ];
  const locations = [
    [0, 35.65, 139.75, "Tokyo, Japan", "sample-aki", 1, 8],
    [0, 35.75, 139.65, "Tokyo, Japan", "sample-lina", 4, 3],
    [0, 35.55, 139.75, "Kanagawa, Japan", "sample-aki", 10, 5],
    [1, 36.35, 139.05, "Gunma, Japan", "local-explorer", 2, 6],
    [1, 35.05, 135.75, "Kyoto, Japan", "sample-aki", 8, 4],
    [1, 35.15, 135.75, "Kyoto, Japan", "sample-lina", 38, 2],
    [2, 36.35, 139.15, "Gunma, Japan", "local-explorer", 3, 4],
    [2, 35.75, 139.55, "Tokyo, Japan", "sample-lina", 9, 1],
    [3, 34.65, 135.45, "Osaka, Japan", "sample-aki", 5, 2],
    [3, 35.95, 138.65, "Nagano, Japan", "sample-lina", 35, 7],
    [2, 51.55, -.15, "London, UK", "sample-lina", 7, 3],
    [1, 47.65, -122.35, "Seattle, USA", "sample-aki", 43, 4],
    [2, 48.85, 2.35, "Paris, France", "sample-lina", 20, 2],
  ];
  const observations = locations.map(([index, lat, lng, region, userId, days, likes], i) => ({
    id: "sample-observation-" + i,
    userId, speciesId: species[index].id,
    sampleIndex: index, imageUrl: null, lat, lng, region,
    observedDay: dayAgo(days), createdAt: dayAgo(days) + "T12:00:00Z",
    occurrence: i % 3 === 0 ? "cultivated" : "wild",
    identification: "unverified", confidence: null, sample: true,
    baseLikes: likes, idempotencyKey: null,
  }));
  return {
    profiles, species: species.map(item => ({ ...item, sourceUrl: "https://en.wikipedia.org/wiki/" + item.scientificName.replaceAll(" ", "_"), sourceLicense: null })),
    observations, likes: [], favorites: [], corrections: [],
  };
}
