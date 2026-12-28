# Draft Devpost submission

**Working title:** Plant observations (final title to be chosen by the developer).

## Inspiration

We wanted to make everyday plant discoveries easy to record and explore. A single photograph can become part of a personal field guide and a map of observations, helping people connect with the plants around them.

## What it does

The application lets people explore observations on an interactive map, photograph plants, review species identification candidates, and record the observation with an approximate location and growing condition. Each user can build a field guide, save other observations, and suggest corrections. Species-specific groups change with map zoom, and filters allow exploration by plant species and observation period.

## How we built it

The interface was designed from original hand-drawn mobile screen sketches and implemented with HTML, CSS, JavaScript, and Leaflet. The architecture separates individual observations from shared plant species records. The backend uses Supabase PostgreSQL, Auth, Storage, and Edge Functions. Pl@ntNet supplies plant identification candidates. The first registration of a species claims its shared record and attempts to obtain source-attributed information; subsequent registrations reuse the record.

The offline demo uses clearly labeled sample observations and a local browser database. The connected development app also processes real photographs through the recognition service and stores observations in a shared PostgreSQL database. We verified both server-side integration and the browser-based workflow.

## Challenges

Useful plant observation data must acknowledge identification uncertainty and protect sensitive locations. We use candidate scores, an unverified status, user choices regarding growing conditions, and approximate or hidden locations. Species-specific clustering helps make a dense map understandable.

## Accomplishments

The app implements an observation map, photo selection and confirmation flow, a field guide, individual and species details, favorites, likes and profiles. Automated tests validated core logic and database behavior. Live tests demonstrated recognition, authenticated posting, species reuse, authorization checks, and removal of test observations. A Ginkgo photograph was identified as a candidate with a 95% model score, then the app retrieved source-linked species information.

## What we learned

We learned to design a relational model that avoids repeating species information, develop a simple spatial clustering method, protect external API credentials and keep identification candidates separate from verified observations.

## What's next

Publish an externally accessible HTTPS demo and validate the full flow on physical smartphones. Later, explore expert review, regional invasive-species sources, more informative period comparison, and methods to account for differences in observation effort. The system may support environmental research by collecting observations for further review.

## Tools and credits

HTML, CSS, JavaScript, Leaflet, OpenStreetMap, Natural Earth, PostgreSQL, Supabase, Pl@ntNet, Wikimedia, Node.js, OpenAI Codex and OpenAI image generation. See `docs/credits.md` and `docs/ai-usage.md`.

## 2–3 minute demo video outline

| Time | Visual | Narration |
| --- | --- | --- |
| 0:00–0:20 | Developer introduction and a plant | "What could we learn if we recorded the plants we see every day?" |
| 0:20–0:40 | Map, expand a group, select a species filter | "Our app turns observations into an explorable map. The groups contain records of the same species." |
| 0:40–1:20 | Camera, real plant photo, live candidates if verified, location review | "Identify possible species, check the result, and share an approximate observation location." |
| 1:20–1:45 | Publish, map and field guide update | "Every observation links to a shared species record. We retrieve species information on its first registration and reuse it." |
| 1:45–2:05 | Species detail, favorites, profile, period filter | "Build your field guide, explore records and return to earlier observations." |
| 2:05–2:25 | Technical architecture and privacy | "An authenticated backend protects API credentials and stores observations without exact GPS coordinates." |
| 2:25–2:40 | Closing map overview | "Together, these observations can make plant discovery and participation in environmental science more accessible." |

Record only features that have actually been verified. If the online path is unavailable, visibly label demonstration data and explain the current integration status.
