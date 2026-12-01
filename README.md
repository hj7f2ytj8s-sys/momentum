# Momentum: a new tab page for Chrome

A Chrome extension that replaces the new tab page with a calm dashboard, built as a coursework replica of Momentum Dash. It is not affiliated with the commercial Momentum product.

![Dashboard with clock, greeting, focus timer, todos, weather, surf, news and Spotify](docs/screenshots/1-dashboard.png)

![Focus mode showing only the clock, timer and ambient sounds](docs/screenshots/2-focus-mode.png)

## Purpose

A new tab is something you see many times a day. This extension uses it to show what matters at a glance and to help you concentrate:

- Clock, date and a greeting with your name.
- A todo list.
- A 25-minute focus timer with a toolbar badge, a silent notification when it ends, and a focus mode that hides everything except the clock and timer.
- Five ambient sounds (rain, ocean, wind, brown noise, fireplace), generated in the browser.
- Weather for your location.
- A surf card for Carcavelos (Cascais, Portugal) with a five-step rating.
- Seven news headlines from tagesschau (German).
- A Spotify player.

## Data collection

The extension calls these services directly from your browser. None of them needs an API key.

| Source | What is requested | What is sent |
|---|---|---|
| [Open-Meteo forecast API](https://open-meteo.com/) | Current weather and today's high, low and rain chance; wind at the surf spot | Your coordinates, or the surf spot's |
| [Open-Meteo marine API](https://open-meteo.com/en/docs/marine-weather-api) | Hourly wave and swell data for the surf spot | The surf spot's coordinates |
| [BigDataCloud reverse geocoding](https://www.bigdatacloud.com/) | The place name; an approximate location if the browser provides none | Your coordinates, or only your internet address |
| [tagesschau](https://www.tagesschau.de/) | Headlines from its JSON feed, with the RSS feed as fallback | Nothing about you beyond the request |
| [Spotify](https://developer.spotify.com/) (optional) | Sign-in, your playlists, their cover images (loaded from the addresses Spotify returns) and the embedded player | Your app's Client ID and sign-in tokens |

The map link on the surf card opens Google Maps only when you click it. Weather and surf data are refreshed after 30 minutes and news after 15 minutes, when a new tab is opened.

## Data persistence

Everything is stored in `chrome.storage.local`, inside your browser profile. There is no server of our own.

| Key | Content | Why |
|---|---|---|
| `todos`, `userName` | Your todos and name | Keep them between tabs and restarts |
| `timer` | Running state, end time, remaining time | Lets the background worker and every tab share one timer |
| `soundVolume` | Volume setting | Remember the preference |
| `weatherCache`, `surfCache`, `newsCache` | Last responses with a timestamp | Show content immediately and avoid repeated requests |
| `spotify`, `spotifyClientId` | Selected playlist or link, and your Client ID | Restore the player |
| `spotifyAuth` | Access token, refresh token, expiry | Stay connected |

**Disconnect** removes the Spotify tokens; the Client ID and selected item remain. The tokens are also removed if Spotify rejects them, but kept if Spotify cannot be reached. Removing the extension deletes its stored data. The embedded Spotify player is a page from Spotify and may store its own cookies, which the extension does not control.

## User interaction

| Area | What you can do |
|---|---|
| Greeting | Click the name to change it; press Enter to save |
| Todos | Add, tick off, edit in place or delete. Saving an empty text deletes the todo; Escape cancels an edit |
| Focus | Start, pause, resume or reset. "Show all" or Escape leaves focus mode while the timer keeps running |
| Ambient sound | Click a sound to start or stop it; adjust the volume |
| Weather | Loads automatically; "Retry" appears if it fails |
| Surf | Read the rating and morning, midday and evening values; open the map |
| News | Click a headline to read it on tagesschau.de |
| Spotify | Paste a playlist, album or song link, or connect your account and pick a playlist |
| Toolbar icon | Opens a new tab; shows the remaining minutes while the timer runs |

## Setup

Requirements: Google Chrome. There is no build step and there are no packages to install.

1. Get the code: `git clone https://github.com/hj7f2ytj8s-sys/momentum.git`
2. Open `chrome://extensions` in Chrome.
3. Switch on **Developer mode** (top right).
4. Click **Load unpacked** and select the `chrome-extension` folder.
5. Open a new tab. If Chrome asks whether to keep the new tab page change, keep it.

**Location.** Chrome shows no location prompt for this extension, because the manifest requests the `geolocation` permission. When you open a new tab and the weather needs refreshing, your coordinates are requested and sent to the weather and place name services. Your operating system may ask for permission separately. If no location is available, the extension uses an approximate one based on your internet connection.

**Keep the folder in place.** Chrome derives an unpacked extension's ID from its folder. Moving the folder can therefore reset your todos and settings and change the Spotify Redirect URI.

**Spotify (optional).** Create an app in the [Spotify developer dashboard](https://developer.spotify.com/dashboard) with "Web API" selected, add the Redirect URI shown on the Spotify card, then paste the app's Client ID into the card and click **Connect**. If Spotify answers with error 403, add your account under the app's user management. No client secret is used or needed.

**Configuration.** There are no configuration files. The surf spot is the `SPOT` constant in `chrome-extension/newtab.js`.

**Testing.** There are no automated tests in the repository. The results of an automated walkthrough are in [`docs/test-log.txt`](docs/test-log.txt).

### Project structure

```
chrome-extension/
  manifest.json     permissions, new tab override, background worker
  background.js     focus timer, alarms, badge, notification
  newtab.html/.css  page layout and focus mode styling
  newtab.js         clock, todos, weather, surf, sounds, news, Spotify
  images/, icons/   background and extension icons
docs/               screenshots and test log
push.command        author's helper script (see Limitations)
```

## Learning

- **Manifest V3 background workers** can be shut down when idle, so the timer stores its end time and uses `chrome.alarms` instead of relying on a running interval.
- **OAuth with PKCE** lets an extension sign in to Spotify without shipping a client secret.
- **Web Audio** can create ambient sounds from filtered noise, so no audio files are needed.
- **Handling outside data**: text is inserted with `textContent`, and news links are only accepted if they point to tagesschau.de.
- **Caching with timestamps** shows content at once and limits requests.
-  I learned that Chrome can shut down an extension's background part when nothing is going on, to save memory. A normal countdown would be lost, so the focus timer saves its finish time instead.
- I learned that a secret password in the code would be visible to anyone. So Momentum signs in to Spotify with a new code each time, and each code only works once.
- I learned why Momentum keeps weather and surf data for 30 minutes: free services limit how many requests you can make, saved data shows up faster, and the weather barely changes in that time. News is kept for only 15 minutes so it does not get outdated.

### Challenge: leftover popup files

Claude Code found and resolved this problem while preparing the project for publication.

- **Problem**: the repository held `popup.html`, `popup.js` and `popup.css`, but the manifest declared no popup, and `popup.js` looked for timer elements that `popup.html` did not contain. It was unclear which code was really in use.
- **Approach**: searched the manifest and all other files for references, found none, removed the three files, and then checked that the extension still loads and the timer works.
- **Takeaway**: after changing a design, remove what it replaced, so the repository shows only the code that runs.

### Challenge: The greeting showed "Name"
- **Problem**: When I first opened Momentum, the greeting said "Name" instead of my name, even though I had given Claude my name.
- **Approach**: I noticed it right away and asked Claude Code to "use my name instead of 'Name' – make sure it is right". Claude Code changed the code, and I committed the fix.
- **Takeaway**: Be as specific as possible when prompting.

## Limitations and assistance

**Limitations**
- The surf spot is fixed, and the rating is a rough rule of thumb for that beach, not an official forecast.
- The surf card picks "now" using your computer's hour, while the data uses Portuguese time. In other time zones it shows the wrong hour as current.
- The default greeting name is "Linus" until you change it.
- The focus session length is fixed at 25 minutes.
- Ambient sounds stop when their tab is closed.
- News is in German only, and units are metric.
- Todos stay in one browser profile; there is no sync.
- The automated walkthrough did not cover connecting a Spotify account, the desktop notification, the toolbar badge, clicking the toolbar icon, the real location lookup or the internet-address location fallback. The author reports testing the Spotify connection, the notification and the badge, and that the weather feature works; it is not known whether macOS asked for permission or which location source was used. Clicking the toolbar icon and the fallback were not tested. The walkthrough ran only on Google Chrome 158 on macOS.
- The terms of use of the data services and Spotify were not checked.
- `push.command` is the author's macOS helper that commits all changes and then pushes `main`, even if another branch is checked out. It is not needed to use the extension.

**Assistance**
- AI: the code, icons and background image were created with Claude (Anthropic) from the author's instructions. Claude Code then wrote this README, ran the walkthrough, took the screenshots, removed the unused files and ran the publication audit ([`AUDIT.md`](AUDIT.md)).
- License: the code is available under the [MIT License](LICENSE). It does not cover third-party headlines, data or artwork.
- External code: no libraries. The pink noise filter uses the widely published coefficients by Paul Kellet.
- Data and content: weather and wave data by [Open-Meteo.com](https://open-meteo.com/) (CC BY 4.0); headlines © tagesschau.de; player and playlist content by Spotify; place names by BigDataCloud.
