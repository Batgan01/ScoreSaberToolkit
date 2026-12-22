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
    var ds = current.Maps[0].Difficulties;
    ds[0] = ds[0] with { Plays = 999 };
    await Save();
    if (Directory.Exists(storage.HistoryDirectory)) throw new Exception("Spurious history");
    ds[0] = ds[0] with { Stars = ds[0].Stars + 0.00001 };
    await Save();
    ds[1] = ds[1] with { Status = "RANKED" };
    await Save();
    PlaylistSync.PublishHistory(folder.FullName, storage.HistoryDirectory);
    if (Directory.GetFiles(storage.HistoryDirectory).Length != 2) throw new Exception("History collision");
    Console.WriteLine("PASS PPv3 history");
    var snapshot = DatabaseService.Snapshots(storage.HistoryDirectory).First();
    var saved = await storage.PublishSharedAsync(snapshot);
    if (saved == null || !File.Exists(saved) || await storage.PublishSharedAsync(snapshot) != null)
        throw new Exception("Local shared export or duplicate detection failed");
    PlaylistSync.PublishHistory(folder.FullName, storage.HistoryDirectory, storage.SharedDirectory);
    if (!File.ReadAllText(Path.Combine(folder.FullName, "PlaylistData", "shared.js")).Contains("Shared_"))
        throw new Exception("Shared browser index missing");
    Console.WriteLine("PASS local Shared export and duplicate detection");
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
