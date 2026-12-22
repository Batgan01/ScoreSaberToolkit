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
var ppv3Only = args is ["--update-ppv3"];
var automatic = ppv3Only || args is ["scoresaber-manager://update-all/"];
if (args.Length > 0 && !automatic) return 2;
using var updateLock = new Semaphore(1, 1, @"Local\ScoreSaberManager.Update");
void Report(string state)
{
    if (!automatic || ppv3Only) return;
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
            PlaylistSync.PublishHistory(root, directory);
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
        foreach (var realm in realms)
        {
            try
            {
                var db = await storage.LoadAsync(realm);
                if (db != null) Sync(db);
                else if (realm == ScoreSaberRealm.PPv3)
                    PlaylistSync.PublishHistory(root, directory);
                Console.WriteLine(db == null ? $"{realm,-9} No database" : ConsoleView.Summary(db, storage.FilePath(realm)));
            }
            catch (Exception e) { Console.WriteLine($"{realm} unreadable: {e.Message}"); }
        }
        Console.Write("\n[1] Update All\n[2] Update Default\n[3] Update PPv3\n[4] Database Information\n[5] Open Database Folder\n[0] Exit\n> ");
    }
    var choice = ppv3Only ? "3" : automatic ? "1" : Console.ReadLine()?.Trim();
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
    if (choice is not ("1" or "2" or "3")) continue;
    if (!updateLock.WaitOne(0))
    {
        Console.WriteLine("Update already running");
        if (automatic) { Report("busy"); return 3; }
        continue;
    }
    var failed = false;
    var buildState = "done";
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
        if (!ppv3Only && !failed && !cts.IsCancellationRequested)
        {
            try
            {
                if (await ViewerBuild.RunAsync(root, directory, cts.Token))
                {
                    buildState = "built";
                    Console.WriteLine("Build complete: dist and docs/index.html");
                    Log("Viewer and Pages build complete");
                }
                else
                    Console.WriteLine("Viewer build skipped. Requires the project layout, default Database folder and Viewer/node_modules.");
            }
            catch (OperationCanceledException) when (cts.IsCancellationRequested) { }
            catch (Exception e)
            {
                buildState = "buildFailed";
                Console.Error.WriteLine($"Database saved, but Viewer build failed: {e.Message}");
                Log($"Viewer build failed: {e}");
            }
        }
    }
    finally { Console.CancelKeyPress -= Cancel; updateLock.Release(); }
    if (automatic)
    {
        Report(cts.IsCancellationRequested ? "cancelled" : failed ? "failed" : buildState);
        return failed || buildState == "buildFailed" || cts.IsCancellationRequested ? 1 : 0;
    }
}
