const { execFile } = require('child_process');

const REFRESH_MS = 5 * 60_000;
const TIMEOUT_MS = 20_000;
/** Pontos percentuais acima do limite para um aparelho voltar a poder avisar (evita aviso a cada oscilação). */
const REARM_MARGIN = 10;

/** Níveis do XInput (XINPUT_BATTERY_INFORMATION.BatteryLevel): o controle não informa a porcentagem. */
const XINPUT_LEVELS = ['empty', 'low', 'medium', 'full'];

/**
 * Consulta feita pelo PowerShell, sem shell e sem nada vindo de fora:
 * - Bluetooth: a propriedade de bateria (DEVPKEY_Bluetooth_Battery) dos aparelhos pareados e funcionando;
 * - controles de Xbox: XInputGetBatteryInformation nas portas 0 a 3, só controles sem fio (tipo alcalina ou NiMH).
 * Mouses e teclados com receptor USB próprio (Logitech, Razer…) não informam a bateria ao Windows.
 */
const BATTERY_SCRIPT = `
$ErrorActionPreference = 'SilentlyContinue'
$ProgressPreference = 'SilentlyContinue'
$out = @()
Get-PnpDevice -Class Bluetooth -PresentOnly | Where-Object Status -eq 'OK' | ForEach-Object {
  $b = (Get-PnpDeviceProperty -InstanceId $_.InstanceId -KeyName '{104EA319-6EE2-4701-BD47-8DDBF425BBE5} 2').Data
  if ($null -ne $b) { $out += [pscustomobject]@{ id = $_.InstanceId; name = $_.FriendlyName; kind = 'bluetooth'; percent = [int]$b } }
}
Add-Type -Namespace PcSentinel -Name XInput -MemberDefinition '[DllImport("xinput1_4.dll")] public static extern int XInputGetBatteryInformation(int index, byte devType, byte[] info);'
0..3 | ForEach-Object {
  $info = New-Object byte[] 2
  if ([PcSentinel.XInput]::XInputGetBatteryInformation($_, 0, $info) -eq 0 -and $info[0] -ge 2 -and $info[0] -le 3) {
    $out += [pscustomobject]@{ id = "xinput-$_"; name = "Controle $($_ + 1)"; kind = 'xinput'; level = [int]$info[1] }
  }
}
ConvertTo-Json -InputObject @($out) -Compress
`;

/** -EncodedCommand (UTF-16LE em base64): o Windows PowerShell 5.1 estraga aspas internas passadas em -Command. */
const ENCODED_SCRIPT = Buffer.from(BATTERY_SCRIPT, 'utf16le').toString('base64');

/**
 * Converte a saída do script numa lista de aparelhos `{ id, name, kind, percent, level }`.
 * `percent` é null nos controles (só têm nível); `level` é 'empty' | 'low' | 'medium' | 'full'.
 * Qualquer entrada malformada é descartada em vez de virar um valor inventado.
 */
function parseBatteryOutput(stdout) {
  let data;
  try {
    data = JSON.parse(String(stdout || '').trim() || '[]');
  } catch {
    return [];
  }
  const list = Array.isArray(data) ? data : [data];
  const devices = [];
  for (const item of list) {
    if (!item || typeof item.id !== 'string' || !item.id) continue;
    const name = typeof item.name === 'string' && item.name.trim() ? item.name.trim() : 'Dispositivo sem nome';
    if (item.kind === 'bluetooth') {
      const percent = Number(item.percent);
      if (!Number.isFinite(percent) || percent < 0 || percent > 100) continue;
      devices.push({ id: item.id, name, kind: 'bluetooth', percent, level: levelFromPercent(percent) });
    } else if (item.kind === 'xinput') {
      const level = XINPUT_LEVELS[Number(item.level)];
      if (!level) continue;
      devices.push({ id: item.id, name, kind: 'xinput', percent: null, level });
    }
  }
  return devices;
}

function levelFromPercent(percent) {
  if (percent <= 5) return 'empty';
  if (percent <= 25) return 'low';
  if (percent <= 70) return 'medium';
  return 'full';
}

/**
 * Bateria de mouse, teclado, fone e controle sem fio. Consulta a cada 5 minutos em segundo plano (a bateria muda
 * devagar e a consulta leva ~1 s) e avisa uma vez quando um aparelho fica com a bateria baixa:
 * - com porcentagem (Bluetooth): no limite configurado ou abaixo; rearma 10 pontos acima;
 * - só com nível (controle de Xbox): nível "baixo" ou "vazio"; rearma ao voltar a "médio" ou "cheio".
 * Um aparelho que some da lista (desligado, desconectado) volta a poder avisar quando reaparecer baixo.
 */
class DeviceBatteryMonitor {
  constructor({
    execFileFn = execFile,
    platform = process.platform,
    refreshMs = REFRESH_MS,
    getSettings,
    notify = () => {},
  } = {}) {
    this.execFileFn = execFileFn;
    this.platform = platform;
    this.refreshMs = refreshMs;
    this.getSettings = getSettings;
    this.notify = notify;
    this.devices = [];
    this.lastCheck = 0;
    this.pending = null;
    this.warned = new Set();
  }

  /** Dispara a consulta se estiver na hora; nunca atrasa o ciclo de métricas. */
  refresh(now = Date.now()) {
    if (this.platform !== 'win32' || this.pending) return this.pending;
    if (this.lastCheck && now - this.lastCheck < this.refreshMs) return null;
    this.lastCheck = now;
    this.pending = new Promise((resolve) => {
      this.execFileFn(
        'powershell.exe',
        ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', ENCODED_SCRIPT],
        { windowsHide: true, timeout: TIMEOUT_MS },
        (error, stdout) => {
          // Falha da consulta: mantém a última leitura em vez de dar os aparelhos como sumidos
          if (!error) this.update(parseBatteryOutput(stdout));
          this.pending = null;
          resolve(this.devices);
        },
      );
    });
    return this.pending;
  }

  /** Guarda a leitura nova e avisa os aparelhos que acabaram de ficar com a bateria baixa. */
  update(devices) {
    this.devices = devices;
    const alerts = this.getSettings().alerts;
    const limit = alerts.batteryPercent;
    const present = new Set(devices.map((d) => d.id));
    for (const id of this.warned) if (!present.has(id)) this.warned.delete(id);

    const fired = [];
    for (const device of devices) {
      if (isLow(device, limit)) {
        // Com os alertas desligados não marca como avisado: religados, o aparelho ainda baixo avisa
        if (this.warned.has(device.id) || !alerts.enabled) continue;
        this.warned.add(device.id);
        const alert = { sensor: 'battery', ...device, limit };
        fired.push(alert);
        try {
          this.notify(alert);
        } catch (err) {
          console.error('[DeviceBatteryMonitor] Falha ao notificar:', err);
        }
      } else if (isRecovered(device, limit)) {
        this.warned.delete(device.id);
      }
    }
    return fired;
  }
}

function isLow(device, limit) {
  if (device.percent !== null) return device.percent <= limit;
  return device.level === 'low' || device.level === 'empty';
}

function isRecovered(device, limit) {
  if (device.percent !== null) return device.percent >= limit + REARM_MARGIN;
  return device.level === 'medium' || device.level === 'full';
}

module.exports = { DeviceBatteryMonitor, parseBatteryOutput, BATTERY_SCRIPT };
