public record MapResponse(ApiMap[] Data, PaginationMetadata Metadata);
public record PaginationMetadata(int Page, int ItemsPerPage, int TotalItems, int TotalPages);

public record ApiMap(long Id, string Bsid, string Hash, string SongName, string SongSubName,
    string SongAuthorName, string LevelAuthorName, double? Bpm, double? Duration,
    string? CoverUrl, bool Verified, ApiBoard[] Leaderboards)
{
    public MapData ConvertToMap(ScoreSaberRealm realm)
    {
        if (!Verified || Bpm == null || Leaderboards == null)
            throw new InvalidDataException($"Invalid map {Id}");
        return new(Id, Bsid, Hash, SongName, SongSubName, SongAuthorName, LevelAuthorName,
            Bpm.Value, Duration, CoverUrl, Leaderboards.Select(b => b.ConvertToDifficulty(realm)).ToArray());
    }
}

public record ApiBoard(long Id, int Difficulty, string GameMode, long? TotalScores,
    long? MaxScore, ApiRealm Realm)
{
    public DifficultyData ConvertToDifficulty(ScoreSaberRealm expected)
    {
        if (Realm?.RealmId != (int)expected || Realm.RealmName != expected.ToString() ||
            Realm.Stars == null || string.IsNullOrWhiteSpace(GameMode))
            throw new InvalidDataException($"Invalid {expected} leaderboard {Id}");
        var name = Difficulty switch
        {
            1 => "Easy", 3 => "Normal", 5 => "Hard", 7 => "Expert", 9 => "ExpertPlus",
            _ => throw new InvalidDataException($"Unknown difficulty {Difficulty} on {Id}")
        };
        return new(Id, name, GameMode.StartsWith("Solo", StringComparison.Ordinal) ? GameMode[4..] : GameMode,
            Realm.Stars.Value, Realm.LeaderboardStatus, Realm.RankedAt?.UtcDateTime, TotalScores, MaxScore);
    }
}

public record ApiRealm(int RealmId, string RealmName, string LeaderboardStatus,
    double? Stars, DateTimeOffset? RankedAt);
