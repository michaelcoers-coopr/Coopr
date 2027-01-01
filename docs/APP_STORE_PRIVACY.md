# App Store privacy answers (DRAFT)

**DRAFT for Mike's review.** This is not a privacy policy and not legal advice. The in-app Privacy screen and the lawyer-reviewed policy stay unchanged.

Traced from code on branch `cursor/crash-reporting-privacy-a9f9`, based on TestFlight Build 14 (`612d5739a186672f2d6e83a03f359f3d4d1be08c`). Native IPA contents were not rebuilt here, so the generated `PrivacyInfo.xcprivacy` inside a new binary is unverified until a later approved native build.

Tracking is **No** for every row. The app has no ads SDK, no App Tracking Transparency prompt, and `NSPrivacyTracking` is false.

There is no COOPR account. "Linked to identity" below means the data is stored or sent together with a name or email the golfer typed, not that COOPR runs a login.

## Collected data

| Data type | Where it is collected | Where it goes | Linked to identity | Used for tracking | App Store Connect privacy answer |
| --- | --- | --- | --- | --- | --- |
| Precise Location | Play uses GPS on the phone for distance to the green (`use-play-location.ts`, `gps-fix.ts`). Hosted weather sends the **course** latitude and longitude, not the player's GPS (`use-course-weather.ts`, `auburn-weather.ts`). Marked shots can store lat/lon on the phone (`round-save.ts`). `react-native-maps` ships a privacy manifest that declares Precise Location. | Course coordinates go to the COOPR weather route, then to Apple WeatherKit when that route is configured. Player GPS is used on the phone. Marked-shot coordinates stay on the phone. Maps SDK collection on a physical iPhone is unverified. | No | No | Location: Precise Location. Purpose: App Functionality. Linked: No. Tracking: No. |
| Name | Event create roster, join, survey, and contest winner (`event/new.tsx`, `event/join.tsx`, `events/store.ts`, `events/survey.ts`). Onboarding can save a display name on the phone (`onboard.tsx`). Join prefills from that local name. | Event names go to the event host when a live event origin is set. The local display name stays on the phone unless the golfer joins an event. | Yes, with the event record | No | Contact Info: Name. Purpose: App Functionality. Linked: Yes. Tracking: No. |
| Email Address | Event survey, only if the golfer checks the consent box (`event/survey.tsx`, `events/survey.ts`). Feedback can include an optional contact, which opens Mail and is not posted to a COOPR server (`feedback.tsx`, `feedback-note.ts`). | Survey email goes to the event host. Feedback mail goes through the golfer's mail app to the configured inbox. | Yes, with the survey name | No | Contact Info: Email Address. Purpose: App Functionality. Linked: Yes. Tracking: No. |
| Photos or Videos | Add from photos and scorecard import (`import.tsx`, `extract-client.ts`). Event sponsor logos (`events/pick-logo.ts`, `event/manage.tsx`). Bag and club photos stay on the phone (`bag/scan.tsx`, permission strings in `app.json`). | Import photos go to the extract server when `EXPO_PUBLIC_EXTRACT_URL` is set. Live extract can forward the photo to the configured vision provider. Logos go to the event host. Bag photos are not uploaded. | No account link. A scorecard photo can still show a name written on the card. | No | User Content: Photos or Videos. Purpose: App Functionality. Linked: No. Tracking: No. Mike should confirm the linked answer if scorecard names count. |
| Other User Content | Ask transcript and round context when a caddie server is set (`talk-client.ts`, `talk-overlay.tsx`). Survey free-text "What should we build next?" (`event/survey.tsx`). | Ask posts to `/v1/caddie`. Live mode can forward transcript, prior turns, and a context view to the configured model provider. Survey text is stored with the event. | Survey text: Yes, stored with the join name. Ask: No COOPR account. | No | User Content: Other User Content. Purpose: App Functionality. Linked: Yes. Tracking: No. |
| Gameplay Content | Event scores, putts if posted, mulligans, and board state (`events/client.ts`, `events/outbox.ts`). Personal rounds stay on the phone. | Event scores go to the event host. Personal stroke play is local. | Yes, scores sit on a named event player | No | User Content: Gameplay Content. Purpose: App Functionality. Linked: Yes. Tracking: No. |
| Crash Data | Root error boundary, unhandled JS errors, and promise rejections (`error-capture.ts`, `app-error-boundary.tsx`, `_layout.tsx`). Native process crashes are out of scope. | Batched to `/v1/errors` on the same host as Ask, when that origin is set. The server logs a structured line. No production database is required. | No | No | Diagnostics: Crash Data. Purpose: App Functionality. Linked: No. Tracking: No. |
| Other Diagnostic Data | Crash reports include app version, build, and screen name (`error-facts.ts`, `screen-name.ts`). | Same `/v1/errors` path. | No | No | Diagnostics: Other Diagnostic Data. Purpose: App Functionality. Linked: No. Tracking: No. |
| Device ID | Random install id created on the phone for crash reports (`error-reporter.ts`). This is not IDFV, IDFA, or a hardware id. | Sent with each crash report. | No | No | Identifiers: Device ID. Purpose: App Functionality. Linked: No. Tracking: No. |

## On the phone, not collected by COOPR servers

| Data | What the code does |
| --- | --- |
| Precise GPS while playing | Used on the phone for yardage. The privacy screen says it is not uploaded with the round. Ask context can include `gpsYards` (a distance), not lat/lon. |
| Speech audio | On-device recognition (`speech/recognize.ts`). Audio is not posted. |
| Bag photos | Stay on the phone. |
| Personal scores, bag, marked shots | Local SQLite / device store. |
| National Weather Service fallback | Sends a fixed station id (`KSEA` or `KPLU`), not coordinates (`station-weather.ts`). The service still sees the phone's network address. |
| Open-Meteo helper | `weather.ts` can send coordinates, including player and green points, but current play screens call hosted course weather, not `readWeather`. Treat Open-Meteo as unused by the current play path unless a later change wires it back. |
| Feedback note | Opens Mail. COOPR does not upload the note. |

## Required-reason APIs declared in `app.json`

These match the iOS privacy manifests of libraries in this install, plus the reasons those libraries list. SDK-only reason `0A2A.1` is left to `expo-file-system`. Google Maps App Group reason `1C8F.1` is not declared: iOS maps use Apple Maps, and the app has no App Group entitlement.

| API category | Reasons | Why |
| --- | --- | --- |
| UserDefaults | CA92.1 | React Native, `expo-constants`, `expo-eas-client` |
| File timestamp | C617.1, 3B52.1 | App container files; document picker / user-granted files (`expo-file-system`, founder CSV import) |
| Disk space | E174.1, 85F4.1 | `expo-file-system` |
| System boot time | 35F9.1 | React Native timing |

Build 14's IPA listed UserDefaults CA92.1, File timestamp C617.1, and System boot time 35F9.1, with an empty collected-data list. This change fills collected data and adds the extra required-reason entries found in current dependencies.

## Crash reports: captured and never captured

Captured: random install id, app version, build, screen name, error kind, message, stack, timestamp.

Never captured: location, names, emails, Ask transcripts, photos, tokens, passwords, or other secrets. The client and server both drop unknown fields and scrub emails, coordinate pairs, bearer tokens, and long base64 from message and stack text.

## Unverified

- App Store Connect nutrition labels currently submitted for Build 14.
- The `PrivacyInfo.xcprivacy` file inside a newly generated IPA. This branch only changes Expo app config. A native build was not run.
- Whether Apple Maps or `react-native-maps` collect location on a physical iPhone during a round.
- Expo Updates traffic to Expo's servers.
- Live extract or live Ask forwarding, which depends on server keys that are not in the app binary.
- Whether a scorecard photo that shows a handwritten name should mark Photos as linked.

## Native fingerprint

Adding `ios.privacyManifests` changes native app config. Expo's runtime version policy is `fingerprint`, so this change is expected to alter the native runtime fingerprint. It needs a new native build before it can ship. This work did not run EAS, a native build, OTA, or TestFlight.
