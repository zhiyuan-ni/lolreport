# LOLReport landing page

The static site for lolreport.pro lives in `dist/`. From the `website` directory, generate the English demo with Go 1.24 or later. Open `dist/index.html` directly or start [the local preview](http://127.0.0.1:4178/).

```powershell
go run -mod=readonly sample.go dist
python -m http.server 4178 --bind 127.0.0.1 --directory dist
```

The Star buttons open [zhiyuan-ni/lolreport](https://github.com/zhiyuan-ni/lolreport). Visitors choose whether to star the repository on GitHub. Downloads come from the Windows release on GitHub. The page has no analytics or third-party scripts.

## Verification

With Chrome and Node.js 24 installed, run `npm ci --ignore-scripts` in this directory. Run `npm test` to test local files or `node check.cjs http://127.0.0.1:4178/` to test the preview server. The checks cover responsive layout, keyboard controls, all eight feature screenshots, zoom, navigation, release links and the five entry points into the sample. They leave the GitHub links unopened.

## GitHub Pages

The [Website workflow](../.github/workflows/website.yml) runs for changes to this directory, the annual viewer, the Go module files or the workflow itself. Each run assembles a clean site and tests it in Chrome. It generates `sample.html` directly from the app's fictional season. The generated file stays out of Git.

Pull requests only run checks. On `main`, the repository variable `LOLREPORT_PAGES_ENABLED` controls both the Pages artifact upload and the deployment. An absent variable or a value of `false` keeps publishing off. The workflow never changes DNS.

For the first public release, use **Settings → Pages → GitHub Actions** as the source. Set `LOLREPORT_PAGES_ENABLED` to `true` under **Settings → Secrets and variables → Actions → Variables**, then run **Actions → Website → Run workflow** on `main`. Future matching pushes deploy automatically after verification. Setting the variable back to `false` stops subsequent deployments. An already published site remains available until it is unpublished in Pages settings.

## Feature screenshots

Run `node capture.cjs` from this directory on Windows with Node.js 24, Playwright, Chrome and the local v0.58.0 release available. It starts LOLReport in offline mode with a disposable archive under `../output/playwright/promo/windows/`. The current season follows the simulated sample. Five extra fictional seasons illustrate the year archive and backup controls. No signed-in League client is needed.

Review the screenshots before copying the eight JPEGs into `dist/assets/`. The Windows executable supplies `center`, `archive`, `manage`, `modes` and `share`. The interactive sample supplies `pentas`, `friends` and `awards`. Keep the fixture databases, settings and backup files out of the web folder.

## Preparing an update

- Update both Windows ZIP links, the visible version and the release notes links in `dist/index.html` together. Verify the download from a signed-out browser.
- Run `npm run sample` to refresh `dist/sample.html` after a viewer change. The current sample contains 96 fictional games in four modes. The home page loads it on demand. Keep private reports, backups and local profile data outside this folder.
- Capture the four English sample views at 1360 × 840 using the chapter links in `index.html`. Replace the matching JPEGs under `dist/assets/` if the report changes.
- For a manual archive, generate the demo first and package only the contents of `dist/` with `index.html` at the root. The deployed files need no server-side code.

The page uses artwork from the project's League of Legends assets. It also includes Outfit, Lucide icons and the GitHub mark from Octicons. Their font and icon license files are in `dist/assets/`.
