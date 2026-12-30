# Draft Devpost submission

**Plant Observations** · [Live judging demo](https://plant-observations.pages.dev/?demo=1) · [Source code](https://github.com/hase0508/plant-observations)

## Inspiration

We wanted to make everyday plant discoveries easy to record and explore. A single photograph can become part of a personal field guide and a map of observations, helping people connect with the plants around them.

## What it does

The application lets people explore observations on an interactive map, photograph plants, review species identification candidates, and record the observation with an approximate location and growing condition. Each user can build a field guide, save other observations, and suggest corrections. Species-specific groups change with map zoom, and filters allow exploration by plant species and observation period.

## How we built it

We started on December 22, 2026, with hand-drawn sketches of the mobile map, camera and field guide. We built the interface with HTML, CSS, JavaScript and Leaflet, using Codex for development assistance. The backend uses Supabase PostgreSQL, Auth, Storage and Edge Functions. Pl@ntNet suggests possible species. When a species is recorded for the first time, the app looks for a sourced description. Later observations reuse the same species record.

The [HTTPS judging demo](https://plant-observations.pages.dev/?demo=1) is live on Cloudflare Pages. Open it without signing in, choose a plant photo and select **Identify plant** to try Pl@ntNet. Demo observations stay in your browser. The [community app](https://plant-observations.pages.dev/) lets signed-in users publish shared observations.

## Challenges

Useful plant observation data must acknowledge identification uncertainty and protect sensitive locations. We use candidate scores, an unverified status, user choices regarding growing conditions, and approximate or hidden locations. Species-specific clustering helps make a dense map understandable.

## Accomplishments

We tested the app on a physical smartphone and successfully uploaded a photo to the connected development version. In the public judging demo, we selected a real photo in a browser and received five Pl@ntNet candidates without signing in. In a separate community test, Pl@ntNet suggested Ginkgo biloba with a 95% model score, and the app retrieved a description with a source link. Automated tests covered map grouping, access control and database behavior.

## What we learned

We learned to design a relational model that avoids repeating species information, develop a simple spatial clustering method, protect external API credentials and keep identification candidates separate from verified observations.

## What's next

We want to help reviewers assess uncertain identifications and compare observation periods. A useful next step is to show how much observation effort went into each period so that a rise in reports is easier to interpret.

## Tools and credits

HTML, CSS, JavaScript, Leaflet, OpenStreetMap, Natural Earth, PostgreSQL, Supabase, Cloudflare Pages, Pl@ntNet, Wikimedia, Node.js, OpenAI Codex and OpenAI image generation. See the [credits](credits.md) and [AI usage notes](ai-usage.md).

## 2–3 minute demo video outline

| Time | Visual | Narration |
| --- | --- | --- |
| 0:00–0:20 | Developer introduction and a plant | "What could we learn if we recorded the plants we see every day?" |
| 0:20–0:40 | Map, expand a group, select a species filter | "Our app turns observations into an explorable map. The groups contain records of the same species." |
| 0:40–1:20 | Camera, real plant photo, live candidates, location review | "Pl@ntNet suggests possible species. I can choose a candidate, leave the plant unidentified, or hide the location." |
| 1:20–1:45 | Save observation, map and field guide update | "In the judging demo, the observation stays in this browser. I can find it again in my field guide." |
| 1:45–2:05 | Species detail, favorites, profile, period filter | "Build your field guide, explore records and return to earlier observations." |
| 2:05–2:25 | Technical architecture and privacy | "The server keeps the Pl@ntNet key private. Community posts require sign-in and use approximate or hidden locations." |
| 2:25–2:40 | Closing map overview | "Together, these observations can make plant discovery and participation in environmental science more accessible." |

Record only features that have actually been verified. If the online path is unavailable, visibly label demonstration data and explain the current integration status.
