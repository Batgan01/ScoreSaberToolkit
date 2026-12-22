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
- **History** — Previous PPv3 versions automatically saved when rating changes are detected.
- **Shared** — Historical PPv3 versions provided with this repository.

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

Run `git pull` to receive the latest application updates and shared databases.
Your personal databases and version history will be preserved.
## AI Assistance Disclaimer

AI tools were used to assist with code generation, debugging,
and documentation. The author is responsible for the final
implementation and maintenance of this project.
