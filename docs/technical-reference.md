# LOLReport technical reference

[Current README](../README.md) · [Version history](../CHANGELOG.md) · [Website guide](../website/README.md)

Run PowerShell commands from the folder containing `LOLReport.exe`. For builds and asset tools, start at the repository root.

| Task | Guide |
| --- | --- |
| Start the app or run a scan | [PowerShell options](#powershell-options) |
| Use saved data offline | [Local history](#local-history) · [Regenerate a saved report](#regenerate-a-saved-report) |
| Investigate missing games | [Game logs](#recover-matches-from-local-game-logs) · [Deep history](#test-deep-history) · [Coverage limits](#coverage-limits) |
| Understand an export | [Scan results](#read-the-results) · [Report files](#report-files) · [Privacy](#privacy-and-support) |
| Work on the app | [Build and test](#build-and-test) · [Browser checks](#browser-checks) · [Windows resources](#windows-resources-and-viewer-bundle) |
| Prepare optional assets | [Static models](#download-champion-models) · [Blitzcrank preview](#rebuild-the-blitzcrank-model) · [Animated champions](#export-rigged-champion-glbs) · [Spell effects](#export-spell-effects) |
| Find sources | [Artwork and data](#artwork-and-data) · [References](#references) |

## PowerShell options

Running `.\LOLReport.exe` without arguments opens the desktop report center. Specify `-mode` explicitly when using flags. Flags without a mode select the automatic scan for compatibility with older scripts.

| Mode | Purpose |
| --- | --- |
| `center` | Open the desktop app. Use `-offline` to skip League detection or `-no-window` to print the temporary local address. |
| `auto` | Check the local League client (LCU) and Riot SGP history lists, merge saved games and open the newest available report. This is the mode used by `QuickScan.cmd`. |
| `lcu` | Check the recent list from the signed-in League client. |
| `deep` | Check both history lists and saved history with detailed diagnostics. |
| `logs` | Look for additional game IDs in local logs and verify them through the client. |
| `history` | List, rebuild or extend the local archive without contacting League. |
| `recap` | Rebuild one saved export in place without contacting League. |
| `demo` | Write a small diagnostic fixture. For the interactive sample, choose **Explore sample** in the app. |

Use `-dir` to specify the League installation for an online scan and `-out` to change the data root. Add `-refresh` to request details again. The default reuses cached details.

```powershell
.\LOLReport.exe -mode center -offline
.\LOLReport.exe -mode center -dir "D:\Riot Games\League of Legends"
.\LOLReport.exe -mode deep -dir "D:\Riot Games\League of Legends" -out ".\results" -refresh
```

An automatic scan can open a partial report and exit successfully. Read `summary.txt` for coverage and failures. Ctrl+C saves progress without opening a browser. Diagnostic scan modes write reports for dated personal games. Add `-open` to launch the report. An incomplete scan or empty list can return exit code 1.

## Local history

Each account and region has a separate `private-cache/<profile>/history.sqlite`. To inspect the available years or rebuild reports without League, use the same data root as the original scan.

```powershell
.\LOLReport.exe -mode history -list
.\LOLReport.exe -mode history -open
.\LOLReport.exe -mode history -year 2026 -open
```

With multiple profiles, add `-profile` followed by the exact directory name under `private-cache`. The year boundary uses Berlin time. Omit `-year` to build every available year and enable comparisons.

To merge an earlier personal export, run `.\LOLReport.exe -mode history -dir ".\reports\YOUR-REPORT-FOLDER" -list`. This changes the archive. Keep the summary, player CSV and optional challenge and social files together. At least one game must match a saved personal record and every overlap must agree. For a preview before importing, use **Manage data → Import history**.

### Recent recap

The optional `recent_scan` table stores match IDs for the last automatic scan that added newer games. In the same transaction as the match merge, the scanner compares newly inserted games with the latest saved start time before insertion. First scans establish that time. Imports, backfills, duplicate matches and updates to existing records never replace the selection. An archive without an eligible selection uses its latest 10 verified games or fewer.

The reader rechecks those IDs against the current profile. A recap can span New Year. The previous best for each statistic comes from matches earlier than the selection in the same Berlin calendar year and mode. Lower placements win in Arena. Without a previous value, the reader skips that record. The private `reports/LOLReport-Recent-*/LOLReport-Recent.html` contains the selected games and earlier best values. The PNG export omits the region, player identities, match dates and times.

## Regenerate a saved report

Choose an export folder containing `summary.json` and `players.csv`. Replace `YOUR-REPORT-FOLDER` with its name. Make a copy first to preserve the original HTML. The offline command rebuilds the year files in that folder and opens the newest one.

```powershell
.\LOLReport.exe -mode recap -dir ".\reports\YOUR-REPORT-FOLDER" -open
```

To replace only one year's HTML in that folder and omit the comparison, specify a year.

```powershell
.\LOLReport.exe -mode recap -dir ".\reports\YOUR-REPORT-FOLDER" -year 2026 -open
```

## Recover matches from local game logs

Run `.\LOLReport.exe -mode logs`. This mode works independently of SGP. It needs a running League client, including when you have saved logs. Only this mode reads game logs.

The probe checks the first 64 KiB of each `Logs\GameLogs\<timestamp>\<timestamp>_r3dlog.txt` under the League installation. It looks for a game ID, the current platform and the signed-in player's launch record. It skips missing or ambiguous markers and deduplicates IDs against the LCU list. It uses the LCU to verify match details. Any additional match must identify the signed-in player exactly once. Logs from other installations, removed logs and unavailable match details can leave gaps.

In summary.json, GameLogs.Files counts files opened, Skipped counts files without a usable match, UniqueIDs counts distinct matching IDs and ExtraIDs excludes IDs in the LCU list. ExtraMatches counts additional confirmed matches in recap modes and ExtraMayhem counts those in queue 2400. In this mode players.csv includes a gameLog column. A match can appear in both sources. No log text is copied to the report or cache.

## Test deep history

Run `.\LOLReport.exe -mode deep`. Open the latest `summary.json` and check `Version` and `SGPDiagnostics`. The local detail cache does not affect the SGP list request. You can leave the cache in place.

- AuthorizationSource identifies the authorization method. The scanner uses the signed-in client's access token from the local entitlements response. The probe checks the account before making a request. Missing authorization, unconfirmed ownership or conflicting account identifiers stop the SGP scan locally. The probe never tries a different authorization method after a refusal.
- Host and RouteSource identify the European route. When system.yaml contains a recognized player platform entry for the current region, the probe uses that host. If no entry is available, it uses the EU default. It stops on an unrecognized configured address. Each run uses one European host.
- Session.Account and Session.Expiry are local hints from readable session metadata. Unknown means the hint was unavailable. The server decides whether a session is valid.
- Checks shows the one-record preflight, first full page, failures and any session retry. The preflight contributes no IDs to the totals. A refusal here occurs before the first full page. If it succeeds and the page fails, look at that page's offset, count and result.
- SessionRecheck indicates whether the local client supplied an updated session. When the account differs or the session appears expired, fully close League, sign in again and wait for the lobby before another scan.
- A generic forbidden label gives no specific reason. Access denied, insufficient permissions and insufficient scope are separate fixed labels. Any explicit refusal stops the SGP scan even when a session hint is also present. The LCU results remain available. A zero SGP count after a refusal says nothing about the length of the account history. Review `summary.json` before sharing diagnostic details.

## Read the results

The probe counts matches on the current platform whose details confirm the signed-in player and a supported mode. Matches is the total and Modes lists the count per mode. Mayhem counts queue 2400 only. Identified custom lobbies are omitted from all match counts and exports. OtherQueues counts remaining records outside the recap. Page and file counts still measure the scan itself. The scan timestamps use UTC. The annual viewer groups games in Berlin time.

- LCU and SGP lists can overlap. SGP supplies IDs and match summaries. The probe skips known custom lobbies and checks remaining queues in the match details. For newly detected custom lobbies the private cache retains an ID and a queue-zero marker to avoid requesting the same details again. The additional SGP count excludes matches already listed by the LCU.
- A field counts as present when at least one slot has a numeric value of zero or more. Regular item IDs use item0 through item5. The probe records item6 separately. It checks playerAugment1 through playerAugment6.
- Check both the positive ID counts and slot coverage. A player can have an item and an augment even if some slots are missing. Short matches can end before players choose four augments. Some matches have no extra slots. Compare a sample match with the client's post-game screen.

Collection records batch and individual SUMMARY requests, accepted visible summaries, LCU detail requests, fallbacks and additional rival lookups. Archived counts matches contributed by the profile cache outside the current lists. ArchiveUpgrades counts successful individual upgrades of those matches. SummaryStop explains why the scanner disabled further summary requests when applicable. Earlier archived games count toward the combined total only.

### Report files

- challenges.csv is present when personal SUMMARY data is available. Join it to players.csv by gameId. The creationUTC column matches startUTC in players.csv. The gameStartTimestamp column is in Unix milliseconds. Blank challenge values indicate missing data and zeros are observed values. This private file stays outside the annual HTML.
- summary.txt shows the scan results and the reason each source stopped.
- summary.json contains aggregate counts. The coverage fields describe queue 2400 only. TenPlayers counts matches with ten participant records. TenBothPositive counts matches where all ten players had a positive regular item ID and a positive augment ID. TenBaseSlots counts matches where all ten players had numeric values in seven item slots and the first four augment slots, including zeros. ByRole breaks coverage down by role.
- players.csv contains one row per participant. Group rows by gameId. A blank cell means no valid number was available. A zero means the client returned zero. Roles are self, ally, enemy and unknown. If the probe cannot identify your team, it leaves the relationship unknown. The queue column holds the queue ID of the match. The placement column holds your Arena placement and stays blank elsewhere. Exports without a queue column contain Mayhem only.
- When available, social.json stores private display names, per-report references, matched games and known champion picks for friends on your side. Keep it with the original summary and CSV for offline rebuilding. An absent or inconsistent list of picks disables pair analysis for that game.

### Coverage limits

An empty, short or repeated page marks the end of the visible list for this scan. Each source has a limit of 20,000 list entries. Failed, denied or pending requests can leave gaps.

On one EUW1 account the service returned 1,000 IDs across all queues, followed by an empty page. The report counts that empty page in SGP.Pages. This result measures the history visible at scan time. Older matches may exist. EarliestUTC and LatestUTC describe all matches in the recap. SGPExtraMayhem compares against the recent LCU list, even if some details were cached during a previous log scan.

An explicit denial, insufficient scope or HTML refusal stops SGP. For other HTTP 401 or 403 responses the probe checks the signed-in account and session once per scan. It retries the failed request once only if the client supplies a changed session for the same account. A second refusal stops SGP. If SGP fails, the probe can still check IDs from the LCU. After HTTP 429, it waits up to 60 seconds and retries once if the requested delay allows it. It stops fetching details after eight consecutive failures.

## Privacy and support

The report center opens an Edge or Chrome app window when available and falls back to the default browser. Annual reports, recent recaps, custom reports and samples open in that same window. The back arrow returns to the previous screen. Saved HTML files still work independently.

The app uses two temporary loopback ports to isolate the reader from the report center and its session credentials. Keep both addresses private. Each opening gets a new reader URL. The reader verifies the generated files before serving them and can load model and effect data listed in a private report. Returning to the center revokes the URL. Both services stop shortly after all center windows close.

The scanner stores summaries and selected match data locally. Automatic and deep scans send the signed-in player's identifier and Riot access token to the selected European Riot SGP service over HTTPS. Authorization stays in memory during the scan. LOLReport does not upload reports or save credentials, friend notes, raw PUUIDs or raw responses.

Match details and caches contain match IDs and dates. Each cached participant can have a profile-specific pseudonymous link to recognize repeat appearances. Names and links stay out of players.csv and summaries. The private social.json file associates matches with local display names for friends who appeared and repeat opponents. Keep it alongside summary.json and players.csv to reproduce the social chapters offline. The original HTML contains those names and encounter history but excludes match IDs, account IDs, cache links and other players' combat statistics. Keep reports and the cache private. For troubleshooting, review `summary.json` and share only the relevant counts and error labels.

Use your own account. Client services can change and history coverage can vary.

## Build and test

Use Go 1.24 or later. The SQLite driver and its WebAssembly runtime are pinned in go.mod and go.sum. The first build needs the Go modules in the local module cache or access to a module proxy. The executable includes SQLite and needs no separate runtime. Run these commands in the source directory on Windows x64.

```powershell
go mod download
go mod verify
go test ./...
go vet ./...
go build -buildvcs=false -trimpath -ldflags="-s -w" -o LOLReport.exe .
```

### Windows release package

Run `.\tools\package-windows.ps1` from the repository root after committing the version, Windows resources, release notes and download links. It builds from a Git archive of HEAD and writes the portable ZIP and its checksum under `dist/`. The staging folder under `output/` contains the exact source, launchers, dependency notices, executable and user guide. If you already built `dist/LOLReport-<version>/LOLReport.exe` for screenshots, the two executables must match.

The script leaves existing release archives intact. Verify the extracted package before publishing the version tag, ZIP and checksum. The local Git setting `lolreport.autoPush` applies only to Codex updates as described in [AGENTS.md](../AGENTS.md). It does not install a Git hook.

### Browser checks

The optional browser logic tests run with `node --test annual/features.test.cjs annual/score.test.cjs` using Node.js built-ins. The executable and generated report work without Node.js.

To check the center, run `node tests/desktop/check_center.cjs <executable> [existing-data-root]` with Playwright and local Chrome. The test starts the local server in offline mode and simulates scan controls in the browser.

Run `node tests/desktop/check_recent.cjs <executable>` with Node.js 24, Playwright and local Chrome to test single games, mixed modes, long runs, record details, PNG downloads and offline reading with temporary profiles.

Run `node tests/desktop/check_welcome.cjs <executable>` for the real sample, simulated client states and first report. Run `node tests/desktop/check_desktop.cjs <executable>` for settings, restart persistence and window controls. Both accept an optional screenshot directory as the second argument. These checks use temporary profiles and local Chrome.

To check the annual overview offline with Playwright and local Chrome, run `node tests/annual/check_lobby.cjs <private.html> [matching-anonymous.html]`. If the private report references a local model library, keep the library available for the model check.

To check the Hall of Honors offline with Playwright and local Chrome, run `node tests/annual/check_vault.cjs <private.html> [matching-anonymous.html]`. The optional second file checks that the same exhibits, evidence and printed image are available in both files.

### Sharing checks

The report embeds the website and GitHub QR codes locally. The links use fixed public URLs and open only when selected. The Chinese website code includes the language preference. Neither code includes report data. To change a URL, update the matching QR matrix in `annual/viewer/sharing/project.js` and check the exported images again.

Run these checks from the repository root with Node.js 24, Chrome, Playwright and a current Windows build. Use a fresh fixture folder for each run. The optional decoder check uses Pillow and zxing-cpp in the test environment.

```powershell
$env:NODE_PATH = (Resolve-Path -LiteralPath 'website/node_modules').Path
node tests/annual/demo_compare.cjs output/share-test/fixture
.\LOLReport.exe -mode recap -dir output/share-test/fixture -year 2026 -open=false
go run -mod=readonly website/sample.go output/share-test
node tests/annual/check_sharing.cjs output/share-test/sample.html output/share-test/images output/share-test/fixture/LOLReport-2026.html
python tests/annual/check_sharing_qr.py output/share-test/images
```

### Windows resources and viewer bundle

The Windows amd64 build links `desktop_windows_amd64.syso` directly. After changing the version or mascot, regenerate it and the matching icon with `node desktop/resources.cjs` before building. This maintenance step needs Node, sharp and GNU windres for x86-64. The packaged source already includes the compiled resources.

The 3D preview uses three.js 0.180.0 under the MIT license. Its notice is in `annual/vendor/THREE-LICENSE.txt` and the generated HTML. Go embeds the checked-in browser bundle. Only maintainers refreshing that bundle need the following optional steps in a temporary directory with a copy of `annual/vendor/renderer.mjs`.

```powershell
npm install --no-save three@0.180.0 esbuild@0.25.10
npx esbuild renderer.mjs --bundle --format=iife --global-name=RecapEngine --minify --legal-comments=none --outfile=renderer.min.js
```

Copy the output and the matching three.js license back to `annual/vendor`. Check that the generated script contains no closing script tag before embedding.

## Download champion models

`tools/cdragon_models.py` copies champion OBJ models and PNG textures from CommunityDragon into the ignored `assets-cache/cdragon/<patch>` folder. It needs Python 3.10 or later and no packages. The raw cache stays outside the release. The standalone demo uses the prebuilt Blitzcrank GLB in `annual/assets`. For automatic backgrounds, go directly to [Export rigged champion GLBs](#export-rigged-champion-glbs).

```powershell
python tools/cdragon_models.py --dry-run
python tools/cdragon_models.py
python tools/cdragon_models.py --champions gnar --extra-characters gnarbig
```

By default it pins the latest patch and downloads the base skin of every champion: one OBJ per submesh and every texture the skin uses as PNG, about 420 MiB for patch 16.24. Add `--skins all` for every released skin and `--chromas` for chromas. Files keep their game paths and existing files are skipped, so an interrupted run can be repeated. The OBJ files have positions, UVs and normals but no materials, skeleton or animation. `manifest.json` maps each OBJ to its PNG texture and marks the submeshes the game hides by default.

### Rebuild the Blitzcrank model

For the optional asset build, use Blender 5.2 and a local patch 16.24 cache with `manifest.json`, the Blitzcrank base OBJ and `steamgolem.png`. From the repository root in PowerShell, run

```powershell
& 'C:/Program Files/Blender Foundation/Blender 5.2/blender.exe' --background --factory-startup --disable-autoexec --python-exit-code 1 --python tools/build_blitzcrank.py -- output/models/0.28.1
Copy-Item -LiteralPath output/models/0.28.1/Blitzcrank.glb -Destination annual/assets/Blitzcrank.glb
```

The script checks the OBJ digest because vertex order determines which parts move together. It writes an editable `.blend` with a packed texture and a GLB with the **Boiler idle** clip. Rebuild the executable and regenerate the report to use an updated GLB. The viewer adds the stage, eye lights and steam at runtime.

### Export rigged champion GLBs

`tools/lol_rig_export.py` builds one GLB per skin with the game's skeleton, skin weights, animation clips and embedded textures. CommunityDragon publishes no skeletons or clips, so the script reads the `Game/DATA/FINAL/Champions/*.wad.client` archives of a local install and converts them with [lol2gltf](https://github.com/Crauzer/lol2gltf). It writes to the ignored `assets-cache/glb/<patch>` folder with a `report.json`. These files come from your own game install. Keep them out of the repository and releases.

Set up the tools once in `assets-cache/tools`. Use the pinned CDTB revision below for patch 16.24. Put `lol2gltf.exe` from its 2025-02-28 release in `lol2gltf` and unpack the .NET runtime ZIP from Microsoft in `dotnet`. lol2gltf targets .NET 8, and the script runs it on newer runtimes with roll-forward.

```powershell
python -m venv assets-cache/tools/venv
assets-cache/tools/venv/Scripts/python -m pip install https://github.com/CommunityDragon/CDTB/archive/f9d6c179b919752118cc6b3111acc6283b584162.zip
```

Run the script with that environment's Python.

```powershell
assets-cache/tools/venv/Scripts/python tools/lol_rig_export.py --champions ahri
assets-cache/tools/venv/Scripts/python tools/lol_rig_export.py
```

To use the models in a private report, keep `report.json` and the base skin GLBs together under `assets-cache/glb/16.24` beside `LOLReport.exe`. Rebuild the report to generate `assets-cache/idle/16.24/v2`. Open it in Chrome or Edge with WebGL 2 available. Keep the report and cache in the same relative locations. Missing models fall back to illustrations.

By default it exports the base skin of every champion with all clips. For patch 16.24 that is 173 GLBs, about 4.6 GiB, in about five minutes. Add `--skins all` for every skin. Clip names come from CommunityDragon's data for the same patch. The same animation graph names the idle loop the game plays at rest. That clip comes first in each GLB, so **Open GLB** and other viewers start on it. Clips lol2gltf cannot convert are skipped and listed in the report. Submeshes the game hides by default are removed. Texture alpha, which often holds a mask, is dropped so viewers that premultiply alpha do not draw those areas black. Vertex colors also hold shader masks rather than color, and viewers multiply them into the texture, so they are dropped too. Use `--keep-hidden`, `--keep-alpha` or `--keep-vertex-colors` to keep them. For smaller files, `--max-mib` with a size such as 32 keeps idle, run, dance, attack and spell clips first until the file fits. Existing GLBs are skipped. Add `--force` to rebuild them.

### Export spell effects

Use a local patch 16.24 installation and the Python environment above. Generate a private report once with the GLBs present so the exporter can read the selected cast in `assets-cache/idle/16.24/v2`. Run these commands from the project root.

```powershell
assets-cache/tools/venv/Scripts/python -m pip install Pillow
assets-cache/tools/venv/Scripts/python tools/lol_vfx_export.py
```

The exporter reads the local champion archives without modifying them. Pass `--game "D:\Riot Games\League of Legends"` for a custom installation or `--champion Ekko` to update one champion. The 173 active files use about 55 MiB in `assets-cache/vfx/16.24/v1`. Keep the index and its files together. Rebuild with the same cache using `LOLReport.exe -mode recap -dir <report-folder> -open`. Existing HTML files retain the effects index from their last build. Keep the generated game content private.

The ZIP includes the scripts in `source/tools`. To use an existing model cache beside the extracted executable, run `source/tools/lol_vfx_export.py --cache assets-cache` with that Python environment from the directory containing the executable.

## Artwork and data

The viewer embeds [three.js](../annual/vendor/THREE-LICENSE.txt) and the [Outfit typeface](../annual/assets/OFL.txt). The generated HTML includes their license notices.

- Champion illustrations are Riot Games artwork from [Data Dragon](https://developer.riotgames.com/docs/lol#data-dragon) and [CommunityDragon 16.24](https://raw.communitydragon.org/16.24/plugins/rcp-be-lol-game-data/global/default/assets/characters/). The browser draws the 3D achievement crest. The opening illustration and mascot are generated artwork.
- The app bundles game data and icons from [CommunityDragon 16.24](https://raw.communitydragon.org/16.24/plugins/rcp-be-lol-game-data/global/default/v1/) in English and Simplified Chinese. Historical item 3097 uses [patch 16.15](https://raw.communitydragon.org/16.15/plugins/rcp-be-lol-game-data/global/default/v1/items.json). Names and icons can differ from the patch played.

## References

- [LoL-DIY-Programs SGP session](https://github.com/WordlessMeteor/LoL-DIY-Programs/blob/8b184d5967e6d38a6f1144543034c19fc698f2a4/src/utils/webRequest.py#L204-L230)
- [LoL-DIY-Programs history requests](https://github.com/WordlessMeteor/LoL-DIY-Programs/blob/8b184d5967e6d38a6f1144543034c19fc698f2a4/src/core/dataframes/matchHistory.py#L130-L161)
- [Mayhem Tracker authorization change](https://github.com/Yhprum/mayhem-tracker/blob/06b7f7126e26b991f66508e7b3da40854c207256/src/main/lcu.ts#L302-L320)
- [Riot League Client API documentation](https://developer.riotgames.com/docs/lol#league-client-api)
- [Riot public root certificate for the local client](https://static.developer.riotgames.com/docs/lol/riotgames.pem)
- [MayhemStatsTracker history recovery notes](https://github.com/MyNamesEMurray/MayhemStatsTracker/blob/main/CHANGELOG.md)
- [MayhemStatsTracker history pagination](https://github.com/MyNamesEMurray/MayhemStatsTracker/blob/main/src/main/lcu.ts)
- [MayhemStatsTracker post-game data model](https://github.com/MyNamesEMurray/MayhemStatsTracker/blob/main/src/main/db.ts)
