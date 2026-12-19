# LOLReport 0.58.0 for Windows

## Open your annual report

1. Extract the ZIP to a writable Windows 10 or 11 x64 folder. Keep `LOLReport.exe` next to your existing `private-cache`, `reports`, `backups` and optional `assets-cache` directories when upgrading.
2. Double-click `LOLReport.exe`. The report center checks the local League client and lists available profiles. When several profiles are available without a signed-in account, select one yourself.
3. For a first scan, sign in to League on EUW or EUNE, enter the lobby, choose **Check League** and then **Start scan**. Stay on that account. For an existing profile choose **Update matches** when signed in or open saved years offline.
4. Choose **Open report**. The report opens in the default browser. Select **Year archive** for older years or **Profiles** to change accounts.

If you are upgrading from AramReport, launch **LOLReport.exe** and update any shortcuts. Replace the two CMD files together with the executable. New yearly files use the LOLReport prefix. Keep older files together so their existing cross-year links still work. Database, cache, backup and browser preference formats remain compatible. Older HTML retains its original interface.

### Desktop settings in 0.58.0

The app starts in English on first launch and preserves saved language choices. Select **Settings** or press **Ctrl + ,** in the center to change the language. The close button and Escape return to the previous view.

- **General** sets the interface language, first page, local 3D stage and whether to detect League on launch. A manual start still loads saved profiles. Choose **Check League** to connect. The `-offline` option takes precedence and keeps League detection off throughout the session.
- **Reports** selects the language for new yearly reports and new custom reports. The default follows the interface. Reading length and privacy apply to new custom reports only. Existing drafts retain their choices. **Open report** always opens the private yearly overview.
- **Window** sets the next launch to Compact, Standard, Wide or the default browser. Desktop sizes are limited to the work area. The actual size can depend on browser window restoration. Toggle full screen for the current session when available.
- **About** shows the version, connection status, a manual check and the sample report.

Preferences are shared by users of this portable folder. They are saved to `LOLReport.settings.json` beside the executable or in the selected `-out` folder. This file contains display and startup options only. **Restore defaults** resets those choices and leaves archives, backups and generated reports untouched. An unreadable settings file switches startup to manual detection until you save valid preferences.

### First visit in 0.55.0

The welcome screen follows your first connection, scan and report. Check the message below the artwork if the client is missing, still signing in, unavailable, slow or using an unsupported region. Switch between English and Chinese from this screen. The center never starts a scan on its own. Existing profiles with saved years open directly on the dashboard.

Choose **Explore sample** to open a fictional season in the regular viewer, even in offline mode. It uses 96 simulated matches across four modes and two fictional teammate references. A new temporary HTML file opens in your browser. The center removes its samples on normal shutdown. No sample enters your profile, backups or reports directory. The same action is available in **Settings**.

Choose **Restore backup** to review a trusted ZIP in **Manage data**. This option also works before your first scan.

### Build a report in 0.53.0

Choose **Build report** in the sidebar, **Customize** on the home screen or **Build** on a year in the archive. **Open report** still opens the usual private overview with links to other years.

1. Pick a year and select one or more game modes. The preview updates the number of matches, win rate and illustration. A dash means no selected match has a known result.
2. Choose **Highlights** or **Full report**, select **Private** or **Anonymous** and set the report language. The reading length sets the opening story. You can switch lengths in the finished report.
3. Choose **Build and open**. Use **Open folder** to find the single HTML file under `reports/LOLReport-<year>-<unique number>/`. Each build has its own folder.

The file contains only the chosen year and modes. Rankings, social links and stories use the selected matches. No sibling report or raw CSV is saved beside it. The private edition may include names, minute-level timestamps and links to the optional local model library. The anonymous edition removes names, region, minutes and local links. It still includes dates, hours, individual match details and anonymous social references. Review it before sharing.

### Manage data in 0.52.0

Open **Manage data** from the report center. The date range and match count cover all years for the selected profile. The storage chart includes the history database, numeric match detail files and local backup ZIPs. Reports and optional champion assets are outside this total.

- **Sync new matches** checks the signed-in League account, reuses available records and requests missing details. You can cancel during collection. If the client is offline, sign in and choose **Check League**. Offline mode can refresh local files without connecting.
- **Import history** accepts `summary.json` and `players.csv` selected together from one private export, plus `challenges.csv` when available. You can also preview a timestamped export from **Previous exports**. This list covers the selected region. At least one personal match must overlap the current database and all overlaps must agree. Run an initial scan or restore a backup first.
- **Create backup** saves a private ZIP in `backups`. It includes the local profile key, all archived years, custom exclusions and the verified social snapshot when available. The file is unencrypted and may contain display names. Keep a copy on a separate drive. Reports, model assets, client credentials and rebuildable caches are excluded.
- **Restore from file** accepts a trusted LOLReport backup. You can also select a local ZIP from **Backup & restore**. On a new installation, open **Manage data** before scanning to recover your profile. The app verifies the backup format, checksum and target profile. Existing matches stay in place and missing data can be filled. Existing social memories take priority. Recovery never replaces a damaged database.
- **Clean cache** previews the file count and space saved. Only duplicate numeric detail files verified against the archive are eligible. Files with additional or different information stay on disk.

Review the impact before confirming an import, restore or cleanup. If the local source or target changes, start a new preview. Selected files are processed by the loopback helper. The combined upload limit is 128 MiB. A backup can contain up to 256 MiB of uncompressed history.

### Report center in 0.51.0

- Select one of the most played champions to preview their illustration and local idle animation. Settings controls the center language and 3D stage. Illustration mode works without any model downloads.
- The profile code identifies a local archive. No summoner names are required. The date on the home screen is the last recorded game in that year. Report cards show the selected year's personal matches across all eligible queues. Custom games are excluded.
- Scans reuse cached details. Follow the match list, detail counts and additions, or cancel during collection and retry. A separate account check prevents syncing a different signed-in player to the chosen archive. The first run may upgrade older records.
- Opening a year rebuilds a private local snapshot with sibling reports for comparisons. Unchanged files created in this session can be reused after verification. The center never opens an arbitrary HTML file found on disk.
- **QuickScan.cmd** runs the previous one-click scan and opens the newest report. **History.cmd** opens saved history without contacting League. Both use the same local files as the center.

The unsigned executable starts a short-lived service on a random loopback port and opens a standalone Microsoft Edge or Chrome app window when available. It falls back to the default browser. Close all center windows to stop the service after a short delay. Reopen the executable for a new session. The generated private HTML works independently, including offline. Keep the private files and the local session address to yourself.

Use `LOLReport.exe -mode center -offline` to skip League detection. Add `-dir` to specify a custom League installation for an online center. With `-mode center -no-window`, the application prints a temporary local address and prints generated report paths instead of launching windows.

### My data 2.0 in 0.50.0

Open **My data** to explore the selected year and mode. Choose a month or the latest 20, 50 or 100 games when available. Choose a queue, champion or result to narrow the selection. Recent windows start with the latest games in the current mode. Other filters apply inside that window.

- Select a month on the chart to see its seven-day groups. Select a group to inspect the matches behind the chosen metric. Move the pointer or focus a point to read its value. Recent groups count backwards from the newest match at position 1.
- The ring shows wins, losses and any unknown results. Win rate uses games with a recorded result. KDA uses complete scorelines. Missing values leave gaps on the chart. Arena selections with placements also show average place.
- Pick a frequent champion to see their equipment. Use the filter icon next to a ranking to combine a champion, item and augment. Select an item or augment above the results to remove it. Select **Reset** to clear all filters.
- Open **Activity** for the selected dates and start times. The monthly selector keeps the other months available when you choose one month. Select a day, time band, ranking row or metric to inspect matching records.
- Choose **Performance analysis** for the current selection. Combat rates there keep their five-minute minimum. In **Match history**, sort matches or open the chart icon on a row to analyze just that game.

Filters stay in memory while switching tabs and languages. A reload or a change of mode or year clears them. The annual overview, story, collections and anonymous export retain the full report. Rebuild an older HTML from its export folder to use the new dashboard.

### Music and sound 2.0 in 0.49.0

Open the speaker on the overview, in **My data**, during the intro, in the story or at the ceremony. Press **Play music**. Music and effects both start off for a new listener. Each has a switch and volume slider.

**Follow chapters** starts with the mode's original theme. A letter brings in glass bells. **Side by Side** passes the tune between the left and right channels for memories with friends. **Breakthrough** adds a drum line to personal records. **Laurels** brings in brass at the ceremony. **Afterglow** takes the final card back to piano. The music follows the current page in either edition and keeps the beat across changes.

Use the track list or the previous and next buttons to keep a track through page turns. Select **Follow chapters** again to restore automatic changes. Pausing remembers your place in the current report. The browser remembers the track choice and volume settings locally when storage is available.

Turn on **Effects** to try Page, Digit, Medal, Spell and Award. A 3D cast triggers the spell sound as it lands. The music briefly softens for these impacts and award chimes. All sounds are original and generated offline. No local models are required for music, and the anonymous copy includes the same player without your personal preferences.

### 3D stage 2.0 in 0.48.0

Open a private recap with the local champion library enabled. The stage changes as you turn the pages. A spell lights up the arch on a pentakill page. Two champions share one platform in a paired memory. Award winners appear in gold, and the clock returns for the time chapter. The camera fits the space above each caption or match card.

Choose **3D preview** on the overview or a champion page. Try **Dawn**, **Dusk**, **Flare**, **Gold** or **Moonlight**. Drag across the portrait to turn it, even while paused. The arrow keys turn it by 15 degrees. Double-click or press **Enter** to center it. **Full body**, **Close-up** and **Orbit** change the camera. The light and angle reset when you close the preview.

Use **Motion** to stop automatic movement and **3D backgrounds** to return to illustrations. The local library remains optional and separate from the ZIP. A browser without WebGL 2 and a shared anonymous report use artwork for the chapter backgrounds.

### Year story 2.0 in 0.47.0

Choose **Highlights** or **Full report** on the overview. Your opening and chapter order follow your games in the selected mode. A year with friends can bring shared memories forward. Frequent augment picks can bring experiments forward. A short run keeps a short opening. The letter can take you back to a later game on your opening champion.

**Highlights** gives a match one place among your personal records. When your first pentakill also sets a damage record, open **Contents** on that page to find the damage page in **Full report**. Switch back to **Highlights** to return to the pentakill. The same link can connect your signature champion to their appearances across modes.

Press **C** or choose **Contents** to pause playback and browse the illustrated chapters. Select a chapter to see its pages. Dated personal records follow the order you played them. On the final card you can open your first and latest games. When you return to the overview, each edition keeps its place until you reload, change modes or open another year.

### Annual overview 2.0 in 0.46.0

Open **Overview** to see a landscape, a champion and a greeting drawn from the selected year and mode. Select a portrait to change the cover, its text and the linked memoir. A headline about a specific champion keeps that champion on stage. The optional local model library supplies the idle animation. You can turn off 3D or motion independently.

**Highlights** starts the shorter story. **Full report** opens the complete edition. Under these buttons, select a diamond to browse up to three highlights. Choose the caption to open the matches, a duo recap, a mode comparison, performance analysis or an available year comparison. The selection can vary from a first match to a record, a ranked streak, an Arena finish or a champion played in several modes.

Below the statistics, the four illustrated sections show results before you open them.

- **Year journey** opens the awards show, play style, annual letter and intro replay.
- **Memories** links to champion memoirs, the timeline, match memories and shared memories when available.
- **Honors** leads to the showcase, records, medal progress and champion cards.
- **My data** links to analysis and the explorer. Mode and year comparisons appear when the source has those choices.

In All modes, a mode with at least 80% of ten or more games can set the scenery. The headline totals still include every eligible mode. The name of a mode-specific highlight identifies its scope. Switch modes from the header to change the entire report. Player names stay off the overview. Anonymous copies work offline with embedded artwork and omit comparisons with other years.

### Hall of Honors in 0.45.0

Select the crest on the cover or **Hall of Honors** in **My data**. The gallery follows your year and game mode. Switch modes from its header to keep browsing the same category.

- **Showcase** has four spaces. The report recommends a mix of honors based on your games. Choose **Display** on any earned item to add it. When all spaces are full, choose an item to replace. Use **Remove** to leave a space empty or **Restore picks** to return to the recommendations.
- **Medals** shows the rules and progress for 16 achievements. **Closest first** ranks unfinished goals with measurable progress. Choose **Milestone match** to open the game that first met the rule. For example, Penta collector points to the tenth different champion with a pentakill. The best streak or busiest day can occur later.
- **Trophies** lets you select a co-winner, see the matches for that winner or replay the award. **Records** includes the games behind each result, including ties.
- **Cards** lists the champions you played. Search by name or number and filter by level. Levels start at 1, 5, 10, 25 and 50 games. Select **Open card** to see both sides of the champion card or download it.

Use Left, Right, Home and End to browse. Escape returns from a match, award or card to your exhibit. **Showcase print** saves the displayed items in a 1080 × 1350 PNG with the year and mode. The print omits player names, account identifiers and match dates.

Private reports save display choices in the current browser when local storage is available. Each report path, year and mode has its own choices. Moving the file or changing browsers can reset the selection. Anonymous HTML opens with the recommended picks and keeps edits only until the page reloads. The print reflects your current choices in either version.

### Comparing years in 0.44.0

Open **History.cmd** or regenerate a saved export without specifying a year. When the same profile has games in at least two years, **Compare years** appears on the cover, in the year picker and in My data. Choose any two available years. The earlier year is blue and the later year is gold. You can compare the full years, a single month or the same January-to-month interval. Choosing a month in the chart filters all five views. Choose it again to return to full years.

- **Overview** compares monthly match counts, active days, time played, champion variety and win rate. Each side shows a favorite champion from that selection. A tie shows the number of joint leaders. When three or more years are available, the **All years** table follows the same filters and links to each annual report. When local 3D models are available, select the other portrait to move the live model.
- **Performance** compares known results, KDA and per-minute rates with the match count for each metric. The Arena filter also shows average placement. Changes in rates use percentage points. Missing samples show a dash.
- **Champions** lets you focus on picks shared between years or found in just one. **Habits** shows mode, time-of-day and weekday shares.
- **Friends** appears when the export records allied friends. The comparison uses contacts from that export. Names may be hidden. A group counts once in the proportion of games with friends. Only games with usable rosters contribute to this proportion.

Choose a value to see the matches behind it. Keep the generated year files together so you can open another year's evidence and return to the comparison. Each private report includes comparison statistics and can contain friend names from other years. **Export anonymous HTML** keeps only the open report year. To create a separate private report for one year, use `-year YYYY`.

### Performance analysis in 0.43.0

Open **Performance analysis** on the overview or select the chart in **My data**. The mode picker in the analysis header switches the whole report and returns to the same analysis tab. Each view uses the selected year and mode, including the combined view.

- **Trends** shows one point per full rolling window. Pick a metric, a champion and a window size. The default is 20 games when there are at least 40 eligible matches. Smaller samples get shorter windows. Drag the marker or use Left, Right, Home and End. The dates along the chart mark window ends in match order. Select Low, High or Latest to jump. The dashed line shows the full sample for that metric and champion. The change beside the selected result compares it with the preceding window of the same size, with no games in common. Select the comparison to see those earlier games.
- **Consistency** lists the median and middle 50% of each champion's individual performances. Relative spread divides the distance between the 25th and 75th percentiles by the median. Smaller percentages indicate less variation around the median. A spread requires five eligible games and a positive median. Choose a minimum game count or sort by games or median. Select **Trends** beside a champion to follow that champion's games.
- **Play times** groups matches by four-hour start times in Berlin or by weekday, Monday first. Each column includes a sample size. Stripes identify performance samples with fewer than five matches. The initial selection uses the largest sample.
- **Progress** compares equal numbers of matches at the beginning and end of the history. By default the two groups are as large as possible without overlap. With an odd number of games, the middle game is outside both groups. Each value shows its own sample size and opens those games. Changes in win rate use percentage points. For Arena placement, a lower number is better.

Win rate uses known outcomes. KDA and per-minute metrics use matches of at least five minutes with the required fields. Per-minute figures divide total output by total minutes. KDA divides total kills and assists by at least one death. Arena adds average finishing place from recorded positive placements. Champion counts are distinct within each window. A single eligible game opens as a match summary.

Select **View matches** to inspect the selected sample, or select the featured champion to open their memoir. The anonymous HTML retains the same analysis with hour-only times and embedded art. No extra scan or database upgrade is required.

### Match memories in 0.42.0

Open **Match memories** from the overview or Match history in My data with filters cleared. Choose a cover or use **Surprise me** within a category. Each cover uses matches from the active year and mode. Change modes to see a different selection.

- **Time** brings back the longest night by total game time, your last game of the night when it started between 04:00 and 04:59, and your busiest days. A night groups starts from 18:00 through 04:59 the next day in Berlin. The longest night requires at least two matches with a duration recorded for every game. Time between games is excluded. Tied peaks are available separately.
- **Champions** collects returns after at least 60 calendar days, champions you played once and your most recent recorded win. If you played only one game, it has a single cover of its own.
- **Encounters** finds consecutive games with the same non-friend and opponents who became teammates the next calendar day. New scans with verified rosters can recognize repeat teammates using local numbers. Older reports can still show known friends switching sides and repeated opponents. Missing rosters break consecutive encounters.

Use the menu at the top to choose another memory under the same cover. Select a match below, swipe the strip on a phone or use Left, Right, Home and End. Select the champion to open their memoir, **View match** for one result or the match count for all games in that memory. Escape returns to the covers and then to the report.

Private reports can use the installed model library. The anonymous HTML uses embedded artwork. Its encounter numbers are specific to the report and contain no player names, account keys or match IDs.

### Year timeline in 0.41.0

Open **Year timeline** on the overview. You can also start from a selected month in **Activity** or the calendar chapter of the story. The current report year and mode determine which matches appear.

- **By month** follows a month's first games, personal records, favorite champions, friends, busiest days and other highlights. The chart along the bottom shows match counts across all twelve months. Choose any played month to jump to it. A month with a single appearance still has a story.
- **Milestones** connects the first match to the most recent one. Look for first wins, new modes, champion and match milestones, streaks and returns after a gap of at least 14 calendar days. Coincident events on the same match share one entry. A period with no annual milestone gets a monthly summary.
- **Calendar** shows the recorded Berlin dates. Brighter cells represent more games. Select a day to see its results or open its matches. A gold diamond marks a day with a milestone. Select the star link beside the day summary to jump to that entry.

Select an event to see the featured champion and the matches behind it. Events spanning several dates show their range and appear at their first contributing game. Equal records keep all matching games. The champion portrait opens the full memoir in the current mode. Closing a memoir or match list returns to the selected event.

Use **Left** and **Right** for played months, **Up** and **Down** for events, **Home** and **End** for the first and last entries, and **Escape** to exit. Playback starts manually. **Autoplay** advances every 6.2 seconds and stops at the last entry, when you navigate, open evidence or hide the tab. Local models use the selected champion's actions when available. The anonymous copy keeps the timeline, uses illustrations and omits exact start minutes.

### Champion memoirs in 0.40.0

Open **Champion memoirs** on the overview or select the featured champion's name. You can also start from a played champion in the collection or from their history. Choose **Roster** to search by English name, Chinese name or champion ID. Use the portraits or the left and right arrow keys to change champions. Escape returns to the previous view.

- **Profile** shows one champion's year in the selected mode. Select a figure to inspect the matches behind it. Win rate uses known outcomes, assists use recorded assists and KDA uses complete K/D/A lines. The title and sentence reflect recorded results. A single appearance is enough. With the local model library and motion enabled, you can choose idle, cast or dance.
- **Highlights** links to all games tied for each record. Single-game combat peaks, deathless wins and win streaks require at least five minutes. Streaks follow consecutive appearances on this champion. A short game or an unknown outcome breaks the run. Arena finishes use recorded positive placements even without a match duration. This section disappears when no record qualifies.
- **Play style** compares modes when you played the champion in several. Switch the report to a specific mode for details such as Ranked form, Arena finishes, augment combinations or core builds. A single match shows individual picks. Per-minute figures use the total eligible time for each stat.
- **Timeline** shows monthly activity, your first appearance, first win, other milestones and latest appearance. Pick a month or an event for its matches.
- **Card** lets you flip and save either face as a 1080 × 1600 PNG. The five tiers start at 1, 5, 10, 25 and 50 appearances in the selected view. The card includes the champion, year, mode and aggregate results. It omits player names, contact details, dates, start times and match IDs.

The anonymous HTML retains the memoirs with static art and detailed history. Save a card to share only the figures on its selected face. Regenerate older reports to get this interface.

### Annual Awards 2.0 in 0.39.0

Open **Annual Awards** from the overview or the story’s trophy room. Select **Begin ceremony** to step through the show, or **Autoplay** to watch it through to the honors list. A shortlist shows two or three candidates in neutral order. **Reveal winner** brings the result onstage. Group awards, achievements, a lone contender and the opening-game keepsake go straight to the result.

- The active view supplies every nominee. Each champion gets one place per category. Single-game categories compare personal bests, so one champion with several strong matches cannot take every place.
- Use the arrows beside **Joint winners** to see everyone who tied, including winners beyond the three on the preview. **View award records** lets you compare the candidates, open their games and inspect all tied games for a single-game record or an Arena finish.
- Select an award in **Your honors** to revisit its result directly. The honors poster marks shared results. Opening records or changing steps by hand pauses autoplay. Leaving the tab pauses it too.
- Winners use their original dance when local 3D assets and motion are available. The standalone anonymous copy uses illustrated portraits. The trophy, frame and stage lights work offline in both versions.

### Shared memories in 0.38.0

Open **Shared memories** on the overview or in Friends & rivals. Choose a month on the chart, select a person or group to inspect the matching games, or open a **Duo recap** for the selected year and mode. The **Network** view lets you follow connections between teammates.

- **Teammates** lists current friends who played alongside you. Each game counts once in the monthly chart, even with multiple friends on the same team.
- **Groups** shows the same set of at least two allied friends appearing together in at least two games. Adding another friend creates a different group. Group history includes the recorded picks where available.
- **Opponents** brings back current friends you faced and other opponents you met at least twice. This view can appear even without a single allied friend. The percentages describe your own results.

The duo timeline combines events that occurred in one match. It can include your first game, first shared win, a pentakill, a change of mode, a milestone, a reunion following a gap of at least 14 days between recorded dates, and your most recent game. Choose any event to open the match. The anonymous duo PNG pairs real champion artwork with your shared results and start times by hour.

Aliases stay consistent when changing modes within one yearly report. Sharing the anonymous HTML still shares detailed histories. Use the poster to share only an aggregate portrait.

### Play style in 0.37.0

Open **Play style** on the overview or select the chart near the end of the story. Your title, personal mark, six dimensions and up to four tags reflect the selected year and mode. Select a tag to revisit its matches. Open **Six dimensions** to see counts and the matches behind each combat measure.

A title can reflect a favorite champion, playing with friends, a mix of modes or two strengths in the same games. For instance, a Sentinel combines Survival and Teamwork. A small history starts with Explorer. The chart leaves a gap for unavailable data and displays measured zeroes.

Choose **Style poster** to save an anonymous portrait with the same title, percentages and tags. Both PNG sizes work offline.

### Mode stories in 0.36.0

A year spent in one mode opens directly in that mode. With several modes, the overview shows your mix of games. It recognizes ties, gives extra space to a clear favorite and keeps occasional games visible. Open a mode to see its own scenery, opening, awards and musical arrangement. Music and effects stay optional.

In All modes, find the champions you played across the most modes. If the rosters never overlap, see your first recorded appearances in different modes. Select an entry in the new story panel to revisit its matches.

- Ranked shows your last 20 known results in order and compares them with up to 20 earlier results when at least five are available. Normal games highlight champion debuts.
- Arena groups recorded finishes by place and counts first places separately. Clash highlights teammates when available.
- ARAM Mayhem features augment combinations and unusual item sets. ARAM tracks assists and champion damage per minute. Brawl features damage pace and URF tracks kills per minute.
- Co-op games highlight personal records. Other queues can feature their busiest days or a breakdown by queue.

The report chooses chapters from the available records. A short history can have a shorter story. Open Full report to see all applicable chapters.

### Chapter transitions in 0.35.0

Open Highlights or Full report. Page turns follow the direction of travel. Sections use a longer sweep. The hero camera follows the chapter, with a rise on the cover, a slow push on the signature champion and a parting turn on the last card. The clock chapter adds moonlight. Pentakills and damage records trigger a cast, winning streaks start a dance, and award reveals shower the stage with gold.

On the teammate pages, the two champions come from the most frequent recorded combination with your most frequent teammate in the selected mode. This requires champion data for both players. Shared copies use illustrations.

The speaker button controls music and sound effects independently. With music on, the sweep and page cue meet on an eighth note of Homeward. Autoplay follows the beat. With music off it advances every 8.5 seconds. The motion switch skips the transitions, and the system reduced-motion setting applies by default.

### 3D portraits in 0.34.0

Open a champion in the 3D viewer to switch between full length, close-up and orbit. Pause to hold a pose. In the report, champion details use a closer view, while the story leaves room for movement. Original game clips keep playing under the new lighting. Spells light the model and leave a brief trail.

The private report can read the next champion in advance from the local library. Disabling 3D cancels this work. The anonymous copy keeps its embedded artwork without either local index.

### Local history in 0.33.0

Double-click **History.cmd** beside the executable to open your saved history without contacting League. When several years are available, choose a year on the overview. Each year has its own private HTML file and its own mode counts. Keep those files together for the year picker. The anonymous export contains only the selected year.

Each signed-in profile and region has a separate `private-cache/<profile>/history.sqlite`. On the first scan, eligible details from that profile's older JSON files seed the database. Subsequent completed scans merge new records by match ID. An older copy can fill gaps without removing recorded challenges. A match identified as custom stays excluded. The scan summary records added, updated, unchanged and total match counts.

Use these commands from the program folder.

    .\LOLReport.exe -mode history -list
    .\LOLReport.exe -mode history -open
    .\LOLReport.exe -mode history -year 2026 -open

On a shared installation, add `-profile <folder-name>` using the exact folder name under `private-cache`. The program never selects between multiple profiles on its own. Use `-out` for an installation with a different data root.

To merge an earlier personal export, run `.\LOLReport.exe -mode history -dir ".\reports\<scan-folder>" -list`. Keep the summary, player CSV and optional challenge and social files together. At least one game must match a saved self record by ID, time, queue, participant, team and champion. All overlapping self records must agree. On an older installation with one profile, the history command can use its last automatic export to initialize the database. If no matching history is available, run a signed-in scan first. The existing `-mode recap` command still renders a single export in place.

Back up both `private-cache` and `reports` with LOLReport closed. SQLite stores no display names. Offline social chapters use the indexed private social file after verifying its digest. If it is unavailable or changed, the offline report still shows the recorded games. History cannot recover games that were never collected. The local database is unencrypted and belongs with your other private files.

### Smart story in 0.32.1

Choose **Highlights** or **Full report** on the overview. The page counts update for each mode. Highlights picks a few memories for a short run and up to 21 pages for a long season. It can feature a pentakill, your strongest ARAM assist game or your best Arena finish. Full report keeps all available chapters. Both use the same matches, awards and data explorer.

Open **Contents** with the list button or **C** to switch while reading. Playback pauses. Switching editions keeps your page, follows a related highlight if available, or finds the nearest included page. You can change modes without losing your choice of reading length.

The selection runs offline in both languages and in the anonymous copy. Rebuild an existing export with `LOLReport.exe -mode recap -dir <report-folder> -open` to use the new viewer.

### Match collection in 0.32.0

Automatic and deep scans combine the recent LCU list with the current SGP ID list. The scanner fetches missing summaries in groups of up to 40 and requests an individual summary for an isolated gap. Each result must match a requested ID. A missing, conflicting or incomplete result can use an existing local record or an LCU detail request. A refusal stops further SGP requests. The LCU and logs modes remain independent of SGP.

Keep the profile cache to retain earlier matches. After a successful nonempty deep listing, the program includes eligible, dated matches from the same platform and account that have left the visible list. It can upgrade a saved match using its known ID. An unavailable upgrade leaves the old record usable. This does not discover unknown historical IDs. Rebuilding an old report with `-mode recap` still uses only that export. The `-refresh` flag refetches visible details and preserves the archive.

Repeat opponent names can be reused from the last indexed private social snapshot when its digest matches. The profile cache stores pseudonymous references only. Current friend data and fresh names take priority. Keep the report folder private.

### Report text in 0.31.3

The overview, story, data pages and posters now focus on your results. The two HTML versions omit scan warnings and calculation notes in both languages. Check `summary.txt` or `summary.json` in the scan folder for details about unavailable matches. Match selection, scores and rankings are unchanged.

### Match coverage in 0.31.2

All custom games are excluded, including multiplayer lobbies and custom Mayhem. Match counts, wins, awards, friends, leaderboards, mode selection and anonymous exports use the same filtered history. To apply this to an older export, rebuild the HTML with `LOLReport.exe -mode recap -dir <report-folder> -open`. The source CSV and historical scan summaries stay intact.

### Champion actions

The viewer now hides Lissandra's ice below the ground and frames the visible model. Vex uses her full body texture in place of the eye mask. These fixes also work with the existing 16.24 GLBs. Rebuild an older report to update its viewer. No model download or cache rebuild is needed.

The private report can play three original game animations for each of the 173 base skins in the patch 16.24 export.

- **Pentakills** feature the first champion to record one in the selected mode and year. The champion casts once, then returns to idle. Select the gold replay arrow to see it again. The record wall, medal and award evidence use the champion featured in their pentakill records.
- **Awards** show the nominated portraits before a winning champion dances on stage. The opening, honors list and awards without a champion keep the trophy.
- **Other pages** use the champion's usual idle. In **3D preview**, select **Idle**, **Cast** or **Dance** to try a move without changing the report. Selecting a move starts playback inside the preview.

Each base skin has one representative cast. Match history does not identify which ability secured a kill. The viewer slows short casts to make the movement easier to see.

With [local spell effects](#export-spell-effects), casting also plays particles from the corresponding ability. The viewer reads one effect on demand and keeps it in sync with the champion during pause and replay. Missing or incompatible files leave the animation playable. Idle and dance clips load no effects. The anonymous HTML omits the local effects and their paths.

The report adapts the textures, static meshes and emitter curves to its portrait camera. It uses animation events where available and otherwise selects an effect from the same ability slot. Timing and positions can differ from the game. Missiles travel within the portrait. The viewer simplifies beams and trails and omits game-specific shaders, target collisions and secondary systems.

### Set up automatic backgrounds

Keep the patch 16.24 export in `assets-cache/glb/16.24` beside `LOLReport.exe`. The folder needs the exporter's `report.json` and the matching `<character>_skin0.glb` files. See [Export rigged champion GLBs](#export-rigged-champion-glbs) for the local export steps.

1. Open a new report or regenerate an existing one. For example, run `.\LOLReport.exe -mode recap -dir reports\<folder> -open` with the saved folder name. Earlier HTML files keep their original viewer.
2. The first build prepares each mesh, its textures, joint weights and up to three clips. On the full 16.24 export this uses about 759 MiB under `assets-cache/idle/16.24/v2`. Subsequent reports reuse the files. Keep the folder in place relative to the private HTML. Earlier reports still use `v1`. A missing cast or dance leaves the champion idle.
3. Open the private HTML directly in Chrome or Edge. On the overview, select a portrait to change the model, caption and memoir link. **3D preview** opens the selected champion. Year story chapters, records, search results, champion details and awards follow their featured champions. Group pages can use a representative champion or their theme.
4. Use the cube button to switch between 3D backgrounds and illustrations. **Motion** pauses animation independently. Reduced motion starts on a still pose. Hidden tabs and offscreen stages stop drawing.

The viewer reads one local model at a time through a sandboxed file frame. Moving the HTML away from the cache, missing models, restricted file access or unavailable WebGL 2 can leave a page on its illustration. The report still works offline. The share action creates a standalone anonymous HTML with illustrations and the original demo viewer. It omits the game model library, its paths and your playback choices. The downloadable Windows ZIP contains the code and asset tools. Each user supplies their own game export.

### Standalone 3D preview from 0.28.1

The following demo and cover controls apply to reports without a local model index, including anonymous exports.

Select **3D preview** on the overview or open a champion in **My data** and select **3D preview** there. The overview starts with Blitzcrank when you have played him in the selected mode. Otherwise it uses the most frequent pick. The champion history entry uses the champion you opened.

- **3D** shows Blitzcrank's base skin with an original ten-second idle loop, eye lights and steam. The 16.24 mesh and texture come from a local CommunityDragon export. The 11-joint rig and motion were built in Blender for this report. Other champions use the labeled clockwork owl demo in the 3D viewer. **Artwork** displays the selected champion's illustration.
- **Use as cover** places Blitzcrank on the overview with his own match history and caption. It is available from the overview when the active mode includes a personal Blitzcrank match and its headline permits the change. **Restore cover** returns to the previous illustration. Choosing another portrait also ends the 3D cover. Changing modes or reloading resets the choice.
- Move the pointer to adjust the view. Use the preview's play and pause button or the report's **Motion** setting for the cover. The cover pauses outside the viewport, in hidden tabs and behind dialogs.
- **Open GLB** accepts a local, self-contained binary glTF 2.0 model of any size. Large models take longer to open and need more memory. Use an uncompressed model with embedded PNG, JPEG or WebP textures. An idle or standing animation plays first when available. Otherwise the viewer plays the first clip. The view fits everything the clip covers while it plays and the width it shows while turning, so a moving model stays in frame and long models such as riders stay large enough to read. Separate animation files, external resources and compressed geometry are unsupported. **Reset** restores Blitzcrank. In a demo preview, **Use demo** restores the owl.
- **View matches** opens the selected champion's history. **Back to report** and Escape close the preview. Imported files stay in memory for that preview only. File names, imported models and playback choices stay out of the anonymous copy.
- Both reports work offline. A year with a personal Blitzcrank pick includes one embedded GLB in each HTML file. The viewer loads it only when requested. Reduced motion starts the preview paused. If WebGL 2 is unavailable the report shows the champion's artwork.

### Champion artwork and overview in 0.27.0

- **Overview** pairs a highlight with its champion. Select a portrait to change the artwork and caption together. Select the champion's name to open the current mode's memoir. Choose **All matches** to inspect their games. You can choose from up to five champions. When a headline describes a specific champion's result, that champion stays on the cover.
- The **Achievements** button shows a locally rendered 3D crest and your progress. Move the pointer across the crest to tilt it, or select it to open the full collection. Touch input and reduced motion keep it still. On the combined overview, each mode card shows a frequent pick and that mode's share of your recorded matches.
- **Year story** follows the featured champion, including your first recorded pentakill, personal bests and standings. Switch between kills and damage to see the artwork change with the selected match. Search for a champion in **My data** to see their artwork in the results and match history. Awards with a champion also use their illustration.
- Static champion art covers all 173 champions in the patch 16.24 catalog. The HTML embeds the pictures needed across your modes. Group pages can use a leading champion or a mode illustration. Private and anonymous copies work offline, including the 3D crest.

### Story charts in 0.26.0

Open **Year story** from the overview. The scoreline, rankings, collections and record panels now use dark backgrounds with highlights that follow the current section.

- **Game modes** shows how the recorded matches split across modes. Each percentage beside the ring is a share of the total. The smaller text shows the match count and win rate where outcomes are known. Select a row to enter its report. With more than six modes, **Remaining modes** combines all modes after the first five and opens the full list.
- **On the clock** plots starts by Berlin hour. **Calendar** shows matches by month. Click, tap or drag across the plot to read a count and its share of the selected matches. With the chart focused, use the arrow keys to step between values or Home and End to reach the first and last values. A zero means no recorded matches in that interval.
- **Champion pool** uses the most frequent champion in the list as the full bar. Each shorter bar compares appearances with that leader. Win rates use recorded outcomes only. Select a champion to inspect matches.

### Story scenes in 0.25.0

Open **Year story** to explore the selected matches. Each of the seven sections has a distinct illustration, symbol and transition. Look for the prism in the augment or item pages, constellations in Friends & rivals and golden laurels in Personal records. Available pages and sections depend on the selected mode and recorded data.

- On wide screens, select a symbol at the bottom to jump to the first page in that section. The diamond marks the current section. **Contents** lists individual pages on all screen sizes. The gaps along the top progress bar mark section boundaries.
- Pages within a section use a short fade. Scenery pauses while a dialog is open or the tab is hidden. Use **Motion** to stop the animations, including the vertical digit rolls. The report follows your system's reduced motion setting until you choose a preference.
- Both the private report and the anonymous copy embed the chapter illustrations and transition graphics. The anonymous copy still contains match history. Review it before sharing.

### Opening sequence in 0.24.0

Open the report to see a short illustrated sunrise over the mountains. The year rolls into place one digit at a time, followed by your play style, recorded games, active days and number of champions played. These figures reflect the selected view and may cover only part of the year.

- The opening usually lasts about eight seconds and fades into Overview. Use the lower left control to pause or resume, or select **Skip intro** or press Escape to go straight to the report. The speaker opens Audio settings. Opening the settings or switching tabs pauses the animation.
- The opening plays once per tab when session storage is available. Mode changes and links to a specific section bypass it. Select **Replay intro** next to the year in Overview to see it again with the current language and mode.
- With motion off or reduced motion enabled by default, Overview opens directly. Replay shows a still version until you dismiss it. The original illustration and all animation code are included in both the private and anonymous HTML.

### Music and sound effects in 0.23.0

Select the speaker in the overview, data explorer, year story or awards ceremony. **Music** and **Sound effects** start off. Each has a separate switch and volume slider. Turn on effects and choose **Medal** to hear a medal cue.

- **Homeward** is the original 51.2-second theme for All modes. The browser prepares it locally on first use. This can take a moment. No external audio files or network requests are needed.
- Forward and backward page changes play different notes. Each visible rolling digit gets a soft tick. A group of earned medals plays one chime. Locked medals stay silent. The ceremony has separate opening, award and finale cues.
- Motion and audio have separate controls. Turning off motion skips digit sounds along with their animations. Select an earned medal to hear its cue even with motion off.
- Switching to another tab pauses audio. Returning resumes enabled audio. The report remembers your choices when browser storage is available. After reopening the file or changing modes, click or press a key to resume enabled audio.
- The anonymous HTML includes the same sound controls. Your settings stay in your browser. The report remains usable if the browser blocks audio or storage.

### Anonymous HTML in 0.22.0

Open **Overview** and select **Export anonymous HTML** below Year highlights. You can also choose **Share the full report** in the poster picker. The browser downloads `LOLReport-YYYY-anonymous.html` locally. Keep the original file private. The eye button only masks the display.

The copy opens in the current language and mode. **Every recorded mode is included**, even if you start from one mode. The recipient can switch modes, read the story, replay the ceremony, inspect match history, explore duo recaps and save posters offline.

- The export excludes player names, account and match IDs, region, scan totals and exact start minutes. It uses local friend and rival aliases with no control to reveal names. Times such as `21:xx` indicate the hour only, in Berlin time.
- The file retains match dates, hours, champions, builds, results, detailed performance and social connections. Someone who knows your games could recognize you. For less detail, share a year poster instead.

### Year posters in 0.21.0

Select **Year posters** under **Explore more** on the overview or open the poster picker from the final story chapter. Opening it from **All awards** starts on Honors. Switch the mode or language before opening the picker to change the poster content.

- **Hero** pairs your signature champion and play style with your results.
- **Honors** shows the trophy, unlocked medal count and awards for this view.
- **Stats** shows key totals, the busiest start hour in Berlin time and a monthly match chart.
- **Keepsake** uses a light background with the year, artwork, play style and three headline numbers.
- **Style** shows the personal title, six measures and selected tags in a compass design.

Select the preview to enlarge it, then select it again to return to the controls. Choose High resolution (2160 × 3200, the default) or Standard (1080 × 1600) and select **Save anonymous PNG**. The browser saves the displayed canvas locally. The file name includes the year, view, design, language and scale.

Year posters leave out player names, account identifiers, region and individual match dates even when names are visible in the report. They still show your results, which may cover only part of the year. Share the PNG and keep the original HTML private. Duo recaps retain their own separate export.

### Annual Awards in 0.20.0

Select **Annual Awards** on the overview or in the story's trophy room. Reveal each award at your own pace. Choose **View award records** to inspect the games behind a result. **All awards** opens the honors list, where you can revisit an award or replay the ceremony. The achievements gallery still includes all 16 medals and their original criteria.

Use Left and Right to move through the ceremony, Home for the opening, End for the honors list and Escape to close the top dialog. Opening the ceremony pauses story playback. Closing it keeps your place in the report. The waveform button controls motion throughout the report, including the spotlights and trophy entrance.

Each view selects up to five honors from its recorded games.

- A signature champion needs at least two appearances and a lead in games played. Tied leaders receive Roster regular. The combined view recognizes the champions who appeared in the most modes, showing those with more matches first. With no crossover, it features the most played mode.
- Individual modes can feature a Mayhem augment, ranked win streak, Arena placement, games with current friends on complete rosters, champion variety or a mode-specific performance.
- Single-game performance awards compare positive results in games lasting at least five minutes. The latest tied result takes the stage. The records list includes every tie.
- The finale can feature an earned medal from the highest unlocked tier. Ties use gallery order. A single game or a view with no eligible awards gets an opening-game keepsake.

The trophy and effects are included in the offline HTML. The ceremony does not send data anywhere. The HTML still contains private history.

### Personal stories in 0.19.0

Open the second page of the story or select **A letter from your year** under **Explore more**. The report writes a letter in the selected language using only the current mode's recorded games. The title still uses the existing time and play-style rules. The combined cover illustrates your play style with a recorded performance when available.

The letter draws on start times in Berlin, favorite champions and mode-specific details. A champion win rate needs at least ten known outcomes. A comparison with your other champions needs another ten known outcomes for those champions together. These are descriptive rates across the selected games. Tap the match at the bottom of the letter to see the underlying record.

**The turning point** appears when three or more consecutive losses lead directly to two or more wins. It shows the longest qualifying losing run, breaking ties by the number of wins and then by recency. Unknown outcomes interrupt a run. The sequence follows the visible games in your selected view and can cross dates. Missing games can change it. Select the chapter's match link to see both runs in chronological order.

Your last page looks back at the earliest and latest games in view. All text is generated locally without sending history to an external service. Hiding names on screen still leaves the original data inside the HTML.

### Motion in 0.18.2

The cover and story backgrounds move slowly. Chapters enter from the direction of travel. Each digit scrolls upward through consecutive numbers and stops before the next column starts. The headline finishes first, followed by each statistic in reading order. Decimal points, commas and percent signs stay in place. Charts grow as they come into view. Earned medals light up when revealed. Replaying a chapter never changes your results or awards.

Use the waveform button beside full screen to turn motion on or off. Turning it off immediately shows final values. Automatic page turning has a separate play button. The report follows your system's reduced motion preference until you choose a different setting. Switching back to the system setting clears the override. Your browser remembers the choice when it allows local storage. With storage blocked, the report carries the choice between modes in the URL fragment.

Motion works offline. The HTML still contains personal data even when names are hidden on screen.

### My data in 0.17.0

- Version 0.17 introduced the performance dashboard, champion rankings, activity and match history. See **My data 2.0** above for the current controls.
- Search the champion, augment and item rankings by either language or numeric ID. Choose a minimum number of games and select **Games**, **Win rate** or **KDA** to sort. Select the same column again to reverse the order. The minimum applies to appearances. Win rate uses known outcomes and KDA uses complete scorelines. Unavailable values sort last in both directions. Each pick counts once per match.
- In **Activity**, select a month and then a two-hour interval, a busy day, **Year timeline** or **View all**. These filters use the Berlin date and time at match start. The calendar always shows the entire year. Brighter squares mean more matches. Select a filled square to see that day.
- In match history, filter by outcome when more than one result category exists. Unknown results stay separate. Headline totals and frequent pairings describe the original selection. Selecting a related pick opens its own history in the current mode. **Back** restores your previous filters, pairing tab, loaded rows and scroll position. Long lists load 25 rows at a time.

### Year Story in 0.16.0

- Select **View my story** on the overview or resume from your last chapter. The story uses eight layouts for the cover and finale, key numbers, signature champion, rankings, collections, comparisons, timelines and records. Chapters depend on the matches in your selected mode.
- On the clock and calendar pages, choose a bar to see the exact number of matches, including empty hours and months. The peak is selected at first. While the chart has focus, use the arrows to change the selection or Home and End to jump to either end. Tab out of the chart to use the chapter keys again.
- Select a portrait in a collection preview to open its matches. Previews show up to 16 recorded picks from the patch list. The Mayhem augment collection keeps its own match scope in the combined report. Open the full collection to filter or find historical picks.
- On win-rate comparisons, the filled bar shows the featured result. The vertical marker shows your average for known results in the current view. On a match record, use the champion, item and augment icons to explore related games.
- Name masking only changes the display. Keep the original HTML private. Use an anonymous PNG or export a separate anonymous HTML file to share.

### Mode themes in 0.15.0

- The combined view and all 12 mode categories have distinct palettes. The mode selector, story opening, chapter accents, data charts and both anonymous cards follow the selected view. The cover uses your most played champion when the illustration is available. The mode artwork appears in the story opening and year card.
- Select a mode from Overview to see its headline. Select your personal title beside the story button to check how it was calculated. The combined view still opens with the title.
- Select a favorite augment in Mayhem or a champion in Normal, Classic or Co-op vs. AI for match details. Mayhem totals include historical augment IDs. The collection separately measures patch coverage.
- Ranked highlights the longest recorded win streak when it reaches two games. Select a queue for its games. Counts include missing outcomes, while wins and losses include only known outcomes. Arena lists recorded finishes, newest first. Select a finish to see the exact match.
- Clash shows the number of current friends on your side when the report has shared games. Only complete rosters enter this breakdown. ARAM, URF and Brawl rank assists, kills and damage to champions respectively, using games of at least five minutes with the relevant stat.
- Other modes and views without the relevant records show a queue breakdown. Unknown queues retain their numbers. All illustrations and interactions work offline.

### Navigation

- **Overview** opens first. Select the champion portrait for their matches or About my title in the combined view for the calculation.
- Read the dates alongside the region. Hours include only games with recorded durations. A partial total includes its match count. Totals below one hour use minutes and seconds. Arena shows the best known placement when available.
- Select a mode card for its report. Card percentages are shares of all recorded games in the year. Compare modes opens the mode list with win rates for known outcomes. The card gallery appears only in the combined view.
- Select a highlight for its underlying matches or duo recap. Explore more opens the available collections, lab, duo list and activity chart. The eye button masks visible names. Fullscreen is available in supported browsers.
- **Year story** opens the chapter reader. Select the Poro logo to return to Overview. **My data** holds the performance dashboard, rankings and activity tabs. Returning to the story in the same view resumes the last chapter. A mode change reloads the report and keeps the language, name masking and section when available. Use a fresh copy of the file URL without a fragment to reset these options.
- Existing HTML files keep their original layout. To use the new overview without scanning, follow Regenerate a saved report below. Make a separate copy of the input folder first if you want to keep the original HTML.

### Explore your results

- In Year story, select Contents or press C to jump to a page. The directory groups available pages into up to seven sections, marks your current position and pauses autoplay. Press Escape to return.
- Choose English or Simplified Chinese at the top. Click the arrows, select a chapter on the progress bar, use the left and right keys, scroll the wheel or swipe horizontally. The play button advances every 8.5 seconds. The final chapter opens the five year poster designs in both PNG sizes.
- Open My data to explore the full rankings. Search for champions, augments and items. Pick a month or a day. Click portraits and icons to inspect individual builds and related choices. Return to Story to resume.
- The report uses the most recent calendar year with dated self records in Europe/Berlin. It includes only confirmed games in that scan, in the modes listed under Game modes. The SGP window, unavailable details and missing self records can leave gaps. A streak is consecutive wins among the visible matches in the current view. Recent favourites cover the last represented month and up to two preceding months in the year.
- Win rates use recorded outcomes. KDA divides total kills plus assists by total deaths, with a minimum denominator of one. A top damage game requires damage to champions for every player in the match and includes ties for a positive maximum. Missing stats are omitted or shown as a dash. The story adapts to available data. Older exports can still be viewed.
- AP Ashe and AP Shaco are estimates from at least two distinct completed items in the magic item list in `annual/annual.go`. Ally and enemy totals exclude your own builds. No remaining build is automatically classified as physical. Champion classes use the first role in the patch 16.24 catalog. The most common pair uses two named augments in the same game, counted once per match. The overall pick count includes all positive augment slots. Rankings count a repeated item or augment only once per game. Unknown names fall back to IDs.
- Your personal title describes the recorded sample. It does not estimate skill or matchmaking rating.

### Game modes in 0.13.0

The recap covers ARAM Mayhem, ARAM, Ranked, Normal, Clash, Arena, Classic, URF, Brawl and Co-op vs. AI. A new public queue appears under Other modes with its number until the reference is updated. The practice tool, tutorials, Teamfight Tactics and all custom lobbies are excluded.

- The report opens on All modes when you played more than one. Select the mode button at the top, or a row in the Game modes chapter, to open the story, rankings and data of a single mode. The browser's back button returns to the previous view. A report with one mode has no selector.
- Champion rankings, streaks, records, friends and rivals are calculated separately for each view with the same sample thresholds. A mode with few games therefore shows fewer chapters.
- In All modes, the augment collection, the Augment lab, slot records and the Transmute medals use Mayhem matchmaking games only. The Arena view shows its own augments. Modes without augments offer a Build lab for items. The AP Ashe and AP Shaco chapter covers Mayhem and ARAM.
- In Arena, only players in your own sub-team count as teammates. Matches show your placement. Wins follow the client's result, which normally covers the top half of the placements.
- The first scan with this version reads the details of your older matches outside Mayhem once. Keep the client signed in until the report opens.

### Augment lab in 0.12.0

Open Contents and choose Augment lab or Transmute & tiers. The champion, augment and item rankings in My data also link to the lab. Everything works offline with an existing export.

- **Augments and pairs** let you search both languages and numeric IDs. Compare damage to champions, damage taken, assists and gold per minute. Choose Above usual or Below usual to explore the largest differences. All by games also includes small samples, unknown names and picks with incomplete stats. An unordered pair counts once per game. Games containing either member alone can serve as references for the pair.
- **Champions and builds** group your records by champion. Each build consists of two distinct items present together in your six final regular slots. Each needs a reference cost of at least 2,100 gold, excluding boots and consumables. A game can contain several pairs. The data cannot establish purchase order. Choose Compare and select two augments or two builds. Only games exclusive to each side enter its medians. A separate list shows shared games. Each side needs three valid records per metric.
- **Transmute & tiers** counts each Transmute type once per game, including Gold, Prismatic and Chaos. Any Transmute counts a game once across types. The Prismatic record counts actual final slots in games with known tiers for all recorded augments. The report cannot infer rerolls or the sequence of transformations.
- **Preferences** shows each category's share of distinct augment selections, counting an ID once per game. A pick may belong to multiple categories. The patch 16.24 display tags supply most categories. Growth includes quest, questline, economy and stat anvil tags plus Stackosaurus Rex, Tank Engine and Phenomenal Evil. Random effects covers the three Transmute types, Pandora's Box and Snowball Roulette. Select a category to inspect its picks and matches.

Each per-minute value needs at least five minutes of play and the relevant statistic. The first number is the median across valid games. To calculate the difference, subtract the median of at least three other valid games on the same champion without the selection from each eligible game's value. The displayed difference is the median of those differences. Pair and build references require two distinct eligible choices. Tier comparisons require complete tier data. Missing values stay missing. A row links to all games, eligible comparisons and the unique games used as references.

Differences need ten comparisons for individual augments across champions, five for pairs, categories and tier records, and three within one champion. Only named choices enter the directional rankings. These personal observations can reflect teammates, other picks, game length and patch changes. They cannot establish an effect or predict your next game. The lab follows [Riot's product guidance](https://developer.riotgames.com/docs/lol#game-policy_examples-of-unapproved-use-cases) and omits augment and item win rates.

### Duo recaps, awards and moments in 0.10.0

- In Friends & rivals, choose Duo recaps and select any current friend who played on your team. Search by visible nickname or local alias. The first and last games, win and loss streaks, busiest date, midnight starts and calendar entries open the corresponding games. Only games on the same side count. A missing result interrupts a streak. Games played apart are ignored.
- The champion pair list puts your pick first and orders combinations by frequency. Your best picks compares your champions with at least five recorded results alongside this friend. A tie favours a larger sample. Older reports without your friend's pick can still show your results. The separate anonymous 1080 by 1600 duo PNG shows shared totals, active days, a start-hour chart and a recorded champion pair when available. It omits display names and individual match dates.
- In Personal records, open Awards ceremony for 16 medals across Bronze, Silver, Gold and Prismatic. Goals for damage taken, gold, kills, deaths and Yuumi assists depend on the mode. All modes uses the most demanding mode you played. Views without Mayhem games replace the augment medals. Filter by status and select any medal to check its rule, progress and relevant games. Achievements use the visible year, including short games. Transmute Gold, Prismatic and Chaos count together at most once per match. A pentakill champion counts once regardless of repeat performances. These are local LOLReport achievements.
- Moments of the year links up to six single-game highlights and a winning night. Single-game highlights require five minutes of play. A winning night needs two or more consecutive wins in the same Berlin evening from 18:00 through 04:59, including short games. Ties prefer the latest example after any stated secondary criteria.

### Friends and rivals

The automatic scan reads your current League friends locally. The first upgrade reads older match details again. Leave the client signed in until the report opens. The app uses complete rosters only. In Co-op vs. AI, the bots are skipped. A missing friend list or incomplete roster cannot establish that you played alone. A current friendship does not establish when you became friends or whether you queued together.

- Most games together ranks current friends by games alongside you. Golden duo ranks by shared win rate with at least ten known results, breaking ties by sample size. Through the losses counts known defeats together. Select a row to revisit the matching games.
- The network shows the six most frequent teammates around the selected person. Each edge between friends counts games in which both played on your side. Choose any friend from the full list to refocus, or select the number to see those shared games. The chart makes no claim about friendships between other players.
- Recurring rivals counts players who appeared on the other side at least twice in the selected year. Friends as foes includes even one encounter against a current friend. All outcomes are from your perspective.
- Friends on your team shows the share of complete rosters with no current friends on your side. Select a group size to see its games. Multiple friends in a game count separately in individual rankings and once in the group size distribution.

Use the eye button to hide display names across the private story, lists, network and duo recaps. The original HTML and social.json contain names even with this setting enabled. The anonymous HTML export and both types of PNG omit names and account identifiers.

### Collections, records and personality

- **Champion collection** shows the portion of the 173 champions in the patch 16.24 roster you played. Choose a primary role or search by English name, Chinese name or numeric ID. Choose a played champion to open their memoir and inspect the matches behind its figures.
- **Augment collection** uses the 244 entries in the patch 16.24 Mayhem list (`KIWI`). Other modes share the larger augment catalog. Historical picks outside this list appear under Other picks and count toward the year's totals. A missing entry means it was absent from the available records. Availability varies by patch and champion. Blank names fall back to IDs. Tier totals count positive augment slots. Collection frequencies count an ID once per match. Select the single-game maximum to see every game with that many filled slots.
- **Record wall** links to all matching games, including ties. Daily activity includes all recorded matches. Other records require five minutes of play and the relevant fields. Penta champions counts distinct champions with a pentakill. Deathless wins require a known win and exactly zero deaths.
- **Personality** shows six percentages. For each combat statistic, the denominator includes games of at least five minutes with that statistic. Damage, Frontline, Survival and Teamwork measure the share of games reaching the standard of their mode. Variety measures roster coverage. Activity measures active days between the first and last matches, inclusive.

  | Pace | Damage per minute | Damage taken per minute | Survival | Teamwork |
  | --- | --- | --- | --- | --- |
  | Mayhem | 2,000 | 2,000 | One death per two minutes | One assist per minute |
  | ARAM, URF, Brawl and other modes | 1,200 | 1,500 | One death per two minutes | One assist per minute |
  | Arena | 1,000 | 1,000 | One death per four minutes | Three assists per ten minutes |
  | Summoner's Rift | 600 | 900 | One death per five minutes | Three assists per ten minutes |

- Below ten matches, the title stays with Explorer. A combat axis needs ten games with the relevant measurement. The leading positive share wins ties in chart order. Combat tags require qualifying performances in at least 20% of all selected games. Paired titles require both targets in the same games across at least half the view.
- Repeated habits can supply a title. Examples include first place in Arena in at least 30% of matches, one champion or a friend on your team in at least 75%, or three or more modes with at least 20% each. Other patterns include weekend play, champion variety and a shared lead between modes. The thresholds are local to the report. There is no comparison with other players.
- Midnight requires at least 30% of starts between 00:00 and 04:59 Berlin time. Otherwise the most common start hour sets the period. If the peak hours span different periods, the title uses Free-form.

### Champion rankings and match highlights

- Heroic defeats compares the most kills and the most damage to champions in losses. A win is a win compares the fewest kills and least damage in victories. Choose a number to see the associated game, score, items and augments. Each record requires a known result and at least five minutes of play. A tie favours a known secondary statistic in the same direction, then the most recent game. These highlights do not measure contribution.
- Your nemesis shows the lowest personal win rates against enemy champions. Best teammates shows the highest personal win rates alongside allied champions. Each requires at least 20 matches with known results on that side. Each champion counts at most once per side per match. Your own picks do not count as teammates. Ranks use unrounded win rates, then larger samples, then champion ID. These associations do not establish cause.
- Can't quit this pick features your most played champions with at least 10 recorded results and a win rate strictly below 45 percent. Ties favour a lower win rate, then champion ID. Choose one to inspect your games.
- The three champion rankings support search by English name, Chinese name or champion ID and use anonymous champion totals with personal outcomes.

## Regenerate a saved report

Use a saved folder containing summary.json and players.csv. The following offline command rebuilds the year files in that folder and opens the newest one.

    .\LOLReport.exe -mode recap -dir ".\reports\YOUR-REPORT-FOLDER" -open

To replace only one year's HTML in that folder and omit the comparison, specify a year.

    .\LOLReport.exe -mode recap -dir ".\reports\YOUR-REPORT-FOLDER" -year 2026 -open

Champion illustrations are Riot Games artwork from [Data Dragon](https://developer.riotgames.com/docs/lol#data-dragon) and [CommunityDragon 16.24](https://raw.communitydragon.org/16.24/plugins/rcp-be-lol-game-data/global/default/assets/characters/). The 3D achievement crest is drawn in the browser. The opening illustration and mascot are generated artwork. Public game data and icons are packaged locally from [CommunityDragon 16.24](https://raw.communitydragon.org/16.24/plugins/rcp-be-lol-game-data/global/default/v1/) in English and Simplified Chinese. Historical item 3097 uses [patch 16.15](https://raw.communitydragon.org/16.15/plugins/rcp-be-lol-game-data/global/default/v1/items.json). Names and icons can differ from the patch played. Outfit is distributed with its SIL Open Font License in the HTML and source.

## Recover matches from local game logs

Run `LOLReport.exe -mode logs`. This mode works independently of SGP. It needs a running League client, including when you have saved logs. Only this mode reads game logs.

The probe checks the first 64 KiB of each `Logs\GameLogs\<timestamp>\<timestamp>_r3dlog.txt` under the League installation. It looks for a game ID, the current platform and the signed-in player's launch record. It skips missing or ambiguous markers and deduplicates IDs against the LCU list. It uses the LCU to verify match details. Any additional match must identify the signed-in player exactly once. Logs from other installations, removed logs and unavailable match details can leave gaps.

In summary.json, GameLogs.Files counts files opened, Skipped counts files without a usable match, UniqueIDs counts distinct matching IDs and ExtraIDs excludes IDs in the LCU list. ExtraMatches counts additional confirmed matches in recap modes and ExtraMayhem counts those in queue 2400. In this mode players.csv includes a gameLog column. A match can appear in both sources. No log text is copied to the report or cache.

## Test deep history

Run `LOLReport.exe -mode deep`. Open the latest summary.json and look for Version 0.58.0 and SGPDiagnostics. The local detail cache does not affect the SGP list request. You can leave the cache in place.

- AuthorizationSource identifies the authorization method. Version 0.4.0 uses the signed-in client's access token from the local entitlements response. The probe checks the account before making a request. Missing authorization, unconfirmed ownership or conflicting account identifiers stop the SGP scan locally. The probe never tries a different authorization method after a refusal.
- Host and RouteSource identify the European route. When system.yaml contains a recognized player platform entry for the current region, the probe uses that host. If no entry is available, it uses the EU default. It stops on an unrecognized configured address. Each run uses one European host.
- Session.Account and Session.Expiry are local hints from readable session metadata. Unknown means the hint was unavailable. The server decides whether a session is valid.
- Checks shows the one-record preflight, first full page, failures and any session retry. The preflight contributes no IDs to the totals. A refusal here occurs before the first full page. If it succeeds and the page fails, look at that page's offset, count and result.
- SessionRecheck indicates whether the local client supplied an updated session. When the account differs or the session appears expired, fully close League, sign in again and wait for the lobby before another scan.
- A generic forbidden label gives no specific reason. Access denied, insufficient permissions and insufficient scope are separate fixed labels. Any explicit refusal stops the SGP scan even when a session hint is also present. The LCU results remain available. A zero SGP count after a refusal says nothing about the length of the account history. Share only summary.json for diagnosis.

## Read the results

The probe counts matches on the current platform whose details confirm the signed-in player and a supported mode. Matches is the total and Modes lists the count per mode. Mayhem counts queue 2400 only. Identified custom lobbies are omitted from all match counts and exports. OtherQueues counts remaining records outside the recap. Page and file counts still measure the scan itself. Match times use UTC.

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

The probe stores summaries and selected match data locally. Automatic and deep modes send the signed-in player's identifier and Riot access token to the selected European Riot SGP service over HTTPS. Authorization stays in memory during the scan. The probe does not upload reports or save credentials, friend notes, raw PUUIDs or raw responses.

Match details and caches contain match IDs and dates. Each cached participant can have a profile-specific pseudonymous link to recognize repeat appearances. Names and links stay out of players.csv and summaries. The private social.json file associates matches with local display names for friends who appeared and repeat opponents. Keep it alongside summary.json and players.csv to reproduce the social chapters offline. The original HTML contains those names and encounter history but excludes match IDs, account IDs, cache links and other players' combat statistics. Keep reports and the cache private. Share only summary.json for troubleshooting.

Use your own account. Client services can change and history coverage can vary. Before distributing a player-facing service, register the product with Riot and describe the interfaces and their use.

## PowerShell options

Run the following command from the extracted program folder to select an installation directory, change the output folder and fetch fresh details.

    .\LOLReport.exe -mode deep -dir "D:\Riot Games\League of Legends" -out ".\results" -refresh

Without arguments the application opens the report center. Existing command lines with flags and no explicit mode retain automatic behavior. Use `-mode auto` for the one-click scan. It checks the recent LCU and SGP lists and opens the generated report. An available partial recap counts as a successful automatic launch. Check summary.txt for source coverage and failures. Ctrl+C saves progress without opening a browser.

Use `-mode lcu` for the recent local list, `-mode deep` for both lists and saved history, `-mode logs` for log recovery, `-mode demo` for an offline diagnostic fixture, `-mode recap` for one export or `-mode history` for the local database. Explicit scan modes generate a recap for dated personal games. Add `-open` to launch it. In diagnostic scan modes, exit code 1 includes incomplete scans and empty lists. Omit `-refresh` to reuse cached results. Records from earlier versions are upgraded on first use.

## Build and test

The optional browser logic tests run with `node --test annual/features.test.cjs annual/score.test.cjs` using Node.js built-ins. The executable and generated report work without Node.js.

To check the center, run `node tools/check_center.cjs <executable> [existing-data-root]` with Playwright and local Chrome. The test starts the local server in offline mode and simulates scan controls in the browser.

Run `node tools/check_welcome.cjs <executable>` for the real sample, simulated client states and first report. Run `node tools/check_desktop.cjs <executable>` for settings, restart persistence and window controls. Both accept an optional screenshot directory as the second argument. These checks use temporary profiles and local Chrome.

To check the annual overview offline with Playwright and local Chrome, run `node tools/check_lobby.cjs <private.html> [matching-anonymous.html]`. If the private report references a local model library, keep the library available for the model check.

To check the Hall of Honors offline with Playwright and local Chrome, run `node tools/check_vault.cjs <private.html> [matching-anonymous.html]`. The optional second file checks that the same exhibits, evidence and printed image are available in both files.

Use Go 1.24 or later. The SQLite driver and its WebAssembly runtime are pinned in go.mod and go.sum. The first build needs the Go modules in the local module cache or access to a module proxy. The executable includes SQLite and needs no separate runtime. Run these commands in the source directory on Windows x64.

    go mod download
    go mod verify
    go test ./...
    go vet ./...
    node --test annual/features.test.cjs annual/score.test.cjs
    go build -buildvcs=false -trimpath -ldflags="-s -w" -o LOLReport.exe .

The Windows amd64 build links `desktop_windows_amd64.syso` directly. After changing the version or mascot, regenerate it and the matching icon with `node desktop/resources.cjs` before building. This maintenance step needs Node, sharp and GNU windres for x86-64. The packaged source already includes the compiled resources.

The 3D preview uses three.js 0.180.0 under the MIT license. Its notice is in `annual/vendor/THREE-LICENSE.txt` and the generated HTML. Go embeds the checked-in browser bundle. Only maintainers refreshing that bundle need the following optional steps in a temporary directory with a copy of `annual/vendor/renderer.mjs`.

    npm install --no-save three@0.180.0 esbuild@0.25.10
    npx esbuild renderer.mjs --bundle --format=iife --global-name=RecapEngine --minify --legal-comments=none --outfile=renderer.min.js

Copy the output and the matching three.js license back to `annual/vendor`. Check that the generated script contains no closing script tag before embedding.

## Download champion models

`tools/cdragon_models.py` copies champion OBJ models and PNG textures from CommunityDragon into the ignored `assets-cache/cdragon/<patch>` folder. It needs Python 3.10 or later and no packages. The raw cache stays outside the release. The standalone demo uses the prebuilt Blitzcrank GLB in `annual/assets`. The automatic backgrounds use the local game export described below.

    python tools/cdragon_models.py --dry-run
    python tools/cdragon_models.py
    python tools/cdragon_models.py --champions gnar --extra-characters gnarbig

By default it pins the latest patch and downloads the base skin of every champion: one OBJ per submesh and every texture the skin uses as PNG, about 420 MiB for patch 16.24. Add `--skins all` for every released skin and `--chromas` for chromas. Files keep their game paths and existing files are skipped, so an interrupted run can be repeated. The OBJ files have positions, UVs and normals but no materials, skeleton or animation. `manifest.json` maps each OBJ to its PNG texture and marks the submeshes the game hides by default.

### Rebuild the Blitzcrank model

For the optional asset build, use Blender 5.2 and a local patch 16.24 cache with `manifest.json`, the Blitzcrank base OBJ and `steamgolem.png`. From the repository root in PowerShell, run

    & 'C:/Program Files/Blender Foundation/Blender 5.2/blender.exe' --background --factory-startup --disable-autoexec --python-exit-code 1 --python tools/build_blitzcrank.py -- output/models/0.28.1
    Copy-Item -LiteralPath output/models/0.28.1/Blitzcrank.glb -Destination annual/assets/Blitzcrank.glb

The script checks the OBJ digest because vertex order determines which parts move together. It writes an editable `.blend` with a packed texture and a GLB with the **Boiler idle** clip. Rebuild the executable and regenerate the report to use an updated GLB. The viewer adds the stage, eye lights and steam at runtime.

### Export rigged champion GLBs

`tools/lol_rig_export.py` builds one GLB per skin with the game's skeleton, skin weights, animation clips and embedded textures. CommunityDragon publishes no skeletons or clips, so the script reads the `Game/DATA/FINAL/Champions/*.wad.client` archives of a local install and converts them with [lol2gltf](https://github.com/Crauzer/lol2gltf). It writes to the ignored `assets-cache/glb/<patch>` folder with a `report.json`. These files come from your own game install. Keep them out of the repository and releases.

Set up the tools once in `assets-cache/tools`. The cdtb 1.3.0 package cannot read the bin files of patch 16.21 and later, so install CommunityDragon's GitHub master. Put `lol2gltf.exe` from its 2025-02-28 release in `lol2gltf` and unpack the .NET runtime zip from Microsoft in `dotnet`. lol2gltf targets .NET 8, and the script runs it on newer runtimes with roll-forward.

    python -m venv assets-cache/tools/venv
    assets-cache/tools/venv/Scripts/python -m pip install https://github.com/CommunityDragon/CDTB/archive/f9d6c179b919752118cc6b3111acc6283b584162.zip

Run the script with that environment's Python.

    assets-cache/tools/venv/Scripts/python tools/lol_rig_export.py --champions ahri
    assets-cache/tools/venv/Scripts/python tools/lol_rig_export.py

By default it exports the base skin of every champion with all clips. For patch 16.24 that is 173 GLBs, about 4.6 GiB, in about five minutes. Add `--skins all` for every skin. Clip names come from CommunityDragon's data for the same patch. The same animation graph names the idle loop the game plays at rest. That clip comes first in each GLB, so **Open GLB** and other viewers start on it. Clips lol2gltf cannot convert are skipped and listed in the report. Submeshes the game hides by default are removed. Texture alpha, which often holds a mask, is dropped so viewers that premultiply alpha do not draw those areas black. Vertex colors also hold shader masks rather than color, and viewers multiply them into the texture, so they are dropped too. Use `--keep-hidden`, `--keep-alpha` or `--keep-vertex-colors` to keep them. For smaller files, `--max-mib` with a size such as 32 keeps idle, run, dance, attack and spell clips first until the file fits. Existing GLBs are skipped. Add `--force` to rebuild them.

### Export spell effects

Use a local patch 16.24 installation and the Python environment above. Generate a private report once with the GLBs present so the exporter can read the selected cast in `assets-cache/idle/16.24/v2`. Run these commands from the project root.

    assets-cache/tools/venv/Scripts/python -m pip install Pillow
    assets-cache/tools/venv/Scripts/python tools/lol_vfx_export.py

The exporter reads the local champion archives without modifying them. Pass `--game "D:\Riot Games\League of Legends"` for a custom installation or `--champion Ekko` to update one champion. The 173 active files use about 55 MiB in `assets-cache/vfx/16.24/v1`. Keep the index and its files together. Rebuild with the same cache using `LOLReport.exe -mode recap -dir <report-folder> -open`. Existing HTML files retain the effects index from their last build. Keep the generated game content private.

The ZIP includes the scripts in `source/tools`. To use an existing model cache beside the extracted executable, run `source/tools/lol_vfx_export.py --cache assets-cache` with that Python environment from the directory containing the executable.

## References

- [LoL-DIY-Programs SGP session](https://github.com/WordlessMeteor/LoL-DIY-Programs/blob/8b184d5967e6d38a6f1144543034c19fc698f2a4/src/utils/webRequest.py#L204-L230)
- [LoL-DIY-Programs history requests](https://github.com/WordlessMeteor/LoL-DIY-Programs/blob/8b184d5967e6d38a6f1144543034c19fc698f2a4/src/core/dataframes/matchHistory.py#L130-L161)
- [Mayhem Tracker authorization change](https://github.com/Yhprum/mayhem-tracker/blob/06b7f7126e26b991f66508e7b3da40854c207256/src/main/lcu.ts#L302-L320)
- [Riot League Client API documentation](https://developer.riotgames.com/docs/lol#league-client-api)
- [Riot public root certificate for the local client](https://static.developer.riotgames.com/docs/lol/riotgames.pem)
- [MayhemStatsTracker history recovery notes](https://github.com/MyNamesEMurray/MayhemStatsTracker/blob/main/CHANGELOG.md)
- [MayhemStatsTracker history pagination](https://github.com/MyNamesEMurray/MayhemStatsTracker/blob/main/src/main/lcu.ts)
- [MayhemStatsTracker post-game data model](https://github.com/MyNamesEMurray/MayhemStatsTracker/blob/main/src/main/db.ts)
