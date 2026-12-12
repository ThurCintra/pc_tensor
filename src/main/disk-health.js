const { execFile } = require('child_process');

/**
 * Saúde dos discos pelo próprio Windows (Storage Management API, os dados SMART já interpretados):
 * - Get-PhysicalDisk: estado geral (HealthStatus), tipo e barramento. Funciona sem administrador.
 * - Get-StorageReliabilityCounter: temperatura, desgaste do SSD, horas ligado e erros. Só como administrador.
 * Só leitura: nada é gravado no disco.
 */
const SCRIPT = `
$ProgressPreference = 'SilentlyContinue'
$out = @()
foreach ($d in Get-PhysicalDisk) {
  $r = $null
  try { $r = $d | Get-StorageReliabilityCounter -ErrorAction Stop } catch {}
  $out += [pscustomobject]@{
    id = [string]$d.DeviceId
    name = [string]$d.FriendlyName
    media = [string]$d.MediaType
    bus = [string]$d.BusType
    sizeBytes = [double]$d.Size
    health = [string]$d.HealthStatus
    operational = (@($d.OperationalStatus) | ForEach-Object { [string]$_ }) -join ', '
    counters = [bool]$r
    temperature = $r.Temperature
    temperatureMax = $r.TemperatureMax
    wear = $r.Wear
    powerOnHours = $r.PowerOnHours
    readErrors = $r.ReadErrorsUncorrected
    writeErrors = $r.WriteErrorsUncorrected
  }
}
ConvertTo-Json -InputObject @($out) -Compress
`;

/** -EncodedCommand (UTF-16LE em base64): o Windows PowerShell 5.1 estraga aspas internas passadas em -Command. */
const ENCODED_SCRIPT = Buffer.from(SCRIPT, 'utf16le').toString('base64');

const HEALTH = {
  Healthy: { level: 'ok', label: 'Saudável' },
  Warning: { level: 'caution', label: 'Atenção' },
  Unhealthy: { level: 'critical', label: 'Com defeito' },
};

const MEDIA = { SSD: 'SSD', HDD: 'HD', SCM: 'SCM' };

/** Temperatura a partir da qual o disco está quente (°C). HDs sofrem mais com calor que SSDs. */
const HOT_C = { SSD: 70, HDD: 55 };

const LEVEL_ORDER = ['ok', 'unknown', 'caution', 'critical'];
const worst = (a, b) => (LEVEL_ORDER.indexOf(b) > LEVEL_ORDER.indexOf(a) ? b : a);

const count = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);

/** Um disco do PowerShell com o veredito: nível (ok/caution/critical/unknown) e os motivos em português. */
function assessDisk(raw) {
  const health = HEALTH[raw.health] || { level: 'unknown', label: 'Desconhecido' };
  const counters = Boolean(raw.counters);
  // Contadores sem suporte vêm nulos; temperatura 0 é "não informada"
  const temperature = counters && count(raw.temperature) > 0 ? raw.temperature : null;
  const wear = counters && raw.media === 'SSD' ? count(raw.wear) : null;
  const powerOnHours = counters ? count(raw.powerOnHours) : null;
  const readErrors = counters ? count(raw.readErrors) : null;
  const writeErrors = counters ? count(raw.writeErrors) : null;

  let level = health.level;
  const issues = [];
  if (health.level === 'critical') issues.push('O Windows marcou o disco como com defeito: copie seus arquivos agora.');
  else if (health.level === 'caution') issues.push('O Windows marcou o disco para atenção: faça backup dos arquivos.');

  if (wear !== null && wear >= 90) {
    level = worst(level, 'critical');
    issues.push(`SSD com ${wear}% da vida útil usada: planeje a troca.`);
  } else if (wear !== null && wear >= 70) {
    level = worst(level, 'caution');
    issues.push(`SSD com ${wear}% da vida útil usada.`);
  }
  const uncorrected = (readErrors || 0) + (writeErrors || 0);
  if (uncorrected > 0) {
    level = worst(level, 'caution');
    issues.push(`${uncorrected} erro(s) de leitura ou gravação que o disco não conseguiu corrigir.`);
  }
  const hot = HOT_C[raw.media];
  if (temperature !== null && hot && temperature >= hot) {
    level = worst(level, 'caution');
    issues.push(`Disco quente: ${temperature} °C.`);
  }

  return {
    id: String(raw.id ?? ''),
    name: String(raw.name || 'Disco').trim(),
    media: MEDIA[raw.media] || null,
    bus: raw.bus && raw.bus !== 'Unknown' ? String(raw.bus) : null,
    sizeBytes: count(raw.sizeBytes),
    health: raw.health || null,
    healthLabel: health.label,
    operational: raw.operational || null,
    countersAvailable: counters,
    temperature,
    temperatureMax: counters && count(raw.temperatureMax) > 0 ? raw.temperatureMax : null,
    wear,
    powerOnHours,
    readErrors,
    writeErrors,
    level,
    issues,
  };
}

function parseDiskHealthOutput(stdout) {
  let data;
  try {
    data = JSON.parse(String(stdout || '').trim() || '[]');
  } catch {
    throw new Error('Resposta inesperada ao ler a saúde dos discos.');
  }
  return (Array.isArray(data) ? data : [data])
    .filter((d) => d && typeof d === 'object')
    .map(assessDisk)
    .sort((a, b) => a.id.localeCompare(b.id, undefined, { numeric: true }));
}

class DiskHealthReader {
  constructor({ execFileFn = execFile, platform = process.platform } = {}) {
    this.execFileFn = execFileFn;
    this.platform = platform;
  }

  /** `{ disks, countersAvailable }`: sem administrador, só o estado geral de cada disco. */
  async read() {
    if (this.platform !== 'win32') return { disks: [], countersAvailable: false };
    const stdout = await new Promise((resolve, reject) => {
      this.execFileFn(
        'powershell.exe',
        ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', ENCODED_SCRIPT],
        { windowsHide: true, timeout: 30_000 },
        (error, out) => (error ? reject(new Error('Não foi possível ler a saúde dos discos.')) : resolve(out)),
      );
    });
    const disks = parseDiskHealthOutput(stdout);
    return { disks, countersAvailable: disks.some((d) => d.countersAvailable) };
  }
}

module.exports = { DiskHealthReader, parseDiskHealthOutput, assessDisk };
