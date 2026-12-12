#!/bin/bash
# Local static build of the isolated preview with esbuild (npm registry is unavailable in this workspace).
set -e
cd "$(dirname "$0")/../.."
OUT=/tmp/fpreview; rm -rf $OUT; mkdir -p $OUT
${ESBUILD:-npx esbuild} roster-site/src/foundryProgrammePreview.jsx --bundle --format=esm --jsx=automatic \
  --minify --sourcemap=external --outfile=$OUT/app.js --loader:.css=css --loader:.json=json --define:import.meta.env.VITE_ROSTER_API='"true"' \
  --define:import.meta.env.DEV=false --define:import.meta.env.PROD=true --define:import.meta.env.MODE='"preview"' --define:process.env.NODE_ENV='"production"' \
  --external:tesseract.js --external:@tesseract.js-data/* --external:xlsx --external:@sentry/react --external:wasm-feature-detect --log-level=warning "$@"
sed -e 's#<script type="module" src="/src/foundryProgrammePreview.jsx"></script>#<link rel="stylesheet" href="/app.css"><script type="module" src="/app.js"></script>#' roster-site/foundry-preview.html > $OUT/index.html
ls -la $OUT
