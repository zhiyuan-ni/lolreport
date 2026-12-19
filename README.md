# LOLReport

Turn your League of Legends match history into an interactive year in review. Revisit your first pentakill, find your most frequent duo partner and see how your champion pool changed. Saved reports open offline in your browser.

**[Official website](https://lolreport.pro/)** · **[Download for Windows x64](https://github.com/zhiyuan-ni/lolreport/releases/download/v0.61.0/LOLReport-0.61.0-Windows-x64.zip)** · [v0.61.0 release notes](https://github.com/zhiyuan-ni/lolreport/releases/tag/v0.61.0) · [SHA-256 checksum](https://github.com/zhiyuan-ni/lolreport/releases/download/v0.61.0/LOLReport-0.61.0-Windows-x64.zip.sha256)

Windows 10 and 11 x64 · English and Simplified Chinese · EUW and EUNE

[Quick start](#quick-start) · [Report tour](#report-tour) · [Sharing](#sharing) · [Build from source](#build-from-source) · [Version history](CHANGELOG.md)

![The opening of a sample year story with 96 games across four modes and Jayce on the cover](website/dist/assets/story.jpg)

## Quick start

Extract the ZIP to a writable folder and open **LOLReport.exe**.

> [!NOTE]
> **First run on Windows**
>
> We do not have a code signing certificate, so **LOLReport.exe** is unsigned. If Microsoft Defender SmartScreen shows **Windows protected your PC**, first confirm that the ZIP came from [our GitHub Releases](https://github.com/zhiyuan-ni/lolreport/releases).
>
> Select **More info**, check that the app is **LOLReport.exe**, then select **Run anyway**.

**Try it without signing in.** Choose **Explore sample** to open the fictional season shown here. Its 96 games stay separate from your history. Returning users can find it under **Settings → About**.

### Create your first report

> [!IMPORTANT]
> **1. Open the League of Legends client, sign in on EUW or EUNE and stay in the lobby until the scan finishes.**

2. In [Report center](website/dist/assets/center.jpg), choose **Check League** if prompted, then **Start scan**. Stay on the same account until the scan finishes.
3. Choose **Open report** to read it in the same window. Use the arrow at the top left or press **Esc** to return to the report center. **Open folder** takes you to the saved HTML file.

Next time, use **Update matches** to add games or [Year archive](website/dist/assets/archive.jpg) to open a saved year offline.

**Recent recap** in 0.61.0 opens from the latest year in **Report center** or from **Manage data**. Choose **View recap** to see the games you just added. Select a result or personal best to open the match behind it. Until your first update with new games, the recap shows up to 10 of your latest saved matches.

English is the default. Press **Ctrl + ,** to change the app language. New reports follow it unless you choose a different language under **Settings → Reports**.

## Report tour

Read **Highlights** for a short story or **Full report** for every available chapter. Switch from **All modes** to a single mode to see how your story, rankings and awards change.

| Year story | Shared memories |
| :---: | :---: |
| ![Jinx pentakill with the date, scoreline and item build](website/dist/assets/pentas.jpg) | ![Monthly chart of games played with two friends](website/dist/assets/friends.jpg) |
| In the sample, see what Jinx built for the October 5 pentakill. | See when you teamed up and which champions you picked together. |
| **My data** | **Hall of Honors** |
| ![Monthly results and most-played champions](website/dist/assets/data.jpg) | ![A medal alongside the player's trophies and champion cards](website/dist/assets/honors.jpg) |
| Trace a spike in win rate back to the matches behind it. | Replay the annual awards or open a medal to see how you earned it. |

- **Year timeline** brings together first wins, busy months and returns after a break. Open **Champion memoirs** to follow a single champion's records and streaks.
- **Compare years** shows how your picks and performance changed. Compare two full years or the same month in each.
- **Music and sound effects** have separate controls. Champion illustrations come with the app. Animated champions and spell effects require an [optional 3D library](docs/technical-reference.md#export-rigged-champion-glbs) from your local game installation.

## Match coverage

LOLReport verifies that you played each match. [Supported queues](annual/assets/modes.json) include Ranked, Normal, ARAM, ARAM Mayhem, Arena, Clash, URF and Brawl. **Custom games**, tutorials, Practice Tool and Teamfight Tactics are excluded from reports and statistics.

Live EUNE access remains unverified. Riot may return only part of a year's history. Scan regularly to keep older games in your local archive. For missing matches, check `summary.txt` in the scan folder and the [coverage guide](docs/technical-reference.md#coverage-limits).

## Sharing

**Open report** always opens a private copy that can contain player names. The eye button only hides them on screen.

| What to share | How to export it |
| --- | --- |
| A poster | In **Year posters**, choose a design and select **Save anonymous PNG**. It omits player names and individual match dates. |
| A recent session or record | In **Recent recap**, select **Share recap** or the poster icon beside a record. Save the anonymous PNG and keep the original HTML private. |
| Specific modes | In [Build report](website/dist/assets/modes.jpg), choose a year and modes. Select **Continue**, choose [Anonymous](website/dist/assets/share.jpg), then **Build and open**. |
| The whole year | Select **Export anonymous HTML** in the yearly report. It includes every mode in that report, even when viewing just one. |

Posters, champion cards and showcase prints include two QR codes. They open the [LOLReport website](https://lolreport.pro/) and [GitHub repository](https://github.com/zhiyuan-ni/lolreport). The codes contain only public links. In a shared HTML report, find both links at the bottom of the overview or select **Get LOLReport** on the final story page.

Anonymous HTML removes names, account and match IDs, region and exact start minutes. It keeps dates, hours, champions, builds, results and connections between players. People who know your games may still recognize you.

## Local data and upgrades

Scans use the signed-in League client and Riot's European match history service. LOLReport stores each profile in a separate local database. Use [Manage data](website/dist/assets/manage.jpg) to import earlier exports, restore backups or preview which cached files you can remove.

- **Back up your history.** Choose **Create backup** and store the ZIP on a separate drive. Backups are unencrypted and may contain names. Keep private reports, backups and caches off public sites.
- **Upgrade** with the app closed. Replace `LOLReport.exe`, `QuickScan.cmd` and `History.cmd` together. Keep `private-cache/`, `reports/`, `backups/`, `LOLReport.settings.json` and any `assets-cache/` folder in place.
- **Read offline** with `History.cmd` or `.\LOLReport.exe -mode center -offline`. Keep yearly HTML files together so comparison links work.

## Build from source

Use Go 1.24 or later on Windows x64. Run these commands in PowerShell from the repository root.

```powershell
go mod download
go mod verify
go test ./...
go vet ./...
go build -buildvcs=false -trimpath -ldflags="-s -w" -o LOLReport.exe .
```

The executable embeds SQLite and the viewer. To run the optional JavaScript tests, use `node --test annual/features.test.cjs annual/score.test.cjs`.

## Project guide

See the [project structure](docs/project-structure.md) for the source layout, how the desktop app generates HTML and where local data lives.

| Area | Contents |
| --- | --- |
| [Desktop app](desktop/) and [report center](desktop/center/) | League connection, scan controls, settings, local history and backups |
| [Report generator](annual/) and [viewer](annual/viewer/) | Stories, analysis, offline sample and exports |
| [Browser tests](tests/) | Desktop workflows and interactive reports |
| [Asset tools](tools/) | Optional champion models, animation and spell effects |
| [Website](website/README.md) | Local preview, screenshot capture and deployment settings |
| [Technical reference](docs/technical-reference.md) | Commands, diagnostics, report files, build checks and asset credits |
| [Version history](CHANGELOG.md) | Archived feature notes and instructions by release |

[Report a bug](https://github.com/zhiyuan-ni/lolreport/issues) with your app and Windows versions, steps to reproduce and the error message. Remove personal details before posting.

LOLReport is an independent project. Riot Games does not endorse or sponsor it. See [artwork, data and acknowledgments](docs/technical-reference.md#artwork-and-data).
