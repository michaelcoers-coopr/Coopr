# Live charity events

Draft for independent QA. Use synthetic events and local storage. Hosting, migrations, native builds and distribution require separate approval.

## Choice

The board is an Expo Router API route, and the screens poll every 5 seconds.

There is no socket. Expo's API routes are request/response, which is the same shape as the caddie routes already in `apps/mobile/app/v1`. A poll is enough for a charity leaderboard and needs no extra process.

The store is chosen by `DATABASE_URL`. When that variable is set, scores go to Postgres through Neon's HTTPS driver (`@neondatabase/serverless`). EAS Hosting throws the process away, so a TCP pool from `pg` would pin connections the platform recycles. One score is one conditional `UPDATE ... WHERE revision = <the revision the writer read>`. Postgres applies that statement on its own, so two groups posting at once both keep their holes. The same idempotency key is stored in that row. A retry, including an outbox replay, returns the score already saved and does not add a second one.

When `DATABASE_URL` is unset, the API uses one JSON file. That is the local and CI path. The file is `apps/mobile/.data/charity-events.json`, or the path in `COOPR_EVENT_STORE`. It is gitignored. A restart of `expo start` on a machine with a disk keeps the scores. A single save is a rename, so a crash does not leave a half-written file. Two server processes writing that file can still drop a score. EAS Hosting can wipe the disk. A real event uses `DATABASE_URL`.

The driver speaks Neon's SQL-over-HTTP endpoint. `DATABASE_URL` has to be a Neon connection string. A direct URL for another Postgres host will not connect.

Event traffic does not use the install token, Upstash, or the caddie budget. A public board is a GET. `POST /v1/events` needs `Authorization: Bearer` plus `COOPR_EVENT_CREATE_TOKEN`. The phone that created the event sends `x-coopr-organizer`. A scorer sends `x-coopr-guest`. The server compares fixed-length digests. The API does not list join codes. Event routes are rate limited in memory on that server instance.

## What a phone can do

- The organizer sets the name, the charity, the date, scramble or stroke play, shotgun or tee times, and the groups. The creation screen defaults to Auburn and also offers High Cedars. The seeded Panthers Classic uses Auburn Golf Course. The reply is a join code, a QR mark, and a share link.
- Logos are PNG, JPG, or SVG, 512 KB, fitted with contain. Slots are Presented by, Team + Hole, a hole sign, a kid-photo sign on that same hole, the Panther Cup, the mulligan mark, a prize partner, and the share card. Friend of the Panthers is a list of names, with no logo. An SVG with a script, an event handler, or a `javascript:` URL is refused. There is no full-screen sponsor page.
- Mulligans are a count of coins or tickets already paid off the app. The limit is per event, either per player or per team. Mike confirmed the Panthers Classic is 4 per team. The same tap cannot count twice.
- The start can be a modified shotgun. Each team has a starting hole, and two teams may share one. Treat every automatic start as provisional until the organizer signs off.
- Closest to the pin and longest drive are hole numbers on the event. They show on the web board, the TV, and the share card when they are set. The sample leaves them empty. There is no hole-in-one.
- There are no handicaps and no flights. A tie matches the cards from the back nine unless the organizer chooses a shared rank instead.
- Sponsor prices on the menu are a reference only: Title $2,500, Team + Hole $700, Winning Team Prize $500, Mulligan $500, Hole $250, Friend $100, Kid photo hole sign $50. The app does not take that money. Seeded names are placeholders.
- Registration stays on the outside form. The organizer pastes a CSV of team name and up to four golfers. Import replaces the teams only before any score is posted.
- The organizer names each team or imports a roster. A waitlist team is listed and is not ranked.
- The web board and the TV use the event accent. Panthers teal is `#1EC8C8` on navy. The phone app stays navy, white, red, and lime.
- After the round, a golfer can answer three questions or skip. Skip stores nothing. An email is stored only if they check the consent box.
- The web board and the share card link to Get COOPR. The App Store button appears only when `EXPO_PUBLIC_APP_STORE_URL` is set and does not contain `REPLACE`.
- A golfer joins with a code, a QR, or a link. The name is enough. There is no account. The first claim of the scorer can post. Everyone else can watch. A score is stored on the phone first, then sent. The same idempotency key cannot write twice. A newer tap replaces an older one for that hole. A dropped network keeps the tap in the outbox. A locked hole stays on the phone as held.
- Scramble is one card per group. Stroke play is one card per player. The scorer can post anyone in that group. A viewer cannot post. The organizer can correct a hole.
- Lower to-par is better. A card with no scores sorts last and has no rank. The chosen tiebreak determines how to resolve ties.
- The in-app board, `/event/CODE`, and `/event/CODE/tv` read the same payload. TV mode rotates pages. From Home, open Live tournaments and choose Create, Join or Resume. The event card is independent of the personal round.

## LEGAL REVIEW

`charityUrl` is an outbound link. COOPR does not collect donations, run a checkout, or hold money. Do not turn that field on for a real event until counsel signs off. The sample event leaves it empty.

LEGAL REVIEW before May 23, 2027: the three-question copy in `apps/mobile/src/events/survey.ts` (`SURVEY_PRIVACY` and `SURVEY_CONSENT`). The golfer can skip. The stored fields are the name they joined with, the three answers, and an email only when the box is checked. Do not add any other personal data.

LEGAL REVIEW: a Panthers player photo on a hole needs a parent or guardian's written consent before it is uploaded. The sample mark says Sample Player Photo. It is not a picture of a child.

The sample organizer token `sample-organizer-token` works only on the event code `SAMPLE`. It is a fake mark for the demo, not a key for other events. Sponsor art on that event is placeholder drawing. No real sponsor name is seeded.

Each course has an 18-hole event card. Scramble scores belong to the group. For stroke play, select the player before posting. The card advances to the next unscored hole in shotgun order and supports corrections. Cart glance uses estimated OSM geometry only after the user enables permitted distance measurement. No tournament advice or weather requests are required.

A player must join online first. A queued score survives a page reload in available browser storage. On native, the event session, queue and cached board use encrypted SQLite records with a device-bound key. Device behavior still requires testing. Return to the event card to retry pending scores. Wait for the queue to clear and check the board before leaving. Confirm mulligans online. A missing receipt needs reconciliation before retrying. A web page reload in QA keeps the web client available while the API is offline. This does not provide a cold offline web launch.

The first scorer claim controls the card. Protect the code and verify each team at check-in. Before real use, review claim recovery, event creation access, public names, stale or locked scores, origin configuration, retention and abuse controls. Do not use real rosters, photos or survey responses for QA.

## Variables

Server variables live on the EAS Hosting environment. Do not put them in the app binary and do not commit the values.

- `DATABASE_URL` — Neon connection string. Sensitive. This is the durable store. Unset keeps the JSON file, which is what local expo and CI use.
- `COOPR_EVENT_STORE` — absolute path of the JSON file when `DATABASE_URL` is unset. Unset uses `apps/mobile/.data/charity-events.json` next to the running app.
- `COOPR_BROWSER_ORIGINS` — comma-separated allowed HTTPS origins including the web app itself. Native requests with no Origin use separate role checks.
- `COOPR_EVENT_CREATE_TOKEN`: organizer create token. Empty refuses `POST /v1/events`. Do not put this value in the app binary.
- `EVENT_RATE_IP`, `EVENT_RATE_CLIENT`, `EVENT_RATE_GLOBAL`, `EVENT_CREATE_RATE_IP`: optional in-memory event rate limits. A verified guest or organizer token uses the per-client gate. Missing or unverified guest values share one anonymous bucket per IP, sized for about 75 TV and spectator screens.

App variables are baked in at build time. The checked-in profiles leave the event host unset.

- `EXPO_PUBLIC_EVENT_ORIGIN` — approved HTTPS origin with no path. Native event requests stay disabled without it. Web defaults to the page origin.
- `EXPO_PUBLIC_APP_STORE_URL` — optional https link on Get COOPR. A value containing `REPLACE` is not shown.

Do not put the event routes on the caddie secret. Do not point `EXPO_PUBLIC_EXTRACT_URL` at a different host for scores. The board and the caddie can share an origin and still stay apart. Do not put `DATABASE_URL` in `EXPO_PUBLIC_` or in `eas.json`.

## Store verification

The Postgres adapter has a schema helper and compare-and-swap writes. The API initializes the schema on first use with a configured database. Keep DATABASE_URL unset in local QA. A controlled non-production rehearsal, separate approval for any migration, and a backup and recovery plan are required before event use. The sample is public test data. Never use it for the actual tournament.
