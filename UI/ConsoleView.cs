using System.Diagnostics;

public class ConsoleView(int concurrency) : IProgress<DownloadProgress>
{
    public Stopwatch Timer { get; } = Stopwatch.StartNew();
    public DownloadProgress State { get; private set; } = new(0, 0, 0, 0, 0, 0);
    public void Report(DownloadProgress value)
    {
        State = value;
        if (Console.IsOutputRedirected) return;
        var line = $"{100.0 * value.Pages / Math.Max(1, value.TotalPages):F2}% Pages {value.Pages}/{value.TotalPages} Maps {value.Maps}/{value.TotalMaps} Concurrency {concurrency} Retries {value.Retries} {Timer.Elapsed:hh\\:mm\\:ss}";
        var width = Math.Max(1, Console.WindowWidth - 1);
        Console.Write("\r" + line.PadRight(width)[..width]);
    }

    public static string Summary(MapDatabase db, string path) =>
        $"{db.Realm,-9} {db.TotalMaps,6:N0} Maps   {db.UpdatedAt.ToLocalTime():yyyy-MM-dd HH:mm}   " +
        $"{db.Maps.Sum(m => m.Difficulties.Count(d => d.Status == "RANKED")):N0} Ranked Diffs   " +
        $"{new FileInfo(path).Length / 1048576d:F2} MB";
}
