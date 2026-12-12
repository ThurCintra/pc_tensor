using System.Diagnostics;
using PcSentinel.Service.Contracts;
using PcSentinel.Service.Native;

namespace PcSentinel.Service.Context;

/// <summary>
/// Game-Sense: descobre o executável da janela em primeiro plano (GetForegroundWindow +
/// GetWindowThreadProcessId) e o classifica num perfil de uso.
/// Funciona só na sessão do usuário: um serviço do Windows (sessão 0) não enxerga as janelas.
/// </summary>
public sealed class ForegroundProfiler
{
    private static readonly HashSet<string> CompetitiveFps = new(StringComparer.OrdinalIgnoreCase)
    {
        "cs2", "csgo", "valorant", "valorant-win64-shipping", "r5apex", "r5apex_dx12", "overwatch",
        "rainbowsix", "rainbowsix_vulkan", "fortniteclient-win64-shipping", "cod", "modernwarfare",
        "deltaforceclient-win64-shipping", "thefinals", "marvel-win64-shipping", "pubg", "tslgame",
        "leagueoflegends", "league of legends", "dota2", "rocketleague", "splitgate",
    };

    private static readonly HashSet<string> AaaGraphics = new(StringComparer.OrdinalIgnoreCase)
    {
        "cyberpunk2077", "rdr2", "eldenring", "starfield", "hogwartslegacy", "witcher3", "alanwake2",
        "blackmythwukong", "b1-win64-shipping", "baldursgate3", "bg3", "bg3_dx11", "forzahorizon5",
        "msfs", "flightsimulator", "gta5", "gta5_enhanced", "re4", "monsterhunterwilds", "indianajones",
    };

    private static readonly HashSet<string> DevWorkstation = new(StringComparer.OrdinalIgnoreCase)
    {
        "code", "devenv", "rider64", "idea64", "pycharm64", "webstorm64", "clion64", "goland64",
        "windowsterminal", "wt", "powershell", "pwsh", "cmd", "blender", "unity", "unrealeditor",
        "docker desktop", "postman", "sublime_text", "notepad++", "cursor", "zed", "androidstudio64",
    };

    /// <summary>
    /// Executáveis que representam "nenhum app em foco": área de trabalho, menu Iniciar e o próprio PC Sentinel
    /// (instalado ou em desenvolvimento). Olhando o Pit Wall no PC, a GPU que desenha a página passava de 70% e
    /// o app se classificava como jogo AAA.
    /// </summary>
    private static readonly HashSet<string> Shell = new(StringComparer.OrdinalIgnoreCase)
    {
        "explorer", "searchhost", "startmenuexperiencehost", "shellexperiencehost", "lockapp",
        "pc sentinel", "electron",
    };

    /// <summary>Uso de GPU a partir do qual um jogo desconhecido passa a ser tratado como AAA.</summary>
    public const double HeavyGpuLoadPct = 70;

    /// <summary>
    /// Já tratado como AAA, só volta a "uso leve" abaixo disso. Sem essa folga, uma GPU oscilando em volta de
    /// 70% trocava o perfil (e o layout do Pit Wall) várias vezes por segundo.
    /// </summary>
    public const double LightGpuLoadPct = 40;

    private readonly ProfileStabilizer _stabilizer = new();
    private readonly ProfileRuleStore _rules;
    private readonly Func<(string? Exe, int? Pid)> _foreground;
    private string? _lastExe;
    private bool _heavy;

    /// <param name="rules">Regras do usuário (comando SET_PROFILE_RULE); valem antes das listas fixas.</param>
    public ForegroundProfiler(ProfileRuleStore? rules = null)
        : this(rules, GetForegroundProcess)
    {
    }

    /// <summary>Para testes: o app em foco vem de fora (a janela em foco da máquina de teste é imprevisível).</summary>
    internal ForegroundProfiler(ProfileRuleStore? rules, Func<(string? Exe, int? Pid)> foreground)
    {
        _rules = rules ?? new ProfileRuleStore();
        _foreground = foreground;
    }

    public ContextData Detect(double? gpuLoadPct, double timestampS)
    {
        var (exe, pid) = _foreground();
        if (!string.Equals(exe, _lastExe, StringComparison.OrdinalIgnoreCase))
        {
            _lastExe = exe;
            _heavy = false; // outro app em foco: a histerese recomeça
        }

        string observed = Classify(exe, gpuLoadPct, _heavy, _rules);
        _heavy = observed == Profiles.AaaGraphics;
        return new ContextData(_stabilizer.Update(observed, timestampS), exe is null ? null : exe + ".exe", pid);
    }

    /// <param name="wasHeavy">O app desconhecido em foco já estava sendo tratado como AAA (histerese).</param>
    /// <param name="rules">
    /// Regras do usuário: vencem tudo, inclusive as listas fixas e a regra da GPU (quem conhece o próprio jogo é ele).
    /// </param>
    public static string Classify(string? exe, double? gpuLoadPct, bool wasHeavy = false, ProfileRuleStore? rules = null)
    {
        if (exe is null) return Profiles.Idle;
        if (rules is not null && rules.TryGet(ProfileRuleStore.Normalize(exe), out string custom)) return custom;
        if (Shell.Contains(exe)) return Profiles.Idle;
        if (BuiltinProfile(exe) is string builtin) return builtin;
        double threshold = wasHeavy ? LightGpuLoadPct : HeavyGpuLoadPct;
        return gpuLoadPct >= threshold ? Profiles.AaaGraphics : Profiles.Idle;
    }

    /// <summary>Perfil que as listas fixas dão a um executável (sem .exe), ou null se ele não está em nenhuma.</summary>
    public static string? BuiltinProfile(string? exe)
    {
        if (exe is null) return null;
        if (CompetitiveFps.Contains(exe)) return Profiles.CompetitiveFps;
        if (AaaGraphics.Contains(exe)) return Profiles.AaaGraphics;
        if (DevWorkstation.Contains(exe)) return Profiles.DevWorkstation;
        return null;
    }

    /// <summary>Nome do executável (sem .exe) e PID da janela em foco, ou (null, null).</summary>
    public static (string? Exe, int? Pid) GetForegroundProcess()
    {
        nint hwnd = NativeMethods.GetForegroundWindow();
        if (hwnd == 0) return (null, null);
        NativeMethods.GetWindowThreadProcessId(hwnd, out uint pid);
        if (pid == 0) return (null, null);

        try
        {
            using var process = Process.GetProcessById((int)pid);
            return (process.ProcessName, (int)pid);
        }
        catch (ArgumentException)
        {
            return (null, null); // processo encerrou entre as duas chamadas
        }
    }
}
