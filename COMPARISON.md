# EU history comparison

## 0.4.0 authorization and pagination

The [LoL-DIY-Programs session code](https://github.com/WordlessMeteor/LoL-DIY-Programs/blob/8b184d5967e6d38a6f1144543034c19fc698f2a4/src/utils/webRequest.py#L204-L230) uses the access token from the local client's entitlements response. [Mayhem Tracker](https://github.com/Yhprum/mayhem-tracker/blob/06b7f7126e26b991f66508e7b3da40854c207256/src/main/lcu.ts#L302-L320) independently describes a 403 with League session authorization. These are community implementations. Riot describes the [League Client API](https://developer.riotgames.com/docs/lol#league-client-api) as unsupported for third-party use.

AramProbe 0.4.0 uses the signed-in player's client access token for SGP. Both the initial load and any session recheck require matching account evidence. Account conflicts, an unrecognized configured route, or missing authorization stop the request locally. A refusal never triggers a switch to another host or credential type.

| Area | LoL-DIY-Programs | AramProbe 0.4.0 |
| --- | --- | --- |
| Region | [Server table](https://github.com/WordlessMeteor/LoL-DIY-Programs/blob/8b184d5967e6d38a6f1144543034c19fc698f2a4/src/core/config/servers.py#L111-L112) lists the same default host for EUW1 and EUN1. The session also consults live client settings. | Keeps the 0.2.0 regional configuration and EU host validation. |
| Lists | [History module](https://github.com/WordlessMeteor/LoL-DIY-Programs/blob/8b184d5967e6d38a6f1144543034c19fc698f2a4/src/core/dataframes/matchHistory.py#L130-L240) supports ID lists and batch summaries with tags. | Keeps the one-ID preflight and unfiltered 100-ID pages. The preflight never contributes to counts. |
| Depth | [Constants](https://github.com/WordlessMeteor/LoL-DIY-Programs/blob/8b184d5967e6d38a6f1144543034c19fc698f2a4/src/core/config/const.py#L1-L4) assume a 1,000-match window and 200 per batch. | Stops on observed pagination results, with the existing safety limit. No hardcoded stop at 1,000. |
| Match data | [Match Traversor](https://github.com/WordlessMeteor/LoL-DIY-Programs/blob/8b184d5967e6d38a6f1144543034c19fc698f2a4/Customized%20Program%2010%20-%20Match%20Traversor.py#L836-L922) includes queue 2400 and six augment slots. | Checks each detail through the LCU, reuses the per-account cache and requires queue 2400. Only the current player's history is queried. |

The [reference README](https://github.com/WordlessMeteor/LoL-DIY-Programs#readme) limits use to study and personal entertainment. AramProbe uses its own Go implementation with no Python code or dependencies from that repository.

On EUW1 the preflight and first full page returned HTTP 200. Ten pages supplied 1,000 unique current-platform IDs. Page 11 was empty. The successful run used the same configured host, request path and pagination as 0.2.0. The authorization change is the leading explanation. The two scans ran at different times and the original response category was broad, so the exact server-side reason remains unconfirmed.

## Windows follow-up

After a full League sign-out and sign-in, AramProbe 0.2.0 on EUW1 selected the configured European host. The request for one ID returned HTTP 403 before the first page. Local session hints were match and current. The probe stopped after one refusal. Version 0.2.0 grouped generic forbidden and access denied messages together. The underlying reason remains unknown.

AramProbe 0.3.0 separates refusal labels and gives explicit refusals priority over session hints. Mode 4 uses local game logs and LCU details independently of SGP. On the same Windows installation, logs added 23 confirmed Mayhem matches to the 14 from the recent list. This result measures local recovery only.

The EUW1 report from AramProbe 0.1 showed HTTP 403 before any successful SGP page. The client supplied the session string and the history request received an HTTP response. The scan had no saved regional host. The old report contains no response category. It cannot establish the reason for the refusal.

## Earlier implementation review

| Step | MayhemStatsTracker | AramProbe 0.1 | AramProbe 0.2.0 |
| --- | --- | --- | --- |
| Account | Current League player and session | Same source, read for every page | Same source, account check before each page, session retained for this scan |
| Region | Region hint, multiple geographic candidates and a persisted host | Fixed EU host, no host cache | One known European host selected from the current region's client configuration or the EU default |
| First request | One ID during host selection on a cache miss | 100 IDs | One ID before the first page, excluded from counts |
| Pagination | Start at zero, 100 IDs per page, AND filter, 200 pages at most | Same | Same |
| HTTP | Electron fetch with session authorization | Go HTTP client with session authorization | Go HTTP client with JSON Accept header and an explicit AramProbe version |
| Session failure | On a paging authentication error, read the session again, select a host again and restart the walk once | Stop and report the HTTP status | Recheck once on a possible session failure. Retry the same offset only with an updated session. Honor explicit denials |
| Diagnostics | Host attempts, account comparison and a short server message | Status only | Request stage, route source, local account and expiry hints, status and fixed response category |
| Match details | Read through the LCU after listing IDs | Same, restricted to the current EU platform and queue 2400 | Same as 0.1 |

The reference can stop on a known page after a completed scan. AramProbe measures the full visible list on every run. Detail caching and queue filtering occur after ID retrieval. Neither can explain the initial 403.

## Test interpretation

Compare the preflight and first full page in summary.json. An HTTP 200 on the preflight alone does not demonstrate historical coverage. Check SGP.Pages, SGP.UniqueIDs, SGPExtraMayhem, EarliestUTC, Failed and Pending. A generic 403 may still leave the underlying cause unknown.

## Sources

- [Reference history implementation](https://github.com/MyNamesEMurray/MayhemStatsTracker/blob/main/src/main/lcu.ts#L149-L475), reviewed Git blob 56e22361ba25b7fd01f843ae1a8162e342672be5
- [Reference changelog](https://github.com/MyNamesEMurray/MayhemStatsTracker/blob/main/CHANGELOG.md), versions 2.10.2 and 2.10.3
- [Riot League Client API support scope](https://developer.riotgames.com/docs/lol#league-client-api)
