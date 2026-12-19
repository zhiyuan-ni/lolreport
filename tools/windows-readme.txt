LOLReport {{VERSION}} for Windows x64
================================

Website  https://lolreport.pro/
GitHub   https://github.com/zhiyuan-ni/lolreport

Quick start
-----------

1. Extract the ZIP to a writable folder on Windows 10 or 11 x64. Open LOLReport.exe.
2. If Microsoft Defender SmartScreen shows "Windows protected your PC", follow the first-run instructions below.
3. Open the League of Legends client and sign in on EUW or EUNE. Stay in the lobby on the same account until the scan finishes.
4. Choose Check League if prompted, then Start scan.
5. Choose Open report to read your year in the current window. Use the top-left arrow or press Esc to return. If a dialog is open, Esc closes it first.
6. After returning, choose Open folder to find your saved HTML report. You can open that file offline.

First run on Windows
--------------------

We do not have a code signing certificate, so LOLReport.exe is unsigned.
If SmartScreen appears, confirm that you downloaded the ZIP from our official release at
https://github.com/zhiyuan-ni/lolreport/releases/tag/v{{VERSION}}
Select More info, check that the app is LOLReport.exe, then select Run anyway.

Recent recap
------------

Choose View recap under the latest year in Report center or in Manage data. The recap shows up to 10 saved games until an update adds newer matches. Use Update matches after playing. A scan with no new games keeps your last recap. Choose a result or personal best to open the match behind it.

Offline sample
--------------

Try Explore sample without signing in. The offline sample has 96 fictional games across four modes. Returning users can find it under Settings > About. The default language is English. Press Ctrl + , to open Settings and choose the app and report languages.

Sharing
-------

Choose Share recap for the current selection or the poster icon beside a record. Select Save anonymous PNG for the image. Posters include QR codes for the website and GitHub repository. The codes contain only public URLs.

Use Export anonymous HTML in the annual report to share the entire year. Build report lets you choose a subset of modes and the Anonymous option. A private report can include names. Hiding them on screen leaves the file unchanged. Anonymous HTML still includes dates, hours, match details and player connections. Review the report before sharing.

Upgrading and backups
---------------------

Close the app. Copy LOLReport.exe, QuickScan.cmd and History.cmd together into your current installation folder. Keep private-cache, reports, backups, LOLReport.settings.json and any assets-cache folder in place.

History.cmd opens local history offline. QuickScan.cmd starts a scan. Backups and private reports can contain player names. Keep them private.

Coverage and build
------------------

Live EUW scans have been verified. EUNE testing is ongoing. Riot may return a limited history. Custom games are excluded. The optional local 3D model library is not bundled.

SHA256.txt contains the executable checksum. The separate .zip.sha256 download covers the entire archive. This package was built from commit {{COMMIT}}. See source/README.md for build steps, source/CHANGELOG.md for earlier versions and source/docs/technical-reference.md for diagnostics. Dependency notices are in licenses and the matching source directories.

LOLReport is an independent fan project. Riot Games does not endorse or sponsor it.
