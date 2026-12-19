# LOLReport project structure

[Project home](../README.md) · [Technical reference](technical-reference.md) · [Version history](../CHANGELOG.md)

## Source tree

```text
LOLReport/
├── main.go                       Windows and CLI entry point
├── go.mod, go.sum                Shared Go module
├── desktop_windows_amd64.syso    Compiled Windows resources
├── History.cmd, QuickScan.cmd    Portable launchers
├── desktop/
│   ├── cli.go                    Command modes, version and exit status
│   ├── center/                   Report center HTML, CSS and JavaScript
│   ├── resources/                App icon, Windows resource template and Riot certificate
│   └── resources.cjs             Regenerates the icon and Windows resources
├── annual/
│   ├── annual.go                 Builds reports and writes HTML
│   ├── viewer.go                 Maps template placeholders to embedded files
│   ├── viewer/                   Report template and browser features
│   ├── assets/                   Game data, font, notices and preview model
│   │   └── images/               Champion illustrations and shared artwork
│   └── vendor/                   Three.js renderer, source and license
├── tests/
│   ├── desktop/                  Playwright checks for the desktop app
│   └── annual/                   Playwright checks and a fictional multi-year export
├── tools/                        Windows packaging, model and effect exporters and tests
├── website/                      Landing page, sample generator and site checks
│   └── dist/                     Static website files
├── docs/                         Technical guides and original requirements
└── .github/workflows/            Website checks and optional Pages deployment
```

## From match history to HTML

1. [The launcher](../main.go) calls [desktop.Run](../desktop/cli.go). Without arguments it starts the [local report center](../desktop/center_server.go). The two CMD files select `history` or `auto` and use the executable beside them.
2. [The scanner](../desktop/scan.go) uses the League client and Riot history service. [Match processing](../desktop/model.go) checks the player and queue. [Local history](../desktop/history_db.go) stores confirmed matches per profile.
3. [The report builder](../desktop/center_builder.go) passes the selected year, modes and privacy options to [the annual package](../annual/builder.go). [The viewer template](../annual/viewer/page.html) controls script and style order. [The embed list](../annual/viewer.go) supplies each file. The [in-app reader](../desktop/center_reader.go) displays the report in the current window and loads [local stage assets](../annual/reader.go). The saved HTML also opens independently.
4. [The website sample](../website/sample.go) calls [the same fictional season generator](../annual/sample.go) as the desktop welcome screen. The site needs no player archive.

## Where to make changes

| Change | Start here |
| --- | --- |
| First visit, settings or backups | [Desktop UI](../desktop/center/) and the matching `center_*.go` or `data_*.go` files in [desktop](../desktop/) |
| Champion names, modes or items | [Game data](../annual/assets/) and [queue handling](../annual/modes.go) |
| Overview and chapter navigation | [Core](../annual/viewer/core/), [overview](../annual/viewer/overview/) and [story](../annual/viewer/story/) |
| Data analysis and cross-year views | [Stats](../annual/viewer/stats/) and [compare](../annual/viewer/compare/) |
| Champion memoirs, timeline and friends | [Memories](../annual/viewer/memories/) and [social](../annual/viewer/social/) |
| Ceremony, medals and exports | [Awards](../annual/viewer/awards/), [vault](../annual/viewer/vault/) and [sharing](../annual/viewer/sharing/) |
| Artwork, animation and sound | [Scenes](../annual/viewer/scenes/), [3D stage](../annual/viewer/stage/) and [audio](../annual/viewer/audio/) |
| Landing page and screenshot capture | [Website guide](../website/README.md) |

Keep Go tests beside their package. The two `annual/*.test.cjs` suites use Node's test runner. For a new viewer script, stylesheet or SVG, add the file under its feature, register its placeholder in `annual/viewer.go` and place the placeholder in `annual/viewer/page.html`. Run `go test ./...` to check that the template and embedded files agree. See [build and browser checks](technical-reference.md#build-and-test) for the remaining commands.

## Local files

The portable app uses the executable folder by default. The `-out` option selects a different root for profile data, reports, backups and settings.

| Path | Purpose |
| --- | --- |
| `private-cache/` | Profile databases and match details |
| `reports/` | Scan exports, annual reports, recent recaps and custom HTML |
| `backups/` | Private, unencrypted profile backups |
| `LOLReport.settings.json` | Preferences shared by this portable installation |
| `assets-cache/` | Optional local champion models, textures and effects |
| `output/` | Development builds, test fixtures and screenshots. Put temporary Go source trees in `output/_checks/` so `go test ./...` skips them. |
| `dist/` | Local release packages and checksums |

Keep private data and local asset exports out of Git. The root `dist/` directory is ignored. The tracked [website/dist/](../website/dist/) directory contains public site files. Its generated `sample.html` is ignored and rebuilt during [website verification](../.github/workflows/website.yml).
