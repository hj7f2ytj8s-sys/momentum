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
