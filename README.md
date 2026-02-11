# IMDB / Letterboxd to Radarr, Sonarr, Lidarr & Monochrome

A Chrome extension that lets you add movies, TV series, and music to your Radarr, Sonarr, Lidarr, and Monochrome instances directly from IMDb, Letterboxd, and Spotify.

## Features

- **Radarr** — Add movies from IMDb and Letterboxd
- **Sonarr** — Add TV series from IMDb
- **Lidarr** — Add artists/albums from Spotify
- **Monochrome** — Download music from Spotify via Monochrome
- **Status indicators** — Green/red LED shows at a glance if a title is already in your library
- **Configurable defaults** — Set quality profiles, root folders, series types, and metadata profiles
- **Per-service toggle** — Enable/disable each service individually
- **Import settings** — Load Radarr/Sonarr/Lidarr credentials from a `.txt` file

## Supported Sites

| Site | Service |
|------|---------|
| [IMDb](https://www.imdb.com) | Radarr (movies), Sonarr (series) |
| [Letterboxd](https://letterboxd.com) | Radarr (movies) |
| [Spotify](https://open.spotify.com) | Lidarr (music), Monochrome (downloads) |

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
- **Green dot** — Already in your library
- **Red dot** — Not in your library, click to add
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
