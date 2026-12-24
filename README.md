# ScoreSaber Toolkit

[Open ScoreSaber Toolkit](https://batgan01.github.io/ScoreSaberToolkit/)

ScoreSaber Toolkit is an unofficial browser tool for tracking changes in star ratings for ranked Beat Saber maps and creating playlists by star range.

I built this project for personal use. However, I plan to keep maintaining the site and updating its features.

## Features

- **Compare difficulties** — Compare star ratings across Default, the current PPv3 release, and earlier PPv3 releases.
- **View star history** — Open a song’s details to see when the star rating changed for each difficulty and by how much. Copy the link to share the history.
- **Generate playlists** — Create playlists for any star range using Default or PPv3 ratings.
- **Preview and save** — Review the songs in each range, then download a single playlist as a `.bplist` file or multiple playlists as a ZIP archive. Save frequently used settings as presets.

## Data Updates

GitHub Actions collects PPv3 data daily at 00:15, 04:30, and 12:15 KST, automatically including newly ranked maps as they appear in PPv3. Refresh the page to load the latest data.

## Offline Use

1. [Download the project ZIP](https://github.com/Batgan01/ScoreSaberToolkit/archive/refs/heads/main.zip) and extract it.
2. Open `dist/ScoreSaberToolkit.html` in your browser. Keep the `dist` folder structure intact.

To update local star ratings on Windows x64, run `dist/ScoreSaberDownloader.exe` and select **[1] Update All**.

## AI Disclaimer

I used AI tools to help write code, debug issues, and prepare documentation. I take responsibility for the final implementation and ongoing maintenance.
