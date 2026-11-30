# Publication audit

Audit with the course audit prompt, run by Claude Code (Claude Sonnet 5.5) from the project root. The audit passes were read-only; fixes were made afterwards. The same assistant helped build the project, so this is not an independent review.

## Round 1

- **Date:** 2026-11-26
- **Commit audited:** `167f823` (`main`, before any changes)

### What was checked

- Git status, tracked and ignored files, and every file path in the history.
- Pattern search of all 6 commits for API keys, secrets, tokens, 32-character IDs and private keys. The pattern was tested against fake samples.
- Tracked text for email addresses, local user paths, personal names and fixed locations; commit email types; metadata in the image files.
- Read in full: `manifest.json`, `background.js`, `newtab.js`, `newtab.html`, `newtab.css`, `popup.html`, `popup.js`, `popup.css` and `push.command`.
- Permissions against the Chrome APIs and web addresses used; search for HTML injection and `eval`.

No secrets, email addresses or local paths were found in the files. Every declared permission and host permission is used by the code.

### Findings and decisions

| # | Type | Finding | Location | Decision and fix |
|---|---|---|---|---|
| 1 | Confirmed | No README: purpose, data collection, persistence, user interaction, learning and limitations were undocumented. | repository root | **Fixed:** added `README.md` with screenshots. |
| 2 | Confirmed | No instructions for loading the extension or configuring Spotify outside its own interface. | repository root | **Fixed:** README Setup section. |
| 3 | Confirmed | No audit record. | repository root | **Fixed:** this document. |
| 4 | Confirmed | No `.gitignore`, while `push.command` stages every file, so local files or keys could be published. | repository root | **Fixed:** added `.gitignore`. |
| 5 | Confirmed | Popup files were not referenced by the manifest or any other file. | `chrome-extension/popup.*` | **Fixed:** removed. |
| 6 | Improvement | Empty test file. | `hello.txt` | **Fixed:** removed. |
| 7 | Improvement | Helper script commits all changes and pushes straight to `main`. | `push.command` | **Accepted:** the author chose to keep it; `.gitignore` lowers the risk; noted in the README. |
| 8 | Improvement | The author's first name is the default greeting name for every user. | `chrome-extension/newtab.js` | **Accepted:** the author chose to keep it; noted in the README. |
| 9 | Improvement | No `LICENSE` file. | repository root | **Open:** the choice of license is the author's. |
| 10 | Improvement | Earlier commit messages ("test", "Update Momentum") do not describe the changes. | Git history | **Accepted:** history not rewritten; new commits are descriptive. |
| 11 | Improvement | No automated tests. | repository | **Documented:** README and walkthrough log. |
| 12 | Possible concern | Location is sent to Open-Meteo and BigDataCloud, with a fallback based on the internet address. | `chrome-extension/newtab.js` | **Documented** in the README. |
| 13 | Possible concern | Spotify tokens are stored unencrypted in extension storage; disconnecting keeps the Client ID. | `chrome-extension/newtab.js` | **Accepted:** access is limited to reading playlists; documented. |
| 14 | Possible concern | Git history contains a private relay email address. | Git history | **Accepted:** a relay address hides the real one. |
| 15 | Possible concern | The fixed surf spot may suggest where the author spends time. | `chrome-extension/newtab.js` | **Accepted:** it is a public beach. |
| 16 | Possible concern | Third-party headlines, artwork and the product name "Momentum" appear in the project. | `docs/screenshots/`, `manifest.json` | **Documented:** attribution and non-affiliation in the README; service terms not verified. |

### Checks after the fixes

On commit `beca9c5`, an automated walkthrough in headless Chrome passed all 27 checks and 3 static checks passed (see [`docs/test-log.txt`](docs/test-log.txt)). The ignore rules were checked for `.DS_Store`, `.env`, `.env.local`, key files, packed extensions and `node_modules/`.

## Round 2

- **Date:** 2026-11-26
- **Commit audited:** `0ffb817`

### What was checked

- The same prompt and all round 1 searches and checks, repeated on the updated commit (10 commits searched).
- A comparison with round 1: in `chrome-extension/`, the only change is the removal of the popup files. `push.command` is unchanged.
- `manifest.json` and `background.js` read again; the new README, `.gitignore` and test log reviewed against the code.
- README section headings and relative links, and the content of the default branch.

### Results

- No secrets, email addresses or local paths in tracked files, and no secret patterns in any commit.
- No metadata chunks found in the images, including the screenshots.
- All seven README topics are present and relative links resolve.

### Findings and decisions

| # | Type | Finding | Location | Decision and fix |
|---|---|---|---|---|
| 17 | Confirmed | The default branch does not yet contain the README or the fixes. | `main` | **Fixed:** merged with pull request #1; checked on 2026-11-30. |
| 18 | Possible concern | Data persistence did not mention that the embedded Spotify player may store its own cookies. | `README.md` | **Documented** in the README. |
| 19 | Improvement | `push.command` pushes `main` even when another branch is checked out. | `push.command` | **Documented** in the README; script unchanged. |
| 20 | Possible concern | Only Chrome 158 on macOS was tested. | `README.md` | **Documented** in the README. |

### Final check (2026-11-26)

On a fresh clone of commit `1f3cfae`, the walkthrough passed all 27 checks without console errors, and the repeated searches found no secrets. This check was not a third audit round, but it found one more issue:

| # | Type | Finding | Location | Decision and fix |
|---|---|---|---|---|
| 21 | Confirmed | The repository is private: without logging in, its page returns HTTP 404. The course requires a public repository. Neither audit round had checked this. | GitHub repository settings | **Fixed:** the author made the repository public; checked on 2026-11-30. |

### Post-merge check (2026-11-30)

On `main` at commit `0d9e5bb`, after pull request #1:

- Without logging in, the repository page, README, audit record and a screenshot returned HTTP 200, and a fresh clone succeeded.
- The walkthrough passed all 27 checks on that clone without console errors.
- The repeated searches covered 13 commits and found no secret patterns, and no email addresses or local paths in tracked files. Commit metadata holds relay addresses (finding 14) and, for the merge commit, a GitHub address.
- Findings 17 and 21 are resolved.

This was a check of the merged result, not a further audit round. Documentation changes made after commit `0d9e5bb` were not audited again.

### Manual test by the author (reported 2026-11-30)

The author reports testing these features, which the walkthrough did not cover, and that they work: connecting a Spotify account, the desktop notification, the toolbar badge and the real location prompt. Claude Code did not observe this test.

### Remaining limitations and accepted risks

- `push.command` kept (findings 7 and 19) and default greeting name kept (finding 8).
- No `LICENSE` file (finding 9) and no automated tests (finding 11).
- Relay email address and brief early commit messages in Git history (findings 10 and 14).
- Spotify tokens stored unencrypted in extension storage (finding 13).
- Fixed surf location (finding 15) and third-party content and terms (finding 16).

### Not verified

- Claude Code did not itself test connecting a Spotify account, the desktop notification, the toolbar badge or the real location prompt (see the author's manual test).
- Other Chrome versions, other Chromium browsers, Windows and Linux.
- The terms of use of Open-Meteo, BigDataCloud, tagesschau and Spotify.
- The origin of the images beyond the author's statement that they were created with Claude.
- A pattern search and manual review cannot prove that no sensitive data or security problem exists.
