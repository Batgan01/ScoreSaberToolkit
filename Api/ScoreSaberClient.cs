using System.Net;
using System.Net.Http.Json;

public class ScoreSaberClient(HttpClient http, DownloaderConfig config)
{
    // All workers and both realms share the same sliding request windows.
    private readonly Window[] windows = [new("Short", 1, 25), new("Medium", 10, 100), new("Long", 60, 400)];
    private readonly Queue<long> starts = new();
    private long blockedUntil;

    private class Window(string name, int seconds, int limit)
    {
        public string Name => name;
        public int Seconds => seconds;
        public int Limit = limit;
    }

    private async Task WaitAsync(CancellationToken token)
    {
        while (true)
        {
            long wait;
            lock (starts)
            {
                token.ThrowIfCancellationRequested();
                var now = Environment.TickCount64;
                while (starts.TryPeek(out var first) && first <= now - 60000)
                    starts.Dequeue();
                wait = blockedUntil - now;
                foreach (var w in windows)
                    if (starts.Count >= w.Limit)
                        wait = Math.Max(wait, starts.ElementAt(starts.Count - w.Limit) + w.Seconds * 1000 - now);
                if (wait <= 0)
                {
                    starts.Enqueue(now);
                    return;
                }
            }
            await Task.Delay((int)Math.Min(wait, int.MaxValue), token);
        }
    }

    private void Observe(HttpResponseMessage response, TimeSpan delay)
    {
        lock (starts)
        {
            foreach (var w in windows)
            {
                int? Header(string field) =>
                    response.Headers.TryGetValues($"X-Ratelimit-{field}-{w.Name}", out var values)
                    && int.TryParse(values.FirstOrDefault(), out var n) ? n : null;
                if (Header("Limit") is int limit && limit > 0) w.Limit = limit;
                if (Header("Remaining") == 0)
                    delay = TimeSpan.FromSeconds(Math.Max(delay.TotalSeconds, Header("Reset") ?? w.Seconds));
            }
            blockedUntil = Math.Max(blockedUntil, Environment.TickCount64 + (long)delay.TotalMilliseconds);
        }
    }

    public async Task<MapResponse> FetchAsync(ScoreSaberRealm realm, int page, Action<bool> started,
        CancellationToken token)
    {
        var query = realm == ScoreSaberRealm.Default ? "" : "realmId=PPv3&";
        var url = $"https://scoresaber.com/api/v2/maps?{query}status=RANKED&verified=true&sortBy=latestRankedAt&sortDirection=desc&limit={config.PageSize}&page={page}";
        for (int attempt = 0; ; attempt++)
        {
            await WaitAsync(token);
            started(attempt > 0);
            var delay = TimeSpan.FromSeconds(1 << Math.Min(attempt, 10));
            using var timeout = CancellationTokenSource.CreateLinkedTokenSource(token);
            timeout.CancelAfter(TimeSpan.FromSeconds(config.RequestTimeoutSeconds));
            try
            {
                using var response = await http.GetAsync(url, timeout.Token);
                if (response.StatusCode == HttpStatusCode.TooManyRequests)
                {
                    var retry = response.Headers.RetryAfter;
                    delay = retry?.Delta ?? (retry?.Date - DateTimeOffset.UtcNow) ?? delay;
                    if (delay < TimeSpan.Zero) delay = TimeSpan.Zero;
                    Observe(response, delay);
                }
                else Observe(response, TimeSpan.Zero);
                response.EnsureSuccessStatusCode();
                return await response.Content.ReadFromJsonAsync<MapResponse>(timeout.Token)
                    ?? throw new InvalidDataException($"Empty page {page}");
            }
            catch (Exception error) when (!token.IsCancellationRequested && attempt < config.MaxRetries &&
                (error is OperationCanceledException or IOException ||
                 error is HttpRequestException h && (h.StatusCode is null or HttpStatusCode.TooManyRequests || (int)h.StatusCode >= 500)))
            {
                await Task.Delay(TimeSpan.FromMilliseconds(Math.Min(delay.TotalMilliseconds, int.MaxValue)), token);
            }
        }
    }
}
