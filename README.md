# IMDB / Letterboxd to Radarr, Sonarr, Lidarr & Monochrome

A Chrome extension that lets you add movies, TV series, and music to your Radarr, Sonarr, Lidarr, and Monochrome instances directly from IMDb, Letterboxd, and Spotify.

## Screenshots

<p>
  <img src="screenshots/screen_imdb_button.png" width="280" alt="IMDb — Sonarr button">
  <img src="screenshots/screen_letterboxd_button.png" width="480" alt="Letterboxd — Radarr button">
</p>
<p>
  <img src="screenshots/screen_popup.png" width="340" alt="Add to Sonarr modal">
  <img src="screenshots/screen_status_alreadyinlibrary_button.png" width="200" alt="Already in library indicator">
</p>
<p>
  <img src="screenshots/screen_spotify_button.png" width="280" alt="Spotify — Lidarr & Download buttons">
  <img src="screenshots/screen_popup_spotify.png" width="280" alt="Spotify artist popup">
</p>
<p>
  <img src="screenshots/screen_settings.png" width="420" alt="Settings page">
</p>

## Features

- **Radarr** — Add movies from IMDb and Letterboxd
- **Sonarr** — Add TV series from IMDb
- **Lidarr** — Add artists/albums from Spotify
- **Monochrome** — Download music from Spotify via Monochrome
- **Status indicators** — LED shows the current state at a glance:
  - 🟢 Green — Already in your library
  - 🔵 Blue — Not in library (Sonarr)
  - 🟡 Yellow — Not in library (Radarr)
- **Configurable defaults** — Set quality profiles, root folders, series types, and metadata profiles
- **Per-service toggle** — Enable/disable each service individually
- **Import settings** — Load Radarr/Sonarr/Lidarr credentials from a `.txt` file

## Supported Sites

| Site                              | Service                                |
| --------------------------------- | -------------------------------------- |
| [IMDb](https://www.imdb.com)         | Radarr (movies), Sonarr (series)       |
| [Letterboxd](https://letterboxd.com) | Radarr (movies)                        |
| [Spotify](https://open.spotify.com)  | Lidarr (music), Monochrome (downloads) |

## Installation

1. Download or clone this repository
2. Open `chrome://extensions` in Chrome
3. Enable **Developer mode** (top right)
4. Click **Load unpacked** and select the extension folder

## Setup

1. Click the extension icon and open **Settings**
2. Enter the **Base URL** and **API Key** for each service you want to use
   - Find your API key in each app under Settings > General > API Key
3. Click **Test Connection** to verify
4. Optionally set default quality profiles and root folders

## How It Works

When you visit a supported site, the extension injects a small button next to the title:

- 🟢 **Green** — Already in your library
- 🔵 **Blue** — Not in library, click to add (Sonarr)
- 🟡 **Yellow** — Not in library, click to add (Radarr)
- Clicking the button opens a modal where you can choose quality profile, root folder, and other options before adding

## Requirements

- Google Chrome or any Chromium-based browser (Edge, Brave, Vivaldi, etc.)
- A running Radarr, Sonarr, and/or Lidarr instance accessible from your browser

## Known Issues

- **Spotify playlists are not supported** — Adding entire playlists is currently not functional. Individual artist and album pages work as expected.

## Privacy

This extension does **not** collect or transmit any user data. All settings (URLs, API keys) are stored locally in your browser using `chrome.storage.local`. The extension only communicates with your self-hosted *arr instances.

## License

MIT
