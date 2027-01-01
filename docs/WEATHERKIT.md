# WeatherKit on the caddie server

Auburn’s hole screen reads live weather from Apple WeatherKit REST. The phone does not sign the token. The existing caddie host (`apps/mobile/app/v1/weather+api.ts`, next to `v1/caddie`) does.

## Environment

Set these on the server only. Never commit a key, and never prefix them with `EXPO_PUBLIC_`.

| Variable | Role |
| --- | --- |
| `WEATHERKIT_KEY_ID` | Key ID. Sent as the JWT header `kid`. |
| `WEATHERKIT_TEAM_ID` | Apple Developer Team ID. JWT `iss`, and the prefix of header `id`. |
| `WEATHERKIT_SERVICE_ID` | Services ID (for example `app.coopr.weather`). JWT `sub`, and the rest of header `id` (`TEAM_ID.SERVICE_ID`). |
| `WEATHERKIT_PRIVATE_KEY` | PEM contents of the WeatherKit AuthKey. `\n` in the value is treated as a line break. |

The token is ES256, expires in 10 minutes, and is used once per cache window. The server calls:

`GET https://weatherkit.apple.com/api/v1/weather/en/{lat}/{lon}?dataSets=currentWeather,forecastHourly&timezone=America/Los_Angeles`

Auburn is about `47.3226, -122.2023`. Temperature is converted from Celsius to Fahrenheit, wind from km/h to mph, and precipitation from mm/h to in/hr. A successful read is cached for 8 minutes. If the key is missing or WeatherKit fails, the route returns `available: false` and the hole still plays.

Uncached lookups need a verified install token from `POST /v1/install`. The route then applies per-client, per-IP, and global rate limits, plus `WEATHER_DAILY_LOOKUP_CAP`. A missing token, a tripped limit, or a tripped daily cap returns cached weather when it is still fresh, otherwise `available: false`. Limits stay in memory on that server instance. This repo does not configure Upstash.

The app calls `{EXPO_PUBLIC_EXTRACT_URL}/v1/weather` when that origin is set, and same-origin `/v1/weather` on web when it is not. See `apps/mobile/.env.example`.

## iOS capability

`apps/mobile/app.json` sets the WeatherKit entitlement `com.apple.developer.weatherkit`. Turn the capability on for the App ID in the Apple Developer account before a store build. Do not run `eas build` or `eas submit` just to check this file.

When a live observation is on screen, the hole shows the words Apple Weather and links to https://weatherkit.apple.com/legal-attribution.html.

## Build 6 station fallback

For the two practice courses, when the hosted weather read fails or is unconfigured, use a nearby US National Weather Service observation. Auburn uses KSEA and High Cedars uses KPLU. Send a fixed station ID, never the player's position, to [NWS observations](https://www.weather.gov/documentation/services-web-api). Show station attribution and observation time in Club advice. A station can differ substantially from local winds. Reject invalid or older-than-90-minute readings. Cache successful observations in memory for up to five minutes. Keep a retry option if no observation qualifies. Treat planner carries as unadjusted. No server or WeatherKit credential changes.
