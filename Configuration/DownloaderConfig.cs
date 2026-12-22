using System.Text.Json;
using System.Text.Json.Serialization;

[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
public record DownloaderConfig(int MaxConcurrency = 4, int PageSize = 100,
    int RequestTimeoutSeconds = 30, int MaxRetries = 3, string DatabaseDirectory = "Database",
    bool WriteIndented = false, bool EnableLogging = true)
{
    public static DownloaderConfig Load(string root)
    {
        var path = Path.Combine(root, "config.json");
        var options = new JsonSerializerOptions(JsonSerializerDefaults.Web) { WriteIndented = true };
        if (!File.Exists(path))
            File.WriteAllText(path, JsonSerializer.Serialize(new DownloaderConfig(), options));
        // Accept old configs without writing the retired setting into new ones.
        var settings = System.Text.Json.Nodes.JsonNode.Parse(File.ReadAllBytes(path))?.AsObject()
            ?? throw new InvalidDataException("Empty config.json");
        settings.Remove("sharedDbUrl");
        settings.Remove("SharedDbUrl");
        var config = settings.Deserialize<DownloaderConfig>(options)
            ?? throw new InvalidDataException("Empty config.json");
        if (config.MaxConcurrency < 1 || config.PageSize is < 1 or > 100 ||
            config.RequestTimeoutSeconds is < 1 or > 2147483 || config.MaxRetries < 0 ||
            string.IsNullOrWhiteSpace(config.DatabaseDirectory))
            throw new InvalidDataException("config.json requires maxConcurrency >= 1, pageSize 1..100, requestTimeoutSeconds 1..2147483, maxRetries >= 0 and a databaseDirectory.");
        return config;
    }
}
