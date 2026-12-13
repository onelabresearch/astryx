#!/usr/bin/env bash
set -euo pipefail
export ASTRO_TELEMETRY_DISABLED=1
dir=$(mktemp -d)
cleanup() {
  if [[ -n ${pid:-} ]]; then kill "$pid" 2>/dev/null || true; wait "$pid" || true; fi
  rm -rf "$dir"
}
trap cleanup EXIT
npm pack --pack-destination "$dir"
(
  cd "$dir"
  echo '{"private":true,"type":"module"}' > package.json
  bun add "$dir"/astryx-*.tgz
  cli=./node_modules/.bin/astryx
  "$cli" new alpha
  "$cli" new beta
  "$cli" new moon browser
  "$cli" run alpha 002 > result.json
  bun -e 'if (require("./result.json").at(-1).outputs[0].value !== 17) process.exit(1)'
  "$cli" export moon
  "$cli" import moon.astryx.zip copy
  diff -r moon.astryx copy.astryx
  node --input-type=module -e 'import {mount} from "astryx"; if(typeof mount !== "function") process.exit(1)'
)
(cd "$dir" && PORT=0 exec ./node_modules/.bin/astryx open) > "$dir/server.log" &
pid=$!
for i in {1..100}; do
  if grep -q 'http://' "$dir/server.log"; then break; fi
  sleep 0.1
done
ASTRYX_URL=$(awk '/http:/{print $NF}' "$dir/server.log")
test -n "$ASTRYX_URL"
export ASTRYX_URL
export ASTRYX_BUNDLE="$dir/node_modules/astryx/dist/index.js"
node packages/scripts/test-embed.mjs
node packages/scripts/test-examples.mjs
