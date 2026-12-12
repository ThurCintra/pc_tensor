const { execFile } = require('child_process');

const APPROVED_BASE = 'Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\StartupApproved';

/**
 * Onde cada programa da inicialização fica e onde o Windows guarda se ele está ativado. São os mesmos lugares que o
 * Gerenciador de Tarefas lê e grava na aba Inicializar: desativar aqui aparece desativado lá, e vice-versa.
 */
const LOCATIONS = {
  HKCU_RUN: `HKCU\\${APPROVED_BASE}\\Run`,
  HKLM_RUN: `HKLM\\${APPROVED_BASE}\\Run`,
  HKLM_RUN32: `HKLM\\${APPROVED_BASE}\\Run32`,
  USER_FOLDER: `HKCU\\${APPROVED_BASE}\\StartupFolder`,
  COMMON_FOLDER: `HKLM\\${APPROVED_BASE}\\StartupFolder`,
};

/** Valores de StartupApproved (12 bytes, como o Gerenciador de Tarefas): byte 0 par = ativado, ímpar = desativado. */
const APPROVED_VALUE = { enabled: '020000000000000000000000', disabled: '030000000000000000000000' };

/**
 * Apps conhecidos por pesar na inicialização e que ninguém precisa abrir junto com o Windows: launchers de jogos,
 * chat, música e afins. É uma lista fixa do PC Sentinel, não uma medição: o Windows não expõe o "impacto" que o
 * Gerenciador de Tarefas mostra. Drivers, antivírus, antitrapaça e acesso remoto ficam de fora de propósito.
 */
const HEAVY_APPS = {
  'steam.exe': 'Steam',
  'epicgameslauncher.exe': 'Epic Games Launcher',
  'riotclientservices.exe': 'Riot Client',
  'battle.net.exe': 'Battle.net',
  'battle.net launcher.exe': 'Battle.net',
  'eadesktop.exe': 'EA app',
  'origin.exe': 'Origin',
  'upc.exe': 'Ubisoft Connect',
  'ubisoftconnect.exe': 'Ubisoft Connect',
  'galaxyclient.exe': 'GOG Galaxy',
  'lunar client.exe': 'Lunar Client',
  'robloxplayerbeta.exe': 'Roblox',
  'overwolf.exe': 'Overwolf',
  'discord.exe': 'Discord',
  'spotify.exe': 'Spotify',
  'teams.exe': 'Microsoft Teams',
  'ms-teams.exe': 'Microsoft Teams',
  'skype.exe': 'Skype',
  'zoom.exe': 'Zoom',
  'whatsapp.exe': 'WhatsApp',
  'telegram.exe': 'Telegram',
  'docker desktop.exe': 'Docker Desktop',
  'creative cloud.exe': 'Adobe Creative Cloud',
  'ccleaner64.exe': 'CCleaner',
  'utorrent.exe': 'uTorrent',
  'qbittorrent.exe': 'qBittorrent',
};

const LIST_SCRIPT = `
$ErrorActionPreference = 'SilentlyContinue'
$ProgressPreference = 'SilentlyContinue'
$approvedBase = 'Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\StartupApproved'
$sources = @(
  @{ location = 'HKCU_RUN'; key = 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Run'; approved = "HKCU:\\$approvedBase\\Run" },
  @{ location = 'HKLM_RUN'; key = 'HKLM:\\Software\\Microsoft\\Windows\\CurrentVersion\\Run'; approved = "HKLM:\\$approvedBase\\Run" },
  @{ location = 'HKLM_RUN32'; key = 'HKLM:\\Software\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Run'; approved = "HKLM:\\$approvedBase\\Run32" }
)
function Get-Enabled($approvedKey, $name) {
  $v = (Get-ItemProperty -LiteralPath $approvedKey -Name $name).$name
  if ($null -eq $v -or $v.Length -lt 1) { return $true }
  return (($v[0] -band 1) -eq 0)
}
$out = @()
foreach ($s in $sources) {
  $item = Get-Item -LiteralPath $s.key
  if ($null -eq $item) { continue }
  foreach ($name in $item.GetValueNames()) {
    if ([string]::IsNullOrEmpty($name)) { continue }
    $out += [pscustomobject]@{ location = $s.location; name = $name; command = [string]$item.GetValue($name); enabled = (Get-Enabled $s.approved $name) }
  }
}
$folders = @(
  @{ location = 'USER_FOLDER'; path = [Environment]::GetFolderPath('Startup'); approved = "HKCU:\\$approvedBase\\StartupFolder" },
  @{ location = 'COMMON_FOLDER'; path = [Environment]::GetFolderPath('CommonStartup'); approved = "HKLM:\\$approvedBase\\StartupFolder" }
)
$shell = New-Object -ComObject WScript.Shell
foreach ($f in $folders) {
  Get-ChildItem -LiteralPath $f.path -File | Where-Object { $_.Name -ne 'desktop.ini' } | ForEach-Object {
    $target = $_.FullName
    if ($_.Extension -eq '.lnk') { $lnk = $shell.CreateShortcut($_.FullName); if ($lnk.TargetPath) { $target = ('"' + $lnk.TargetPath + '" ' + $lnk.Arguments).Trim() } }
    $out += [pscustomobject]@{ location = $f.location; name = $_.Name; command = $target; enabled = (Get-Enabled $f.approved $_.Name) }
  }
}
ConvertTo-Json -InputObject @($out) -Compress
`;

/** -EncodedCommand (UTF-16LE em base64): o Windows PowerShell 5.1 estraga aspas internas passadas em -Command. */
const ENCODED_LIST_SCRIPT = Buffer.from(LIST_SCRIPT, 'utf16le').toString('base64');

/**
 * Nome do executável (minúsculo, sem pasta) de uma linha de comando da inicialização. Entende caminho entre aspas,
 * caminho com espaços sem aspas e o Update.exe do Squirrel (`Update.exe --processStart Discord.exe`).
 */
function executableName(command) {
  const text = String(command || '').trim();
  let path;
  if (text.startsWith('"')) {
    path = text.slice(1, text.indexOf('"', 1) > 0 ? text.indexOf('"', 1) : undefined);
  } else {
    const match = /^(.*?\.exe)\b/i.exec(text);
    path = match ? match[1] : text.split(/\s+/)[0];
  }
  let exe = path.split(/[\\/]/).pop().toLowerCase();
  if (exe === 'update.exe') {
    const started = /--processStart\s+"?([^"\s]+\.exe)/i.exec(text);
    if (started) exe = started[1].toLowerCase();
  }
  return exe;
}

/** Converte a saída do script na lista mostrada pela tela, descartando entradas malformadas. */
function parseStartupOutput(stdout) {
  let data;
  try {
    data = JSON.parse(String(stdout || '').trim() || '[]');
  } catch {
    return [];
  }
  const list = Array.isArray(data) ? data : [data];
  const apps = [];
  for (const item of list) {
    if (!item || !LOCATIONS[item.location] || typeof item.name !== 'string' || !item.name) continue;
    const exe = executableName(item.command);
    const knownName = HEAVY_APPS[exe] ?? null;
    const enabled = item.enabled !== false;
    apps.push({
      id: `${item.location}:${item.name}`,
      location: item.location,
      name: knownName ?? item.name.replace(/\.lnk$/i, ''),
      entryName: item.name,
      command: typeof item.command === 'string' ? item.command : '',
      exe,
      enabled,
      // Só "alto" quando está na lista; o resto fica sem classificação em vez de um palpite
      impact: knownName ? 'high' : null,
      recommended: Boolean(knownName) && enabled,
    });
  }
  // Recomendados primeiro, depois os ativos e por fim os desativados, cada grupo em ordem alfabética
  const rank = (a) => (a.recommended ? 0 : a.enabled ? 1 : 2);
  return apps.sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name, 'pt-BR'));
}

function accessDenied(stderr) {
  return /acesso negado|access is denied/i.test(String(stderr || ''));
}

/**
 * Programas que abrem com o Windows. Desativar grava o mesmo valor que o Gerenciador de Tarefas grava
 * (StartupApproved) e não apaga a entrada: dá para reativar aqui ou no Gerenciador de Tarefas.
 * Só altera itens que acabou de listar; nada vindo da tela vira caminho de registro.
 */
class StartupAppsManager {
  constructor({ execFileFn = execFile, platform = process.platform } = {}) {
    this.execFileFn = execFileFn;
    this.platform = platform;
  }

  run(cmd, args) {
    return new Promise((resolve) => {
      this.execFileFn(cmd, args, { windowsHide: true, timeout: 20_000 }, (error, stdout, stderr) =>
        resolve({ error, stdout, stderr }),
      );
    });
  }

  async list() {
    if (this.platform !== 'win32') return [];
    const { error, stdout } = await this.run('powershell.exe', [
      '-NoProfile',
      '-NonInteractive',
      '-ExecutionPolicy',
      'Bypass',
      '-EncodedCommand',
      ENCODED_LIST_SCRIPT,
    ]);
    if (error) throw new Error('Não foi possível ler os programas da inicialização.');
    return parseStartupOutput(stdout);
  }

  async write(app, enabled) {
    const { error, stderr } = await this.run('reg', [
      'add',
      LOCATIONS[app.location],
      '/v',
      app.entryName,
      '/t',
      'REG_BINARY',
      '/d',
      enabled ? APPROVED_VALUE.enabled : APPROVED_VALUE.disabled,
      '/f',
      '/reg:64',
    ]);
    if (!error) return;
    if (app.location.startsWith('HKLM') || app.location === 'COMMON_FOLDER' || accessDenied(stderr)) {
      throw new Error(`${app.name} vale para todos os usuários: abra o PC Sentinel como administrador para alterar.`);
    }
    throw new Error(`Não foi possível alterar ${app.name}.`);
  }

  /** Ativa ou desativa um item pelo id da lista atual. Devolve a lista atualizada. */
  async setEnabled(id, enabled) {
    if (typeof id !== 'string' || typeof enabled !== 'boolean') throw new Error('Pedido inválido.');
    const apps = await this.list();
    const app = apps.find((a) => a.id === id);
    if (!app) throw new Error('Esse programa não está mais na inicialização. Atualize a lista.');
    if (app.enabled !== enabled) await this.write(app, enabled);
    return this.list();
  }

  /** Desativa todos os recomendados de uma vez; um que falhe não impede os outros. */
  async disableRecommended() {
    const apps = await this.list();
    const disabled = [];
    const failed = [];
    for (const app of apps.filter((a) => a.recommended)) {
      try {
        await this.write(app, false);
        disabled.push(app.name);
      } catch (err) {
        failed.push({ name: app.name, error: err.message });
      }
    }
    return { disabled, failed, apps: await this.list() };
  }
}

module.exports = { StartupAppsManager, parseStartupOutput, executableName, HEAVY_APPS, LOCATIONS, APPROVED_VALUE };
