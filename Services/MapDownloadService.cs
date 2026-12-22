public record DownloadProgress(int Pages, int TotalPages, int Maps, int TotalMaps, int Requests, int Retries);

public class MapDownloadService(ScoreSaberClient client, DatabaseService storage, DownloaderConfig config)
{
    public async Task<MapDatabase> UpdateAsync(ScoreSaberRealm realm, IProgress<DownloadProgress> progress,
        CancellationToken token)
    {
        var gate = new object();
        int requests = 0, retries = 0, pages = 0, maps = 0;
        PaginationMetadata? metadata = null;
        void Report() => progress.Report(new(pages, metadata?.TotalPages ?? 0, maps,
            metadata?.TotalItems ?? 0, requests, retries));
        void Started(bool retry)
        {
            lock (gate)
            {
                requests++;
                if (retry) retries++;
                Report();
            }
        }

        var first = await client.FetchAsync(realm, 1, Started, token);
        metadata = first.Metadata;
        if (metadata.TotalItems <= 0 || metadata.ItemsPerPage is < 1 or > 100 ||
            metadata.TotalPages != (metadata.TotalItems - 1) / metadata.ItemsPerPage + 1)
            throw new InvalidDataException("Unexpected pagination metadata");

        var results = new MapData[metadata.TotalItems];
        void AddPage(MapResponse response, int page)
        {
            int offset = (page - 1) * metadata.ItemsPerPage;
            if (response.Metadata != (metadata with { Page = page }) ||
                response.Data.Length != Math.Min(metadata.ItemsPerPage, results.Length - offset))
                throw new InvalidDataException($"Page {page} size or metadata changed");
            for (int i = 0; i < response.Data.Length; i++)
                results[offset + i] = response.Data[i].ConvertToMap(realm);
            lock (gate)
            {
                pages++;
                maps += response.Data.Length;
                Report();
            }
        }
        AddPage(first, 1);
        var parallel = new ParallelOptions { MaxDegreeOfParallelism = config.MaxConcurrency, CancellationToken = token };
        await Parallel.ForEachAsync(Enumerable.Range(2, metadata.TotalPages - 1), parallel, async (page, ct) =>
        {
            AddPage(await client.FetchAsync(realm, page, Started, ct), page);
        });
        var db = new MapDatabase(1, realm.ToString(), (int)realm, DateTime.UtcNow, results.Length, results);
        await storage.SaveAsync(db, realm, metadata.TotalItems, token);
        return db;
    }
}
