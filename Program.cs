using System.Diagnostics;

var root = AppContext.BaseDirectory;
if (args is ["--register"])
{
    if (!OperatingSystem.IsWindows()) return 2;
    using var key = Microsoft.Win32.Registry.CurrentUser.CreateSubKey(@"Software\Classes\scoresaber-manager");
    const string label = "URL:ScoreSaber Toolkit";
    if (key.GetValue("") is string existing && existing != label && existing != "URL:ScoreSaber Manager") return 3;
    key.SetValue("", label);
    key.SetValue("URL Protocol", "");
    using var command = key.CreateSubKey(@"shell\open\command");
    command.SetValue("", $"\"{Environment.ProcessPath}\" \"%1\"");
    Console.WriteLine(command.GetValue(""));
    return 0;
}
var automatic = args is ["scoresaber-manager://update-all/"];
if (args.Length > 0 && !automatic) return 2;
using var updateLock = new Semaphore(1, 1, @"Local\ScoreSaberManager.Update");
void Report(string state)
{
    if (!automatic) return;
    try { PlaylistSync.Report(root, state); }
    catch (Exception e) { Console.Error.WriteLine(e.Message); }
}
DownloaderConfig config;
string directory;
try
{
    config = DownloaderConfig.Load(root);
    directory = Path.GetFullPath(config.DatabaseDirectory, root);
    Directory.CreateDirectory(directory);
}
catch (Exception e)
{
    Console.Error.WriteLine($"Startup error ({root}config.json) {e.Message}");
    Report("failed");
    return 1;
}
using var http = new HttpClient(new HttpClientHandler { AutomaticDecompression = System.Net.DecompressionMethods.All })
    { Timeout = Timeout.InfiniteTimeSpan };
http.DefaultRequestHeaders.UserAgent.ParseAdd("ScoreSaberDownloader/1.0");
var storage = new DatabaseService(directory, config.WriteIndented);
var sharedStorage = new DatabaseService(storage.SharedDirectory, config.WriteIndented);
var service = new MapDownloadService(new ScoreSaberClient(http, config), storage, config);
var realms = Enum.GetValues<ScoreSaberRealm>();

void Log(string message)
{
    if (!config.EnableLogging) return;
    try
    {
        var folder = Directory.CreateDirectory(Path.Combine(root, "Logs"));
        File.AppendAllText(Path.Combine(folder.FullName, "downloader.log"), $"{DateTime.UtcNow:O} {message}\n");
    }
    catch (Exception e) { Console.Error.WriteLine($"Logging failed: {e.Message}"); }
}

Console.WriteLine("ScoreSaber Map Database Downloader v1.0");
bool Sync(MapDatabase db)
{
    try
    {
        PlaylistSync.Publish(root, db);
        if (db.RealmId == (int)ScoreSaberRealm.PPv3)
            PlaylistSync.PublishHistory(root, storage.HistoryDirectory, storage.SharedDirectory);
        return true;
    }
    catch (Exception e)
    {
        var warning = $"{db.Realm} ScoreSaber Toolkit sync failed: {e.Message}";
        Console.Error.WriteLine(warning);
        Log(warning);
        return false;
    }
}
while (true)
{
    if (!automatic)
    {
        Console.WriteLine("\nDatabase Status");
        try
        {
            if (await sharedStorage.LoadAsync(ScoreSaberRealm.Default) is { } sharedDefault)
                PlaylistSync.Publish(root, sharedDefault, shared: true);
        }
        catch (Exception e) { Console.Error.WriteLine($"Shared Default unreadable: {e.Message}"); }
        foreach (var realm in realms)
        {
            try
            {
                var db = await storage.LoadAsync(realm);
                if (db != null) Sync(db);
                else if (realm == ScoreSaberRealm.PPv3)
                    PlaylistSync.PublishHistory(root, storage.HistoryDirectory, storage.SharedDirectory);
                Console.WriteLine(db == null ? $"{realm,-9} No database" : ConsoleView.Summary(db, storage.FilePath(realm)));
            }
            catch (Exception e) { Console.WriteLine($"{realm} unreadable: {e.Message}"); }
        }
        Console.Write("\n[1] Update All\n[2] Update Default\n[3] Update PPv3\n[4] Database Information\n[5] Open Database Folder\n[6] Publish to Shared\n[0] Exit\n> ");
    }
    var choice = automatic ? "1" : Console.ReadLine()?.Trim();
    if (choice is null or "0") return 0;
    if (choice == "4")
    {
        Console.WriteLine(directory);
        foreach (var realm in realms)
        {
            try
            {
                if (await storage.LoadAsync(realm) is {} db)
                    Console.WriteLine($"{realm}.json  schema {db.SchemaVersion}  ID {db.RealmId}  {db.UpdatedAt:O}  {db.Maps.Sum(m => m.Difficulties.Length)} total difficulties");
            }
            catch (Exception e) { Console.WriteLine(e.Message); }
        }
        continue;
    }
    if (choice == "5")
    {
        try { Process.Start(new ProcessStartInfo(directory) { UseShellExecute = true }); }
        catch (Exception e) { Console.Error.WriteLine(e.Message); }
        continue;
    }
    if (choice == "6")
    {
        try
        {
            Console.Write("[1] Default (replace Shared Default)\n[2] PPv3 (add snapshot)\n[0] Cancel\n> ");
            var publishRealm = Console.ReadLine()?.Trim();
            if (publishRealm == "1")
            {
                if (!updateLock.WaitOne(0)) { Console.WriteLine("Update already running"); continue; }
                try
                {
                    var db = await storage.LoadAsync(ScoreSaberRealm.Default);
                    if (db == null) { Console.WriteLine("No local Default database."); continue; }
                    if (await sharedStorage.LoadAsync(ScoreSaberRealm.Default) is { } previous && previous.UpdatedAt >= db.UpdatedAt)
                    {
                        Console.WriteLine("Shared Default is already up to date.");
                        continue;
                    }
                    await sharedStorage.SaveAsync(db, ScoreSaberRealm.Default, db.TotalMaps, default);
                    Console.WriteLine("Shared Default updated.");
                }
                finally { updateLock.Release(); }
                continue;
            }
            if (publishRealm != "2") continue;
            var sources = DatabaseService.Snapshots(storage.HistoryDirectory).ToList();
            var current = storage.FilePath(ScoreSaberRealm.PPv3);
            if (File.Exists(current)) sources.Insert(0, current);
            if (sources.Count == 0) { Console.WriteLine("No local PPv3 data available."); continue; }
            Console.WriteLine("Publish a local PPv3 snapshot to " + storage.SharedDirectory);
            for (int i = 0; i < sources.Count; i++)
                Console.WriteLine($"[{i + 1}] {(sources[i] == current ? "Current" : Path.GetFileName(sources[i]))}");
            Console.Write("[0] Cancel\n> ");
            if (!int.TryParse(Console.ReadLine(), out var index) || index < 1 || index > sources.Count) continue;
            if (!updateLock.WaitOne(0)) { Console.WriteLine("Update already running"); continue; }
            try
            {
                var saved = await storage.PublishSharedAsync(sources[index - 1]);
                Console.WriteLine(saved == null ? "Already in Shared." : $"Saved locally to {saved}");
            }
            finally { updateLock.Release(); }
        }
        catch (Exception e) { Console.Error.WriteLine($"Publish failed: {e.Message}"); }
        continue;
    }
    if (choice is not ("1" or "2" or "3")) continue;
    if (!updateLock.WaitOne(0))
    {
        Console.WriteLine("Update already running");
        if (automatic) { Report("busy"); return 3; }
        continue;
    }
    var failed = false;
    Report("starting");
    using var cts = new CancellationTokenSource();
    void Cancel(object? sender, ConsoleCancelEventArgs e) { e.Cancel = true; cts.Cancel(); }
    Console.CancelKeyPress += Cancel;
    try
    {
        foreach (var realm in realms.Where(r => choice == "1" || choice == ((int)r + 1).ToString()))
        {
            if (cts.IsCancellationRequested) break;
            Report(realm.ToString());
            var view = new ConsoleView(config.MaxConcurrency);
            Console.WriteLine($"Updating {realm} Database (Ctrl+C to cancel)");
            Log($"Started {realm}");
            try
            {
                var db = await service.UpdateAsync(realm, view, cts.Token);
                if (!Sync(db)) failed = true;
                var path = storage.FilePath(realm);
                var stats = view.State;
                var summary = $"Download Completed\n{ConsoleView.Summary(db, path)}\nAPI Requests {stats.Requests}  Duplicates 0  Failed Requests {stats.Retries}  Elapsed {view.Timer.Elapsed.TotalSeconds:F2}s\nSaved to {path}";
                Console.WriteLine("\n" + summary);
                Log(summary);
            }
            catch (Exception e)
            {
                failed = true;
                var message = cts.IsCancellationRequested ? "Cancelled" : $"Failed: {e.Message}";
                Console.Error.WriteLine($"\n{realm} {message}");
                Log($"{realm} {message} {view.State} {e}");
            }
        }
    }
    finally { Console.CancelKeyPress -= Cancel; updateLock.Release(); }
    if (automatic)
    {
        Report(cts.IsCancellationRequested ? "cancelled" : failed ? "failed" : "done");
        return failed || cts.IsCancellationRequested ? 1 : 0;
    }
}
