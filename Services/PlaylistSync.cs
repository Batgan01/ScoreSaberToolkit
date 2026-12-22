using System.IO.Compression;
using System.Text.Json;

// file:// pages can load adjacent classic scripts even when fetch of local JSON is blocked.
public static class PlaylistSync
{
    public static void Report(string root, string state)
    {
        var folder = Directory.CreateDirectory(Path.Combine(root, "PlaylistData")).FullName;
        Write(Path.Combine(folder, "update.js"),
            $"window.playlistUpdate({DateTimeOffset.UtcNow.ToUnixTimeMilliseconds()},'{state}');");
    }

    public static void Publish(string root, MapDatabase db, bool shared = false)
    {
        var folder = Directory.CreateDirectory(Path.Combine(root, "PlaylistData")).FullName;
        var version = db.UpdatedAt.Ticks.ToString();
        var id = shared ? "Shared_" + db.Realm : db.Realm;
        var path = Path.Combine(folder, id);
        var stamp = $"window.playlistVersion('{id}','{version}');";
        if (File.Exists(path + ".js") && File.Exists(path + ".version.js") &&
            File.ReadAllText(path + ".version.js") == stamp) return;

        using var bytes = new MemoryStream();
        using (var gzip = new GZipStream(bytes, CompressionLevel.Fastest, leaveOpen: true))
            JsonSerializer.Serialize(gzip, db, JsonSerializerOptions.Web);
        var data = Convert.ToBase64String(bytes.ToArray());
        Write(path + ".js", $"window.playlistData('{id}','{version}','{data}');");
        Write(path + ".version.js", stamp);
    }

    public static void PublishHistory(string root, string directory, string? shared = null)
    {
        var folder = Directory.CreateDirectory(Path.Combine(root, "PlaylistData")).FullName;

        foreach (var source in new[] { directory, shared })
        {
            if (source == null) continue;
            var entries = new List<object>();
            foreach (var file in DatabaseService.Snapshots(source))
            {
                var id = Path.GetFileNameWithoutExtension(file);
                if (source == shared) id = "Shared" + id[4..];
                var output = Path.Combine(folder, id + ".js");
                var stamp = output + ".key";
                var info = new FileInfo(file);
                var prefix = $"2:{info.LastWriteTimeUtc.Ticks}:{info.Length}:";
                var cached = File.Exists(stamp) ? File.ReadAllText(stamp) : "";
                string key;
                if (File.Exists(output) && cached.StartsWith(prefix, StringComparison.Ordinal))
                    key = cached[prefix.Length..];
                else
                {
                    try
                    {
                        var json = File.ReadAllBytes(file);
                        var db = JsonSerializer.Deserialize<MapDatabase>(json, JsonSerializerOptions.Web)
                            ?? throw new InvalidDataException("Empty snapshot");
                        key = db.UpdatedAt.ToString("O") + "|" + DatabaseService.VersionKey(db);
                        using var bytes = new MemoryStream();
                        using (var gzip = new GZipStream(bytes, CompressionLevel.Fastest, true)) gzip.Write(json);
                        Write(output, $"window.viewerSnapshot('{id}','{Convert.ToBase64String(bytes.ToArray())}');");
                        Write(stamp, prefix + key);
                    }
                    catch (Exception e)
                    {
                        Console.Error.WriteLine($"Skipping {file}: {e.Message}");
                        continue;
                    }
                }
                var parts = key.Split('|');
                entries.Add(new { id, key = parts[1], updatedAt = parts[0] });
            }
            var name = source == shared ? "shared" : "history";
            var manifest = Path.Combine(folder, name + ".js");
            var content = $"window.viewerHistory({JsonSerializer.Serialize(entries)},'{name}');";
            if (!File.Exists(manifest) || File.ReadAllText(manifest) != content) Write(manifest, content);
        }
    }

    private static void Write(string path, string content)
    {
        var temp = path + "." + Guid.NewGuid().ToString("N") + ".tmp";
        try
        {
            File.WriteAllText(temp, content);
            File.Move(temp, path, true);
        }
        finally { File.Delete(temp); }
    }
}
