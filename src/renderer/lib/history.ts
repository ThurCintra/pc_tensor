/** Campos de cada amostra do histórico. */
export const SAMPLE_KEYS = ['cpuTemp', 'gpuTemp', 'cpuLoad', 'ramPercent'] as const;
export type SampleKey = (typeof SAMPLE_KEYS)[number];

/** Leitura do histórico; nas médias de 30 s, o valor é a média e `min`/`max` vêm das leituras reais. */
export type HistorySample = { t: number } & Record<SampleKey, number | null> & {
    min?: Record<SampleKey, number | null>;
    max?: Record<SampleKey, number | null>;
  };

export interface GameSession {
  exe: string;
  profile: string;
  start: number;
  end: number | null;
}

interface Accumulator {
  sum: number;
  n: number;
  min: number | null;
  max: number | null;
}

export interface Bucket {
  start: number;
  acc: Record<SampleKey, Accumulator>;
}

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/** Leituras completas guardadas (1 h com o loop de 1,2 s do processo principal). */
export const MAX_FULL_SAMPLES = 3000;
/** Acima de 1 h, o histórico guarda médias de 30 s (com mínimo e máximo) por até 24 h. */
export const BUCKET_MS = 30_000;
export const MAX_BUCKETS = (24 * 60 * 60 * 1000) / BUCKET_MS;

/** Perfis do serviço que contam como jogo em primeiro plano. */
const GAMING_PROFILES = new Set(['COMPETITIVE_FPS', 'AAA_GRAPHICS']);
const KEEP_SESSIONS_MS = 24 * 60 * 60 * 1000;

/** Acrescenta ao fim e descarta do começo o que passar de `max`. Sempre devolve um array novo. */
export function appendCapped<T>(list: readonly T[], item: T, max: number): T[] {
  const next = list.length >= max ? list.slice(list.length - max + 1) : list.slice();
  next.push(item);
  return next;
}

/**
 * Junta uma amostra ao balde de 30 s em andamento. Devolve `{ bucket, closed }`: `closed` é o balde anterior,
 * fechado (média, mínimo e máximo de cada campo), quando a amostra já é do próximo intervalo.
 */
export function addToBucket(
  bucket: Bucket | null,
  sample: HistorySample,
): { bucket: Bucket; closed: HistorySample | null } {
  const start = Math.floor(sample.t / BUCKET_MS) * BUCKET_MS;
  let closed: HistorySample | null = null;
  let current = bucket;
  if (current && current.start !== start) {
    closed = closeBucket(current);
    current = null;
  }
  current ??= {
    start,
    acc: Object.fromEntries(SAMPLE_KEYS.map((k) => [k, { sum: 0, n: 0, min: null, max: null }])) as Record<
      SampleKey,
      Accumulator
    >,
  };
  for (const key of SAMPLE_KEYS) {
    const v = sample[key];
    if (!isNum(v)) continue;
    const a = current.acc[key];
    a.sum += v;
    a.n += 1;
    a.min = a.min === null ? v : Math.min(a.min, v);
    a.max = a.max === null ? v : Math.max(a.max, v);
  }
  return { bucket: current, closed };
}

/** Balde fechado no mesmo formato de uma amostra (o valor é a média), mais `min` e `max` por campo. */
export function closeBucket(bucket: Bucket): HistorySample {
  const min = {} as Record<SampleKey, number | null>;
  const max = {} as Record<SampleKey, number | null>;
  const sample = { t: bucket.start + BUCKET_MS / 2, min, max } as HistorySample;
  for (const key of SAMPLE_KEYS) {
    const a = bucket.acc[key];
    sample[key] = a.n > 0 ? a.sum / a.n : null;
    min[key] = a.min;
    max[key] = a.max;
  }
  return sample;
}

/** Mínimo, média e máximo de um campo; em médias de 30 s, o mínimo e o máximo vêm das leituras reais. */
export function summarizeKey(
  samples: readonly HistorySample[],
  key: SampleKey,
): { min: number | null; avg: number | null; max: number | null } {
  let min: number | null = null;
  let max: number | null = null;
  let sum = 0;
  let n = 0;
  for (const s of samples) {
    const v = s[key];
    if (!isNum(v)) continue;
    const lo = s.min?.[key];
    const hi = s.max?.[key];
    const low = isNum(lo) ? lo : v;
    const high = isNum(hi) ? hi : v;
    min = min === null ? low : Math.min(min, low);
    max = max === null ? high : Math.max(max, high);
    sum += v;
    n += 1;
  }
  return { min, avg: n > 0 ? sum / n : null, max };
}

/**
 * Sessões de jogo a partir do contexto do serviço (app em primeiro plano e perfil, já estabilizado por 3 s).
 * Abre uma sessão quando o perfil vira jogo, fecha quando deixa de ser (ou quando o jogo em foco muda, ou a
 * conexão cai). Devolve o mesmo array quando nada mudou.
 */
export function updateGameSessions(
  sessions: GameSession[],
  context: { profile: string; foregroundExe: string | null } | null,
  now: number,
): GameSession[] {
  const exe = context && GAMING_PROFILES.has(context.profile) ? context.foregroundExe : null;
  const last = sessions[sessions.length - 1];
  const open = last && last.end === null ? last : null;

  let next = sessions;
  if (open && open.exe !== exe) next = [...next.slice(0, -1), { ...open, end: now }];
  if (exe && context && (!open || open.exe !== exe)) {
    next = [...next, { exe, profile: context.profile, start: now, end: null }];
  }

  const oldest = now - KEEP_SESSIONS_MS;
  const first = next[0];
  if (first && first.end !== null && first.end < oldest) {
    next = next.filter((s) => s.end === null || s.end >= oldest);
  }
  return next;
}

/** Nome do jogo para mostrar: o executável sem ".exe". */
export function gameLabel(exe: string): string {
  return exe.replace(/\.exe$/i, '');
}

/** Jogo em primeiro plano no instante `t`, ou null. */
export function gameAt(sessions: readonly GameSession[], t: number): GameSession | null {
  for (let i = sessions.length - 1; i >= 0; i--) {
    const s = sessions[i];
    if (s && s.start <= t && (s.end === null || t < s.end)) return s;
  }
  return null;
}

const number = (v: number | null | undefined, digits = 1): string =>
  isNum(v)
    ? v.toLocaleString('pt-BR', { minimumFractionDigits: 0, maximumFractionDigits: digits, useGrouping: false })
    : '';

const pad = (n: number) => String(n).padStart(2, '0');
const localDateTime = (t: number) => {
  const d = new Date(t);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
};

/**
 * CSV do intervalo na tela, no formato que o Excel em português abre direto: ";" entre colunas, vírgula decimal
 * e BOM UTF-8 (sem ele, os acentos viram lixo). Em médias de 30 s, entram também o mínimo e o máximo.
 */
export function historyCsv(samples: readonly HistorySample[], sessions: readonly GameSession[] = []): string {
  const bucketed = samples.some((s) => s.min);
  const header = ['Data e hora', 'CPU (°C)', 'GPU (°C)', 'Processador (%)', 'Memória (%)'];
  if (bucketed) header.push('CPU máx. (°C)', 'GPU máx. (°C)', 'Processador máx. (%)', 'Memória máx. (%)');
  header.push('Jogo');

  const rows = samples.map((s) => {
    const row = [localDateTime(s.t), ...SAMPLE_KEYS.map((k) => number(s[k]))];
    if (bucketed) row.push(...SAMPLE_KEYS.map((k) => number(s.max?.[k])));
    const game = gameAt(sessions, s.t);
    row.push(game ? gameLabel(game.exe) : '');
    return row.map(csvField).join(';');
  });
  return `\uFEFF${[header.join(';'), ...rows].join('\r\n')}\r\n`;
}

function csvField(value: string): string {
  return /[;"\r\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}
