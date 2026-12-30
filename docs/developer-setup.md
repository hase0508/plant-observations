# Developer setup and deployment

For a local copy connected to your own Supabase project, set `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` in the process environment, or create the ignored file `scripts/config.local.json`:

```json
{
  "supabaseUrl": "https://YOUR_PROJECT_REF.supabase.co",
  "supabasePublishableKey": "YOUR_PUBLISHABLE_KEY"
}
```

Only the Supabase publishable key belongs in the browser. Keep the Pl@ntNet key, Supabase service credentials, passwords and rate-limit secret on the server.

The production demo calls the English Wikipedia API directly from the browser using the scientific name. The Pages build permits this origin in its Content Security Policy. For public email registration, [configure custom SMTP](https://supabase.com/docs/guides/auth/auth-smtp) and test delivery to an address outside the project team.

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

[Back to the README](../README.md) · [Japanese setup guide](setup.md)
