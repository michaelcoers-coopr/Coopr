#!/bin/bash
# Run on a disposable checkout. Only unsigned local web output and isolated fixtures.
set -euo pipefail
cd "$(dirname "$0")/../../.."
unset DATABASE_URL EXPO_PUBLIC_EVENT_ORIGIN UPSTASH_REDIS_REST_URL UPSTASH_REDIS_REST_TOKEN
export EXPO_NO_DOTENV=1 EXPO_OFFLINE=1 EXPO_NO_TELEMETRY=1 CI=1
out=$(mktemp -d "${TMPDIR:-/tmp}/coopr-rc.XXXXXX")
echo "QA directory $out"
export COOPR_EVENT_STORE="$out/local-events.json"
export PLAYWRIGHT_PATH="${PLAYWRIGHT_PATH:-$(node -p "require.resolve('playwright')")}"
cp scripts/qa/rc/*.cjs "$out"
node_modules/.bin/esbuild apps/mobile/src/events/{store,serve,green}.ts --bundle --platform=node --outdir="$out" --out-extension:.js=.cjs
for setting in unset 0 1; do
  export APP_VARIANT=preview
  if [ "$setting" = unset ]; then unset EXPO_PUBLIC_FOUNDER_TOOLS; else export EXPO_PUBLIC_FOUNDER_TOOLS="$setting"; fi
  if [ "$setting" = 0 ]; then export APP_VARIANT=production; fi
  export COOPR_QA_DIST="$out/web/web-$setting"
  mkdir -p "$out/tmp-$setting"
  (cd apps/mobile && TMPDIR="$out/tmp-$setting/" COOPR_WEB_STATIC=1 ../../node_modules/.bin/expo export --platform web --max-workers 4 --output-dir "$COOPR_QA_DIST" --clear)
  npm run typecheck
  npm test
done
mkdir -p "$out/tmp-server"
(cd apps/mobile && TMPDIR="$out/tmp-server/" APP_VARIANT=production EXPO_PUBLIC_FOUNDER_TOOLS=0 COOPR_WEB_STATIC=0 ../../node_modules/.bin/expo export --platform web --max-workers 2 --output-dir "$out/local-web-server")
node scripts/qa/rc/public.cjs "$out/web"
cd "$out"
printf '{"type":"commonjs"}\n' >local-web-server/server/package.json
export EXPO_PUBLIC_FOUNDER_TOOLS=0
node host.cjs
for flag in unset 0 1; do
  node privacy.cjs "$flag"
  node tools.cjs "$flag"
done
node golfer.cjs 0
node golfer.cjs 1
node event.cjs 0
node desk.cjs 0
