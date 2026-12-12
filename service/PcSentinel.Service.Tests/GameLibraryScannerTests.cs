using System.Text;
using System.Text.Json;
using Microsoft.Extensions.Logging.Abstractions;
using PcSentinel.Service.Context;
using PcSentinel.Service.Contracts;
using PcSentinel.Service.Control;
using PcSentinel.Service.Persistence;
using PcSentinel.Service.Server;

namespace PcSentinel.Service.Tests;

public class GameLibraryScannerTests
{
    [Fact]
    public void LeAsBibliotecasEOManifestoDaSteam()
    {
        const string vdf = """
            "libraryfolders"
            {
                "0" { "path"  "C:\\Program Files (x86)\\Steam"  "apps" { "730" "1" } }
                "1" { "path"  "D:\\SteamLibrary" }
            }
            """;
        Assert.Equal([@"C:\Program Files (x86)\Steam", @"D:\SteamLibrary"], GameLibraryScanner.ParseLibraryFolders(vdf));

        const string acf = """
            "AppState"
            {
                "appid"       "730"
                "name"        "Counter-Strike 2"
                "installdir"  "Counter-Strike Global Offensive"
            }
            """;
        Assert.Equal(("730", "Counter-Strike 2", "Counter-Strike Global Offensive"), GameLibraryScanner.ParseAppManifest(acf));
    }

    [Theory]
    [InlineData("Counter-Strike 2", "Counter-Strike Global Offensive", "cs2",
        @"game\bin\win64\cs2.exe:400000|game\bin\win64\crashhandler.exe:900000|bin\win64\steam_api_helper.exe:10")]
    [InlineData("skate.", "Skate", "skate",
        @"EAAntiCheat.Installer.exe:315000000|Skate.exe:162000000|EAAntiCheat.GameServiceLauncher.exe:19000000")]
    [InlineData("Euro Truck Simulator 2", "Euro Truck Simulator 2", "eurotrucks2",
        @"bin\win_x64\eurotrucks2.exe:30000000|bin\win_x86\eurotrucks2.exe:25000000|bin\win_x64\crashpad_handler.exe:5")]
    [InlineData("Wallpaper Engine", "wallpaper_engine", "wallpaper64",
        @"bin\unittestsceneeditor32.exe:50000000|bin\resourcecompiler64.exe:7000000|wallpaper64.exe:6000000|launcher.exe:1")]
    [InlineData("ARC Raiders", "Arc Raiders", "pioneergame-win64-shipping",
        @"PioneerGame.exe:2000000|PioneerGame\Binaries\Win64\PioneerGame-Win64-Shipping.exe:200000000|EasyAntiCheat\EasyAntiCheat_EOS_Setup.exe:1")]
    public void EscolheOExecutavelPrincipalDoJogo(string name, string dir, string expected, string files)
    {
        var exes = files.Split('|').Select(f => f.Split(':')).Select(p => (p[0], long.Parse(p[1])));
        Assert.Equal(expected, GameLibraryScanner.PickMainExe(name, dir, exes));
    }

    [Fact]
    public void SemExecutavelValidoNaoHaJogo()
    {
        Assert.Null(GameLibraryScanner.PickMainExe("Jogo", "Jogo", []));
        Assert.Null(GameLibraryScanner.PickMainExe("Jogo", "Jogo", [(@"_CommonRedist\VC_redist.x64.exe", 18_000_000L)]));
    }

    [Fact]
    public void LeOManifestoDaEpic()
    {
        var game = GameLibraryScanner.ParseEpicManifest("""
            { "DisplayName": "Fortnite", "LaunchExecutable": "FortniteGame/Binaries/Win64/FortniteClient-Win64-Shipping.exe",
              "bIsIncompleteInstall": false, "bIsApplication": true }
            """);
        Assert.Equal(new InstalledGame("Fortnite", GameLibraryScanner.Epic, "fortniteclient-win64-shipping"), game);

        Assert.Null(GameLibraryScanner.ParseEpicManifest("""{ "DisplayName": "X", "LaunchExecutable": "x.exe", "bIsIncompleteInstall": true }"""));
        Assert.Null(GameLibraryScanner.ParseEpicManifest("""{ "DisplayName": "Plugin", "LaunchExecutable": "", "bIsApplication": false }"""));
        Assert.Null(GameLibraryScanner.ParseEpicManifest("não é json"));
    }

    [Fact]
    public void VarreAsPastasDaSteamEDaEpic()
    {
        string root = Path.Combine(Path.GetTempPath(), $"pcs-games-{Guid.NewGuid():N}");
        try
        {
            string steam = Path.Combine(root, "Steam");
            string library = Path.Combine(root, "SteamLibrary");
            string epic = Path.Combine(root, "Manifests");
            Directory.CreateDirectory(Path.Combine(steam, "steamapps"));
            Directory.CreateDirectory(epic);
            File.WriteAllText(Path.Combine(steam, "steamapps", "libraryfolders.vdf"),
                $"\"libraryfolders\" {{ \"1\" {{ \"path\" \"{library.Replace(@"\", @"\\")}\" }} }}");

            WriteSteamGame(library, "730", "Counter-Strike 2", "Counter-Strike Global Offensive", @"game\bin\win64\cs2.exe");
            WriteSteamGame(steam, "228980", "Steamworks Common Redistributables", "Steamworks Shared", @"_CommonRedist\x.exe");
            WriteSteamGame(steam, "999", "Baixando", "Baixando", exe: null); // download sem nenhum .exe ainda
            File.WriteAllText(Path.Combine(epic, "a.item"), """
                { "DisplayName": "Rocket League", "LaunchExecutable": "Binaries/Win64/RocketLeague.exe" }
                """);

            var games = new GameLibraryScanner(steam, epic).Scan();

            Assert.Equal(
                [
                    new InstalledGame("Counter-Strike 2", GameLibraryScanner.Steam, "cs2"),
                    new InstalledGame("Rocket League", GameLibraryScanner.Epic, "rocketleague"),
                ],
                games);
        }
        finally
        {
            Directory.Delete(root, recursive: true);
        }
    }

    [Fact]
    public void SemSteamNemEpicAListaFicaVazia()
    {
        Assert.Empty(new GameLibraryScanner(null, null).Scan());
        Assert.Empty(new GameLibraryScanner(@"Z:\nao\existe", @"Z:\nao\existe").Scan());
    }

    [Fact]
    public async Task ComandoMostraOPerfilDeCadaJogo()
    {
        var db = new TelemetryDb(":memory:");
        var rules = new ProfileRuleStore(db);
        rules.Set("skate", Profiles.CompetitiveFps);
        IReadOnlyList<InstalledGame> installed =
        [
            new("Counter-Strike 2", GameLibraryScanner.Steam, "cs2"),
            new("skate.", GameLibraryScanner.Steam, "skate"),
            new("ARC Raiders", GameLibraryScanner.Steam, "pioneergame-win64-shipping"),
        ];
        var handler = new CommandHandler(
            new StutterBuster(), db, new EnergySettings(), NullLogger<CommandHandler>.Instance,
            profileRules: rules, gameScanner: () => installed);

        var result = await Send(handler, isLocal: true);
        Assert.True(result.Ok, result.Error);
        var games = JsonSerializer.SerializeToElement(result.Data, Protocol.Json).GetProperty("games");

        // Na lista fixa: sem regra, sugere o perfil da lista
        Assert.Equal("cs2", games[0].GetProperty("exe").GetString());
        Assert.Equal(JsonValueKind.Null, games[0].GetProperty("rule").ValueKind);
        Assert.Equal(Profiles.CompetitiveFps, games[0].GetProperty("builtin").GetString());
        Assert.Equal(Profiles.CompetitiveFps, games[0].GetProperty("suggested").GetString());
        // Com regra do usuário: a regra vale
        Assert.Equal(Profiles.CompetitiveFps, games[1].GetProperty("rule").GetString());
        Assert.Equal(Profiles.CompetitiveFps, games[1].GetProperty("suggested").GetString());
        // Desconhecido: sugere jogo pesado
        Assert.Equal(JsonValueKind.Null, games[2].GetProperty("builtin").ValueKind);
        Assert.Equal(Profiles.AaaGraphics, games[2].GetProperty("suggested").GetString());
        Assert.Equal("STEAM", games[2].GetProperty("store").GetString());

        // Pela rede (celular) não: a lista de jogos instalados fica no PC
        var remote = await Send(handler, isLocal: false);
        Assert.False(remote.Ok);
        Assert.Contains("só no app do próprio PC", remote.Error);
    }

    private static Task<CommandResult> Send(CommandHandler handler, bool isLocal) =>
        handler.HandleAsync(
            Encoding.UTF8.GetBytes("""{"v":2,"type":"command","id":"r","action":"DETECT_GAMES","params":{}}"""),
            CancellationToken.None,
            isLocal);

    private static void WriteSteamGame(string library, string appId, string name, string dir, string? exe)
    {
        string steamapps = Path.Combine(library, "steamapps");
        Directory.CreateDirectory(Path.Combine(steamapps, "common", dir));
        File.WriteAllText(Path.Combine(steamapps, $"appmanifest_{appId}.acf"),
            $"\"AppState\" {{ \"appid\" \"{appId}\" \"name\" \"{name}\" \"installdir\" \"{dir}\" }}");
        if (exe is null) return;
        string path = Path.Combine(steamapps, "common", dir, exe);
        Directory.CreateDirectory(Path.GetDirectoryName(path)!);
        File.WriteAllBytes(path, new byte[1024]);
    }
}
