using System.Text.Json;

public class DatabaseService(string directory, bool indent)
{
    private readonly JsonSerializerOptions options = new(JsonSerializerDefaults.Web)
    {
        WriteIndented = indent, RespectNullableAnnotations = true, RespectRequiredConstructorParameters = true
    };
    public string FilePath(ScoreSaberRealm realm) => Path.Combine(directory, realm + ".json");

    internal static void Validate(MapDatabase db, ScoreSaberRealm realm, int expected)
    {
        if (db.SchemaVersion != 1 || db.RealmId != (int)realm || db.Realm != realm.ToString() ||
            db.UpdatedAt.Kind != DateTimeKind.Utc || expected < 1 ||
            db.TotalMaps != expected || db.Maps.Length != expected)
            throw new InvalidDataException($"Invalid {realm} database or map count");
        var maps = new HashSet<long>();
        var boards = new HashSet<long>();
        foreach (var m in db.Maps)
        {
            if (m.Id <= 0 || !maps.Add(m.Id)) throw new InvalidDataException($"Duplicate or invalid map {m.Id}");
            if (string.IsNullOrWhiteSpace(m.Key) || m.Hash is not { Length: 40 } || !m.Hash.All(Uri.IsHexDigit)
                || string.IsNullOrWhiteSpace(m.SongName) || m.SongSubName == null ||
                m.SongAuthorName == null || m.LevelAuthorName == null || m.Bpm < 0 ||
                !m.Difficulties.Any(d => d.Status == "RANKED"))
                throw new InvalidDataException($"Missing or invalid fields on map {m.Id} ({m.Key}, {m.SongName})");
            foreach (var d in m.Difficulties)
            {
                if (d.LeaderboardId <= 0 || !boards.Add(d.LeaderboardId))
                    throw new InvalidDataException($"Duplicate or invalid leaderboard {d.LeaderboardId}");
                if (string.IsNullOrWhiteSpace(d.Difficulty) || string.IsNullOrWhiteSpace(d.Characteristic)
                    || string.IsNullOrWhiteSpace(d.Status) || d.Stars < 0 ||
                    d.RankedAt is { Kind: not DateTimeKind.Utc })
                    throw new InvalidDataException($"Invalid difficulty {d.LeaderboardId}");
            }
        }
    }

    private async Task<MapDatabase> ReadAsync(string path, CancellationToken token)
    {
        await using var stream = File.OpenRead(path);
        return await JsonSerializer.DeserializeAsync<MapDatabase>(stream, options, token)
            ?? throw new InvalidDataException("Empty database");
    }

    public async Task<MapDatabase?> LoadAsync(ScoreSaberRealm realm)
    {
        var path = FilePath(realm);
        if (!File.Exists(path)) return null;
        var db = await ReadAsync(path, default);
        Validate(db, realm, db.TotalMaps);
        return db;
    }

    public string HistoryDirectory => Path.Combine(directory, "History");

    public string SharedDirectory => Path.Combine(directory, "Shared");

    public static bool IsSnapshotName(string name) =>
        System.Text.RegularExpressions.Regex.IsMatch(name, @"\APPv3_[0-9]{8}_[0-9]{6}_[0-9]{7}(_[0-9]+)?\.json\z");

    public static IEnumerable<string> Snapshots(string folder) =>
        !Directory.Exists(folder) ? [] : Directory.EnumerateFiles(folder, "PPv3_*.json")
            .Where(file => IsSnapshotName(Path.GetFileName(file)))
            .OrderDescending(StringComparer.Ordinal);

    private static string SnapshotPath(string folder, DateTime updatedAt)
    {
        Directory.CreateDirectory(folder);
        var stem = Path.Combine(folder, updatedAt.ToString("'PPv3_'yyyyMMdd_HHmmss_fffffff", System.Globalization.CultureInfo.InvariantCulture));
        var path = stem + ".json";
        for (var i = 1; File.Exists(path); i++) path = $"{stem}_{i:D6}.json";
        return path;
    }

    public async Task<string?> PublishSharedAsync(string source)
    {
        var db = await ReadAsync(source, default);
        Validate(db, ScoreSaberRealm.PPv3, db.TotalMaps);
        foreach (var file in Snapshots(SharedDirectory))
        {
            var other = await ReadAsync(file, default);
            Validate(other, ScoreSaberRealm.PPv3, other.TotalMaps);
            if (SameVersion(db, other)) return null;
        }
        var path = SnapshotPath(SharedDirectory, db.UpdatedAt);
        var temp = path + "." + Guid.NewGuid().ToString("N") + ".tmp";
        try
        {
            await using (var output = new FileStream(temp, FileMode.CreateNew, FileAccess.Write, FileShare.None))
                await JsonSerializer.SerializeAsync(output, db, options);
            File.Move(temp, path);
            return path;
        }
        finally { File.Delete(temp); }
    }

    private static IEnumerable<(long, double, string, string, string)> Signature(MapDatabase db) =>
        db.Maps.SelectMany(m => m.Difficulties).OrderBy(d => d.LeaderboardId)
            .Select(d => (d.LeaderboardId, d.Stars, d.Status, d.Characteristic, d.Difficulty));

    private static bool SameVersion(MapDatabase a, MapDatabase b) =>
        Signature(a).SequenceEqual(Signature(b));

    public static string VersionKey(MapDatabase db)
    {
        Validate(db, ScoreSaberRealm.PPv3, db.TotalMaps);
        using var bytes = new MemoryStream();
        using var writer = new BinaryWriter(bytes);
        foreach (var (id, stars, status, mode, difficulty) in Signature(db))
        {
            writer.Write(id);
            writer.Write(stars);
            writer.Write(status);
            writer.Write(mode);
            writer.Write(difficulty);
        }
        return Convert.ToHexString(System.Security.Cryptography.SHA256.HashData(bytes.ToArray()));
    }

    public async Task SaveAsync(MapDatabase db, ScoreSaberRealm realm, int expected, CancellationToken token)
    {
        Validate(db, realm, expected);
        Directory.CreateDirectory(directory);
        var path = FilePath(realm);
        var temp = path + "." + Guid.NewGuid().ToString("N") + ".tmp";
        try
        {
            await using (var stream = new FileStream(temp, FileMode.CreateNew, FileAccess.Write, FileShare.None))
            {
                await JsonSerializer.SerializeAsync(stream, db, options, token);
                stream.Flush(true);
            }
            var copy = await ReadAsync(temp, token);
            Validate(copy, realm, expected);
            for (int i = 0; i < expected; i++)
            {
                var original = db.Maps[i];
                var saved = copy.Maps[i];
                if (original != (saved with { Difficulties = original.Difficulties }) ||
                    !original.Difficulties.SequenceEqual(saved.Difficulties))
                    throw new InvalidDataException($"Round-trip mismatch on map {original.Id}");
            }
            if (realm == ScoreSaberRealm.PPv3 && await LoadAsync(realm) is { } previous &&
                !SameVersion(previous, db))
            {
                var backup = SnapshotPath(HistoryDirectory, previous.UpdatedAt);
                token.ThrowIfCancellationRequested();
                File.Replace(temp, path, backup);
                return;
            }
            token.ThrowIfCancellationRequested();
            File.Move(temp, path, true);
        }
        finally { File.Delete(temp); }
    }
}
