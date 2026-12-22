# ScoreSaber Toolkit

ScoreSaber Toolkit is an unofficial tool for comparing ScoreSaber rating systems, analyzing star rating changes, and generating custom Beat Saber playlists.

It supports PPv3, allowing users to generate PPv3-based playlists and compare star ratings across different rating systems.

## Getting Started

Open `dist/ScoreSaberToolkit.html` in your browser.

No additional installation is required to use the Viewer.

## Database

ScoreSaber Toolkit comes with bundled databases, so you can start using it immediately.

- **Default** — Standard ScoreSaber ratings.
- **PPv3 (Current)** — The latest locally available PPv3 ratings.
- **Previous versions** — Dated PPv3 snapshots saved alongside Default.json and PPv3.json in `dist/Database/`.

You can compare any two available versions in the Compare tab.

## Updating the Database

To download the latest data directly from ScoreSaber, run `dist/ScoreSaberDownloader.exe` and select **[1] Update All**.

Alternatively, you can update databases directly from the Viewer:

1. Run `dist/RegisterDownloader.cmd` once.
2. Click **Update DB** in the Viewer.
3. Allow your browser to launch the Downloader.

If you move the project folder, run `RegisterDownloader.cmd` again.

> [!NOTE]
> The Downloader is optional and supports Windows x64 only.
> No separate .NET installation is required.

## Updating the Toolkit

Back up local database changes before running `git pull`. The repository includes the current databases and dated snapshots. Local edits to tracked files may conflict with incoming updates.

## AI Assistance Disclaimer

AI tools were used to assist with code generation, debugging,
and documentation. The author is responsible for the final
implementation and maintenance of this project.

## Development branch

On push to `dev-ppv3`, the Windows workflow builds the Downloader, runs
`ScoreSaberDownloader.exe --update-ppv3`, builds the web data, tests it in
Chrome and pushes PPv3 changes back to that branch. It then deploys main's docs at the Pages root and the updated development site at /dev/. A main-only push does not trigger this workflow.
The CLI skips the Viewer build. Run `npm ci --prefix Viewer` and
`node Viewer/build.mjs --pages-only` to regenerate the web version locally.

Serve `docs/` over HTTP. The Viewer reads `Data/manifest.json`, fetches
Default and PPv3 on startup, and downloads historical databases on demand.
For offline use, open the local Viewer in `dist/` with its PlaylistData folder.
