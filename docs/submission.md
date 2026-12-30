# Plant Observations · CrackleHacks 2026

**[Try the judging demo](https://plant-observations.pages.dev/?demo=1)** · [Source code](https://github.com/hase0508/plant-observations)

No sign-in, installation or API key is required. Open **Camera**, choose a plant photo and select **Identify plant**. Pick a candidate or leave the plant unidentified, then save it to your field guide. You can also try a sample photo with an example result.

## Inspiration

I wanted to make noticing plants part of an everyday walk. What grows near my home? Where else have people spotted the same species? Plant Observations turns those questions into a game of discovery, with a personal field guide and an interactive map.

## What it does

Take a photo or choose one from your device. Pl@ntNet suggests possible species, and you decide what to record. You can add the observation date, whether the plant grew wild or was cultivated, and an approximate location. You can also hide the location to protect your privacy or a sensitive habitat.

The map groups nearby observations of the same species. Zoom in to see individual sightings, or filter by species and observation period. Each observation earns 10 XP, with 20 more for the first time you record a species. Every 100 XP adds a level.

You can like a sighting, bookmark it or suggest a correction. When a matching article is available, the species page shows a short description and a link to Wikipedia.

## How we built it

I started on December 22, 2026, with hand-drawn sketches of the mobile map, camera and field guide. I built the interface with HTML, CSS, JavaScript and Leaflet, with development assistance from Codex. Supabase handles the database, authentication, photo storage and server-side functions. The community app reuses species records so that repeated sightings can share the same Wikipedia description.

Both versions are live on Cloudflare Pages. The judging demo starts with sample sightings. Your records, likes, bookmarks, corrections and feedback stay in your browser. Live identification sends your chosen photo to Pl@ntNet, and the demo looks up species information by scientific name on English Wikipedia.

The [community app](https://plant-observations.pages.dev/) lets signed-in users publish observations and send corrections for review. New registrations are currently limited to project team members because only they can receive confirmation emails. Judges can try the demo without an account.

## Challenges

I wanted beginners to feel comfortable recording a plant even when they could not identify it. The app shows candidate scores and keeps the identification marked as unverified. It also rounds locations to the center of a 0.1° grid cell. The map shows reported sightings, so it cannot establish how abundant a species is.

## Accomplishments

I tested the connected development version on a smartphone and successfully uploaded a photo. In the public demo, a real photo returned five Pl@ntNet candidates without sign-in. I also verified that a saved Ginkgo biloba record showed a Wikipedia description and link after a page reload. Automated tests covered map grouping, access control and database behavior.

## What we learned

I learned how to reuse species data across observations, group sightings by map scale and keep API credentials on the server. Testing real photos also showed me why the option to leave a plant unidentified matters.

## What's next

I want to help reviewers assess uncertain identifications and show how much observation effort went into each period so that a rise in reports is easier to interpret.

## Tools and credits

HTML, CSS, JavaScript, Leaflet, OpenStreetMap, Natural Earth, PostgreSQL, Supabase, Cloudflare Pages, Pl@ntNet, Wikimedia, Node.js, OpenAI Codex and OpenAI image generation. See the [credits](https://github.com/hase0508/plant-observations/blob/main/docs/credits.md) and [AI usage notes](https://github.com/hase0508/plant-observations/blob/main/docs/ai-usage.md).

## 2–3 minute demo video outline

| Time | Visual | Narration |
| --- | --- | --- |
| 0:00–0:20 | Developer introduction and a plant | "What could we learn if we recorded the plants we see every day?" |
| 0:20–0:40 | Sample map, expand a group, select a species filter | "The demo starts with sample sightings. Zoom in to explore nearby records of the same species." |
| 0:40–1:20 | Camera, real plant photo, live candidates, location review | "Pl@ntNet suggests possible species. I can choose a candidate, leave the plant unidentified, or hide the location." |
| 1:20–1:45 | Save observation, map and field guide update | "In the judging demo, the observation stays in this browser. I can find it again in my field guide." |
| 1:45–2:05 | Species detail, favorites, profile, period filter | "When an article is available, I can read about the plant on Wikipedia. Each observation earns points for my profile." |
| 2:05–2:25 | Technical architecture and privacy | "The server keeps the Pl@ntNet key private. Community posts require sign-in and use approximate or hidden locations." |
| 2:25–2:40 | Closing map overview | "Together, these observations can make plant discovery and participation in environmental science more accessible." |

For the video, use a real plant photo to demonstrate live identification. The built-in sample photos display illustrative results.
