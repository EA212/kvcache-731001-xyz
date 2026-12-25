#!/usr/bin/env bash
# entry-smoke.mjs 必须与 smoke.mjs 同源（只换被测对象：src/index.js -> 线上产物 src/entry.js）
set -e
cd "$(dirname "$0")/.."
sed -e 's#\.\./src/index\.js#../src/entry.js#' -e 's#test/smoke\.mjs#test/entry-smoke.mjs#' test/smoke.mjs > test/entry-smoke.mjs
echo "synced test/entry-smoke.mjs ($(wc -l < test/entry-smoke.mjs) 行)"
