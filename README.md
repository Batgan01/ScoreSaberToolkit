# ScoreSaber Toolkit

ScoreSaber Toolkit is an unofficial tool for comparing ScoreSaber rating systems, analyzing star rating changes, and generating custom Beat Saber playlists.

It supports PPv3, allowing users to generate PPv3-based playlists and compare star ratings across different rating systems.

## Getting Started

Open the [web Viewer](https://batgan01.github.io/ScoreSaberToolkit/) or use `dist/ScoreSaberToolkit.html` locally with its PlaylistData folder.

No additional installation is required to use the Viewer.

## Database

ScoreSaber Toolkit comes with bundled databases, so you can start using it immediately.

- **Default** — Standard ScoreSaber ratings.
- **PPv3 (Current)** — The latest locally available PPv3 ratings.
- **Previous versions** — Dated PPv3 snapshots saved alongside Default.json and PPv3.json in `dist/Database/`.

You can compare any two available versions in the Compare tab.

## Updating the local database

To download the latest data directly from ScoreSaber, run `dist/ScoreSaberDownloader.exe` and select **[1] Update All**.

Alternatively, you can update databases directly from the local Viewer:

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

## Web database and deployment

[Update PPv3](https://github.com/Batgan01/ScoreSaberToolkit/actions/workflows/update-ppv3.yml)
checks PPv3 every six hours at 00:15, 06:15, 12:15 and 18:15 KST. To run
the same check manually, open **Actions → Update PPv3 → Run workflow**,
select **main**, then click **Run workflow**. GitHub may delay scheduled runs.

The Windows runner runs `ScoreSaberDownloader.exe --update-ppv3`.
Default stays unchanged. Download time, ordering and play counts alone
do not trigger an update. With no changes, the workflow skips the commit,
push and deployment. Otherwise it builds and tests the Viewer, commits
PPv3 data to main and deploys the site. A regular push to main builds,
tests and deploys the website without downloading data.

Run `npm ci --prefix Viewer` and `node Viewer/build.mjs --pages-only`
to rebuild from `dist/Database/`. Serve `docs/` over HTTP. The Viewer reads
`Data/manifest.json`, loads the compressed Default and PPv3 databases on
startup and fetches historical snapshots on demand.
