public enum ScoreSaberRealm { Default = 1, PPv3 = 2 }

public record MapDatabase(int SchemaVersion, string Realm, int RealmId, DateTime UpdatedAt,
    int TotalMaps, MapData[] Maps);

public record MapData(long Id, string Key, string Hash, string SongName, string SongSubName,
    string SongAuthorName, string LevelAuthorName, double Bpm, double? Duration,
    string? CoverUrl, DifficultyData[] Difficulties);

public record DifficultyData(long LeaderboardId, string Difficulty, string Characteristic,
    double Stars, string Status, DateTime? RankedAt, long? Plays, long? MaxScore);
