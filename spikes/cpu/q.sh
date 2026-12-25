#!/bin/zsh
# Runs one query on the temporary test's database.
cd "${0:A:h}/../.." && WRANGLER_HIDE_BANNER=true npx wrangler d1 execute ek-panna-cpu-test -c spikes/cpu/wrangler.jsonc --remote --yes --json --command "$1" </dev/null | python3 -c 'import json,sys;[print(json.dumps(r,ensure_ascii=False)) for x in json.load(sys.stdin) for r in x["results"]]'
