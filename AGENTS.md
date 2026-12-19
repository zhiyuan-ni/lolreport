# AramReport

Use English for all code and artifacts in this project. This includes identifiers,
comments, tests, documentation, prompts, errors, logs, reports, generated file
names, and release packages.

## Publishing completed updates

The owner can opt in per checkout with `git config --local lolreport.autoPush true`.
Check `git config --local --bool --get lolreport.autoPush` before finishing an
update. When it returns `true` and `origin` is `zhiyuan-ni/lolreport`, follow
this standing request unless the user gives different instructions.

- After the relevant checks pass, review the diff, commit only the requested
  changes and push the current branch to origin automatically. Keep private
  data, unrelated changes and unfinished work local. Never force-push.
- For a new desktop version on main, update the changelog, README, website
  links and screenshots. Run `tools/package-windows.ps1` on the release commit.
  Push the matching annotated version tag, upload the Windows ZIP and its
  SHA-256 file to a draft GitHub Release, verify both digests, then publish
  it as latest and push main. Keep previous releases intact.
- Verify the remote commit, public downloads and any triggered Pages deployment.
  Report failed checks or incomplete publication. Skip release creation when
  the desktop version is unchanged.
