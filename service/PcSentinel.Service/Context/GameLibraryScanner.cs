using System.Text.Json;
using System.Text.RegularExpressions;
using Microsoft.Win32;

namespace PcSentinel.Service.Context;

/// <summary>Jogo instalado: nome da loja, loja ("STEAM" ou "EPIC") e executável como o profiler o enxerga.</summary>
public sealed record InstalledGame(string Name, string Store, string Exe);

/// <summary>
/// Encontra os jogos instalados pela Steam e pela Epic, para o usuário criar o perfil de cada um com um clique.
/// - Steam: bibliotecas de steamapps\libraryfolders.vdf e um appmanifest_*.acf por jogo. O manifesto não diz qual
///   é o executável, então ele é escolhido na pasta do jogo (veja <see cref="PickMainExe"/>). Jogo sem nenhum .exe
///   (download incompleto) fica de fora.
/// - Epic: os manifestos .item de ProgramData trazem o executável exato (LaunchExecutable).
/// Só lê arquivos; nada é executado.
/// </summary>
public sealed partial class GameLibraryScanner(string? steamPath, string? epicManifestsDir)
{
    public const string Steam = "STEAM";
    public const string Epic = "EPIC";

    /// <summary>Subpastas olhadas dentro da pasta do jogo (ex.: game\bin\win64\cs2.exe são 3).</summary>
    private const int MaxExeDepth = 4;

    /// <summary>Apps da Steam que não são jogos (pacotes de bibliotecas redistribuíveis).</summary>
    private static readonly HashSet<string> IgnoredSteamApps = ["228980"];

    /// <summary>Steam e Epic deste usuário, pelos caminhos que as próprias lojas gravam.</summary>
    public static GameLibraryScanner ForCurrentUser()
    {
        string? steam = null;
        try
        {
            using var key = Registry.CurrentUser.OpenSubKey(@"Software\Valve\Steam");
            steam = key?.GetValue("SteamPath") as string;
        }
        catch (Exception ex) when (ex is System.Security.SecurityException or UnauthorizedAccessException)
        {
        }
        string epic = Path.Combine(
            Environment.GetFolderPath(Environment.SpecialFolder.CommonApplicationData),
            "Epic", "EpicGamesLauncher", "Data", "Manifests");
        return new GameLibraryScanner(steam, epic);
    }

    public IReadOnlyList<InstalledGame> Scan()
    {
        var games = new List<InstalledGame>();
        games.AddRange(ScanSteam());
        games.AddRange(ScanEpic());
        // O mesmo executável em duas lojas (ou duas bibliotecas) aparece uma vez só
        return games
            .GroupBy(g => g.Exe, StringComparer.OrdinalIgnoreCase)
            .Select(g => g.First())
            .OrderBy(g => g.Name, StringComparer.CurrentCultureIgnoreCase)
            .ToList();
    }

    private IEnumerable<InstalledGame> ScanSteam()
    {
        if (string.IsNullOrWhiteSpace(steamPath)) yield break;
        string root = Path.GetFullPath(steamPath.Replace('/', '\\'));
        var libraries = new List<string> { root };
        string vdf = Path.Combine(root, "steamapps", "libraryfolders.vdf");
        if (File.Exists(vdf)) libraries.AddRange(ParseLibraryFolders(ReadText(vdf)));

        foreach (string library in libraries.Distinct(StringComparer.OrdinalIgnoreCase))
        {
            string steamapps = Path.Combine(library, "steamapps");
            if (!Directory.Exists(steamapps)) continue;
            foreach (string manifest in SafeFiles(steamapps, "appmanifest_*.acf", 0))
            {
                var (appId, name, installDir) = ParseAppManifest(ReadText(manifest));
                if (name is null || installDir is null || (appId is not null && IgnoredSteamApps.Contains(appId))) continue;
                string gameDir = Path.Combine(steamapps, "common", installDir);
                if (!Directory.Exists(gameDir)) continue;

                var exes = SafeFiles(gameDir, "*.exe", MaxExeDepth)
                    .Select(f => (Path.GetRelativePath(gameDir, f), SafeLength(f)));
                if (PickMainExe(name, installDir, exes) is string exe) yield return new InstalledGame(name, Steam, exe);
            }
        }
    }

    private IEnumerable<InstalledGame> ScanEpic()
    {
        if (string.IsNullOrWhiteSpace(epicManifestsDir) || !Directory.Exists(epicManifestsDir)) yield break;
        foreach (string item in SafeFiles(epicManifestsDir, "*.item", 0))
        {
            if (ParseEpicManifest(ReadText(item)) is { } game) yield return game;
        }
    }

    /// <summary>Caminhos das bibliotecas ("path" "D:\\SteamLibrary") do libraryfolders.vdf.</summary>
    internal static IReadOnlyList<string> ParseLibraryFolders(string vdf) =>
        VdfPath().Matches(vdf).Select(m => Unescape(m.Groups[1].Value)).Where(p => p.Length > 0).ToList();

    internal static (string? AppId, string? Name, string? InstallDir) ParseAppManifest(string acf)
    {
        string? Field(string key)
        {
            var m = Regex.Match(acf, $"\"{key}\"\\s+\"([^\"]*)\"", RegexOptions.IgnoreCase);
            return m.Success && m.Groups[1].Value.Length > 0 ? Unescape(m.Groups[1].Value) : null;
        }
        return (Field("appid"), Field("name"), Field("installdir"));
    }

    /// <summary>Manifesto .item da Epic: jogo instalado por completo e com executável, ou null.</summary>
    internal static InstalledGame? ParseEpicManifest(string json)
    {
        try
        {
            using var doc = JsonDocument.Parse(json);
            var root = doc.RootElement;
            string? name = Str(root, "DisplayName");
            string? launch = Str(root, "LaunchExecutable");
            if (name is null || launch is null) return null;
            if (root.TryGetProperty("bIsIncompleteInstall", out var inc) && inc.ValueKind == JsonValueKind.True) return null;
            if (root.TryGetProperty("bIsApplication", out var app) && app.ValueKind == JsonValueKind.False) return null;
            string? exe = ProfileRuleStore.Normalize(launch);
            return exe is null ? null : new InstalledGame(name, Epic, exe);
        }
        catch (JsonException)
        {
            return null;
        }

        static string? Str(JsonElement e, string key) =>
            e.TryGetProperty(key, out var v) && v.ValueKind == JsonValueKind.String && v.GetString() is { Length: > 0 } s
                ? s
                : null;
    }

    /// <summary>
    /// Executável principal de um jogo da Steam, entre os .exe da pasta (caminho relativo e tamanho). Descarta
    /// instaladores, relatórios de erro, antitrapaça, launchers e ferramentas; entre os que sobram, prefere o que
    /// lembra o nome do jogo ("Skate.exe" para "skate.", "cs2.exe" para "Counter-Strike 2"), depois o binário do
    /// Unreal Engine (o "Jogo.exe" da raiz só abre o "Jogo-Win64-Shipping.exe", que é o processo em primeiro plano),
    /// depois o mais perto da raiz e por fim o maior. Devolve o nome sem ".exe", em minúsculas, ou null se não houver candidato.
    /// </summary>
    internal static string? PickMainExe(string gameName, string installDir, IEnumerable<(string RelativePath, long Size)> exes)
    {
        var hints = NameHints(gameName).Concat(NameHints(installDir)).Distinct().ToList();
        var best = exes
            .Select(e => (e.RelativePath, e.Size, Name: Path.GetFileNameWithoutExtension(e.RelativePath)))
            .Where(e => ProfileRuleStore.Normalize(e.Name) is not null && !NotTheGame().IsMatch(e.Name))
            .OrderByDescending(e => LooksLike(e.Name, hints))
            .ThenByDescending(e => e.Name.EndsWith("-shipping", StringComparison.OrdinalIgnoreCase))
            .ThenBy(e => e.RelativePath.Count(c => c is '\\' or '/'))
            .ThenByDescending(e => e.Size)
            .FirstOrDefault();
        return best.Name is null ? null : ProfileRuleStore.Normalize(best.Name);
    }

    /// <summary>Pedaços do nome que um executável costuma ter: palavras com 3+ letras e a sigla ("cs2", "ets2").</summary>
    private static IEnumerable<string> NameHints(string name)
    {
        var words = Words().Matches(name.ToLowerInvariant()).Select(m => m.Value).ToList();
        foreach (string w in words.Where(w => w.Length >= 3)) yield return w;
        if (words.Count >= 2) yield return string.Concat(words.Select(w => char.IsDigit(w[0]) ? w : w[..1]));
    }

    private static bool LooksLike(string exeName, IReadOnlyList<string> hints)
    {
        string exe = new(exeName.ToLowerInvariant().Where(char.IsLetterOrDigit).ToArray());
        return exe.Length > 0 && hints.Any(h => exe.Contains(h) || (exe.Length >= 3 && h.Contains(exe)));
    }

    private static IEnumerable<string> SafeFiles(string dir, string pattern, int depth)
    {
        try
        {
            return Directory.EnumerateFiles(dir, pattern, new EnumerationOptions
            {
                RecurseSubdirectories = depth > 0,
                MaxRecursionDepth = depth,
                IgnoreInaccessible = true,
                AttributesToSkip = FileAttributes.ReparsePoint,
            }).ToList();
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
        {
            return [];
        }
    }

    private static long SafeLength(string file)
    {
        try
        {
            return new FileInfo(file).Length;
        }
        catch (IOException)
        {
            return 0;
        }
    }

    private static string ReadText(string file)
    {
        try
        {
            return File.ReadAllText(file);
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
        {
            return "";
        }
    }

    private static string Unescape(string value) => value.Replace(@"\\", @"\");

    [GeneratedRegex("\"path\"\\s+\"([^\"]*)\"", RegexOptions.IgnoreCase)]
    private static partial Regex VdfPath();

    [GeneratedRegex("[a-z0-9]+")]
    private static partial Regex Words();

    [GeneratedRegex(
        "crash|report|setup|install|unins|redist|dxsetup|directx|dotnet|prereq|anticheat|start_protected_game|" +
        "battleye|beservice|launcher|helper|update|patch|webhelper|subprocess|editor|unittest|compiler|benchmark|" +
        "config|settings|server|uploader|repair|cleanup|^cef|python|^7z|vulkan",
        RegexOptions.IgnoreCase)]
    private static partial Regex NotTheGame();
}
