using System.Net;
using System.Net.Http.Json;

var folder = Directory.CreateTempSubdirectory();
try
{
    var storage = new DatabaseService(folder.FullName, false);
    var config = new DownloaderConfig(PageSize: 1);
    const ScoreSaberRealm realm = ScoreSaberRealm.Default;
    var path = storage.FilePath(realm);
    foreach (var scenario in new[] { "retry", "cancel", "400", "realm", "duplicate", "missing" })
    {
        using var cts = new CancellationTokenSource();
        using var handler = new FakeHandler(scenario, cts);
        using var http = new HttpClient(handler);
        var service = new MapDownloadService(new ScoreSaberClient(http, config), storage, config);
        var before = File.Exists(path) ? File.ReadAllBytes(path) : [];
        try
        {
            var db = await service.UpdateAsync(realm, new Progress<DownloadProgress>(), cts.Token);
            if (scenario != "retry" || handler.Calls != 8 || handler.Peak != 4 ||
                !db.Maps.Select(m => (int)m.Id).SequenceEqual(Enumerable.Range(1, 5)) ||
                db.Maps[0].Difficulties[1].Status != "UNRANKED")
                throw new Exception("Unexpected result");
        }
        catch (OperationCanceledException) when (scenario == "cancel" && cts.IsCancellationRequested) {}
        catch (HttpRequestException e) when (scenario == "400" && handler.Calls == 1 && e.StatusCode == HttpStatusCode.BadRequest) {}
        catch (InvalidDataException) when (scenario is "realm" or "duplicate" or "missing") {}
        if (scenario != "retry" && !before.SequenceEqual(File.ReadAllBytes(path)))
            throw new Exception("Database changed");
        Console.WriteLine($"PASS {scenario}");
    }
    const ScoreSaberRealm pp = ScoreSaberRealm.PPv3;
    var current = (await storage.LoadAsync(realm))! with { Realm = "PPv3", RealmId = 2 };
    Task Save() => storage.SaveAsync(current, pp, current.TotalMaps, default);
    await Save();
    Array.Reverse(current.Maps);
    var original = File.ReadAllBytes(storage.FilePath(pp));
    var later = current with { UpdatedAt = current.UpdatedAt.AddHours(1) };
    Array.Reverse(later.Maps[0].Difficulties);
    var kept = await storage.SaveAsync(later, pp, later.TotalMaps, default);
    if (kept.UpdatedAt != current.UpdatedAt || !original.SequenceEqual(File.ReadAllBytes(storage.FilePath(pp))))
        throw new Exception("Timestamp or ordering rewrote PPv3");
    Array.Reverse(later.Maps[0].Difficulties);
    current = later;
    Console.WriteLine("PASS unchanged PPv3 timestamp and ordering");
    var ds = current.Maps[0].Difficulties;
    ds[0] = ds[0] with { Plays = 999 };
    var unchanged = await storage.SaveAsync(current, pp, current.TotalMaps, default);
    if (unchanged.UpdatedAt != kept.UpdatedAt || !original.SequenceEqual(File.ReadAllBytes(storage.FilePath(pp))))
        throw new Exception("Play count alone rewrote PPv3");
    Console.WriteLine("PASS PPv3 ignores play count changes");
    if (DatabaseService.Snapshots(folder.FullName).Any()) throw new Exception("Spurious history");
    ds[0] = ds[0] with { Stars = ds[0].Stars + 0.00001 };
    await Save();
    if ((await storage.LoadAsync(pp))!.Maps[0].Difficulties[0] != ds[0])
        throw new Exception("Star change with play count was not saved");
    ds[1] = ds[1] with { Status = "RANKED" };
    await Save();
    PlaylistSync.PublishHistory(folder.FullName, folder.FullName);
    if (DatabaseService.Snapshots(folder.FullName).Count() != 2) throw new Exception("History collision");
    Console.WriteLine("PASS PPv3 history");
    if (!File.ReadAllText(Path.Combine(folder.FullName, "PlaylistData", "history.js")).Contains("PPv3_"))
        throw new Exception("Browser index missing");
    var dist = Directory.CreateDirectory(Path.Combine(folder.FullName, "dist")).FullName;
    var database = Path.Combine(dist, "Database");
    if (await ViewerBuild.RunAsync(dist, database, default)) throw new Exception("Unexpected standalone build");
    var viewer = Path.Combine(folder.FullName, "Viewer");
    Directory.CreateDirectory(Path.Combine(viewer, "node_modules"));
    var script = Path.Combine(viewer, "build.mjs");
    File.WriteAllText(script, "import {writeFileSync} from 'node:fs'; writeFileSync('built.txt','ok')");
    if (!await ViewerBuild.RunAsync(dist, database, default) || !File.Exists(Path.Combine(folder.FullName, "built.txt")))
        throw new Exception("Build did not run");
    File.WriteAllText(script, "process.exit(1)");
    try { await ViewerBuild.RunAsync(dist, database, default); throw new Exception("Build failure ignored"); }
    catch (IOException e) when (e.Message.Contains("exited with 1")) {}
    Console.WriteLine("PASS automatic build, standalone skip and failure handling");
    File.Delete(path);
    folder.Delete(true);
}
catch { Console.Error.WriteLine(folder.FullName); throw; }

class FakeHandler(string scenario, CancellationTokenSource cancel) : HttpMessageHandler
{
    public int Calls;
    public int Peak;
    private int active;
    protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken token)
    {
        var page = int.Parse(request.RequestUri!.Query.Split("page=")[1]);
        var call = Interlocked.Increment(ref Calls);
        if (scenario == "400") return new(HttpStatusCode.BadRequest);
        if (scenario == "retry")
        {
            if (call == 1) throw new HttpRequestException("offline");
            if (call == 2) return new(HttpStatusCode.ServiceUnavailable);
            if (call == 3) return new(HttpStatusCode.TooManyRequests)
                { Headers = { RetryAfter = new(TimeSpan.Zero) } };
        }
        lock (this) Peak = Math.Max(Peak, ++active);
        if (scenario == "cancel" && page == 2) cancel.Cancel();
        await Task.Delay((6 - page) * 40, token);
        lock (this) active--;
        var realm = new ApiRealm(scenario == "realm" ? 2 : 1, "Default", "RANKED", 2.345, null);
        var board = new ApiBoard(page, 7, "SoloStandard", null, null, realm);
        var map = new ApiMap(scenario == "duplicate" ? 1 : page, "abc", new string('A', 40),
            scenario == "missing" ? "" : "Song", "", "Artist", "Mapper", 120, null, null, true,
            [board, board with { Id = page + 10, Difficulty = 9, Realm = realm with { LeaderboardStatus = "UNRANKED" } }]);
        return new(HttpStatusCode.OK) { Content = JsonContent.Create(new MapResponse([map], new(page, 1, 5, 5))) };
    }
}
