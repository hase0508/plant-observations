# Plant Observations · CrackleHacks 2026

Photograph a plant, explore possible species, and record where you found it. Plant Observations combines a personal field guide with a community map. The map shows reported sightings, not population density or ecological change.

**[Try the judging demo — no sign-in required](https://plant-observations.pages.dev/?demo=1)** · [Community app](https://plant-observations.pages.dev/) · [Credits](docs/credits.md) · [Japanese setup guide](docs/setup.md)

## Try the demo

1. Open the judging link and select a map marker to explore an example observation.
2. Open **Camera**. Choose a photo, take one, or select **Use a sample plant photo**.
3. Select **Identify plant**. A real photo is sent to Pl@ntNet for candidate suggestions. Sample photos show a labeled example result without an API call.
4. Select a candidate, enter a scientific name, or leave the plant unidentified. Adjust the map preview and optionally choose a location.
5. Select **Save observation**. Open **Field guide** to review or remove it.

The demo stores observations, photos, likes, favorites, corrections and feedback in this browser. It does not create a Supabase account or publish records to the community. Real identification requires a connection. The demo accepts up to five identifications per network and 50 across all visitors per UTC day. Visitors on a shared network may share the same allowance.

## Community features and privacy

The community app supports email sign-in, shared observations, species pages, likes, favorites, profiles, correction requests and feedback. Public posts require an account and explicit confirmation. Supabase's default email service is limited to project team members. Configure custom SMTP for general registration.

The browser re-encodes photos before upload, and the server strips JPEG metadata. The map uses the center of a 0.1° grid cell. Leave the location hidden for private places and sensitive species. Published photos and display names are public. Identification candidates are suggestions, not verified species records.

## Run locally

Use Node.js 22 or newer. The local demo needs no packages or credentials.

```sh
node scripts/serve.mjs
```

Open [localhost:4173](http://localhost:4173/). Without project settings the server starts in demo mode. For a single offline HTML file, run `node scripts/build-offline.mjs demo.html` and open `demo.html`. The offline version uses example identification results.

For the connected app, set `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` in the process environment, or create the ignored file `scripts/config.local.json`:

```json
{
  "supabaseUrl": "https://YOUR_PROJECT_REF.supabase.co",
  "supabasePublishableKey": "YOUR_PUBLISHABLE_KEY"
}
```

Only the Supabase publishable key belongs in the browser. Keep the Pl@ntNet key, Supabase service credentials, passwords and rate-limit secret on the server.

## Deployment

Cloudflare Pages builds the `main` branch with `node scripts/build-pages.mjs`, using the two public environment variables above. The output directory is `dist`. The public build excludes the local administrator and developer tools.

For a new Supabase project, install the Supabase CLI, sign in, link the project and apply all migrations:

```sh
supabase login
supabase link --project-ref YOUR_PROJECT_REF
supabase db push
supabase functions deploy identify
supabase functions deploy publish
supabase functions deploy delete-observation
supabase functions deploy judge-identify --no-verify-jwt
```

Set the Edge Function secrets `PLANTNET_API_KEY`, `APP_ORIGIN` (the exact HTTPS site origin, without a trailing slash) and `JUDGE_RATE_SECRET` (at least 32 random bytes). Set the Auth Site URL and redirect allowlist to the deployed site. Disable anonymous sign-ins. Only `judge-identify` accepts requests without a user session. It validates images, restricts browser origins and applies server-side quotas before calling Pl@ntNet.

Supabase Cron runs `plant-guest-cleanup` daily at 03:15 UTC. It removes legacy anonymous accounts older than 30 days that have no public profile. It also removes expired daily network quota records. Registered accounts and browser-local demo data are outside this cleanup.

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

[Architecture (Japanese)](docs/architecture.md) · [Deployment (Japanese)](docs/deployment.md) · [API and database](docs/database-api.md) · [Testing](docs/testing.md) · [AI usage](docs/ai-usage.md) · [Submission draft](docs/submission.md)
