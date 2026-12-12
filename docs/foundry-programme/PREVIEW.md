# Isolated preview

- URL: https://caroline-3573-foundry-programme-preview-nayklrjy3.vercel.app/ (scenarios: `?scenario=fresh` · `planned` · `conflict` · `incomplete`)
- Vercel project: `caroline-3573-foundry-programme-preview` (separate from `3573-caroline`), deployment `dpl_BaaCEuS8Zh3gxGYinfsjGemoA2t1`
- Built by Vercel (`npm ci`, real Vite build, React 18) from branch `foundry/programme`, commit `3949cbfb1c62fac45ea9f4990e77c2d1e3876094`
- No password or Vercel login. No environment variables or secrets. Synthetic players only. No API or database calls; edits stay in the browser tab (sessionStorage).
- The project only builds the branches `foundry/programme` and `foundry/programme-review` (ignored-build-step command).
- Verification note: the live URL was checked to load without a login (page title "3573 · Foundry programme preview"). The workspace cannot open this host in a browser, so the screenshot, overflow and journey checks ran against a local static build of the same source (esbuild, React 19). Re-run `scripts/foundry-preview/shoot.py` against the live URL during review.
