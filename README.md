# Plant Observations · CrackleHacks 2026

**[Open the judging demo](https://plant-observations.pages.dev/?demo=1)**

No sign-in, installation, or API key required. Open the link in a browser on your phone or computer.

## Try it in three steps

1. Open **Camera** at the bottom of the screen. Select **Choose file** to pick a plant photo, or tap **Camera** to take one.
2. Select **Identify plant**. Pl@ntNet analyzes your photo and suggests possible species. Choose a candidate, enter a scientific name, or leave the plant unidentified.
3. Adjust the **Map preview** and optionally select **Choose on map** to add an approximate location. Check **Save to local collection**, then select **Save observation**. Open **Field guide** to view or remove your record.

**No photo handy?** Select **Use a sample plant photo** in step 1. The sample shows an example result. To try live identification, use your own photo.

Open a saved observation to see a short description and **Read on Wikipedia** when an article is available. The demo looks up the scientific name in English Wikipedia and caches the result in your browser. The map starts with sample observations. Select a marker to explore a sighting, zoom in to separate nearby records of the same species, or filter by species and observation period.

## What happens to your data?

The demo saves observations, photos, likes, favorites, corrections and feedback in your browser. It creates no account and publishes nothing to the community. Live identification sends your chosen photo to Pl@ntNet and requires an internet connection. During judging, the daily limit is 20 identifications per network and 50 across all demo visitors, resetting at midnight UTC. People on the same Wi-Fi may share the 20 requests.

## About the project

Plant Observations combines a personal field guide with a community map. The map shows reported sightings, not population density or ecological change. Each observation earns 10 XP, with 20 extra XP for each species you record for the first time. Every 100 XP adds one level.

## Community features and privacy

The [community app](https://plant-observations.pages.dev/) supports email sign-in, shared observations, species pages, likes, favorites, profiles, correction requests and feedback. Public posts require an account and explicit confirmation. **Only project team members can currently complete new registrations** because Supabase sends confirmation emails only to the project team. Judges can use the demo without registering.

The browser re-encodes photos before upload, and the server strips JPEG metadata. The map uses the center of a 0.1° grid cell. Leave the location hidden for private places and sensitive species. Published photos and display names are public. Identification candidates are suggestions, not verified species records.

## For developers

Use Node.js 22 or newer. The local demo needs no packages or credentials.

```sh
node scripts/serve.mjs
```

Open [localhost:4173](http://localhost:4173/). Without project settings the server starts in demo mode. For a single offline HTML file, run `node scripts/build-offline.mjs demo.html` and open `demo.html`. The offline version uses example identification results.

For Supabase configuration, API credentials and deployment, see the [developer setup guide](docs/developer-setup.md).

## Tests

```sh
node --test tests/core.test.js
npm install
npm run test:db
```

The database tests use PGlite with mock Auth and Storage schemas. They check access rules, map grouping, moderation, quotas and the cleanup query. Run the live smoke test only against a dedicated test project.

## Project layout

| Path | Purpose |
| --- | --- |
| `frontend/` | English interface, Leaflet map, photo processing and browser storage |
| `frontend/js/judge-store.js` | Local judging data and account-free photo identification |
| `supabase/migrations/` | PostgreSQL schema, row-level security, moderation and scheduled cleanup |
| `supabase/functions/` | Identification, publishing and deletion |
| `scripts/` | Local server, offline export, Pages build and PC-only tools |
| `tests/` | Unit, database and integration checks |

The local administrator panel requires a trusted PC, Supabase CLI access and the project settings above. It listens on loopback only. The Windows launchers and local credential files belong to the development environment and are not included in this repository.

[Credits](docs/credits.md) · [Japanese setup guide](docs/setup.md) · [Architecture (Japanese)](docs/architecture.md) · [Deployment (Japanese)](docs/deployment.md) · [API and database](docs/database-api.md) · [Testing](docs/testing.md) · [AI usage](docs/ai-usage.md) · [Submission draft](docs/submission.md)
