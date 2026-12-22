using System.Diagnostics;

public static class ViewerBuild
{
    public static async Task<bool> RunAsync(string root, string database, CancellationToken token)
    {
        var project = Path.GetFullPath(Path.Combine(root, ".."));
        var viewer = Path.Combine(project, "Viewer");
        var script = Path.Combine(viewer, "build.mjs");
        // Standalone copies and regular users without the development dependencies only need PlaylistData.
        if (!File.Exists(script) || !Directory.Exists(Path.Combine(viewer, "node_modules")))
            return false;
        if (!Path.GetFullPath(root).TrimEnd(Path.DirectorySeparatorChar).Equals(
                Path.Combine(project, "dist"), StringComparison.OrdinalIgnoreCase) ||
            !Path.TrimEndingDirectorySeparator(Path.GetFullPath(database)).Equals(
                Path.Combine(project, "dist", "Database"), StringComparison.OrdinalIgnoreCase))
            return false;

        token.ThrowIfCancellationRequested();
        var start = new ProcessStartInfo("node.exe")
        {
            WorkingDirectory = project,
            UseShellExecute = false,
            RedirectStandardError = true,
            ArgumentList = { script }
        };
        using var process = Process.Start(start) ?? throw new IOException("Unable to start Node.js.");
        var errors = process.StandardError.ReadToEndAsync();
        try { await process.WaitForExitAsync(token); }
        catch (OperationCanceledException)
        {
            if (!process.HasExited) process.Kill(entireProcessTree: true);
            await process.WaitForExitAsync();
            throw;
        }
        var detail = await errors;
        if (process.ExitCode != 0)
            throw new IOException($"Viewer build exited with {process.ExitCode}: {detail}");
        return true;
    }
}
