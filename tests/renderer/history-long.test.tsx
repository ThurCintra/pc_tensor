import { describe, it, expect } from 'vitest';
import {
  BUCKET_MS,
  addToBucket,
  appendCapped,
  closeBucket,
  gameAt,
  historyCsv,
  summarizeKey,
  updateGameSessions,
  type GameSession,
  type HistorySample,
} from '../../src/renderer/lib/history';

const T0 = new Date('2026-12-11T20:00:00').getTime();

function sample(t: number, cpuTemp: number | null, extra: Partial<HistorySample> = {}): HistorySample {
  return { t, cpuTemp, gpuTemp: null, cpuLoad: 10, ramPercent: 50, ...extra };
}

describe('histórico longo: médias de 30 s', () => {
  it('fecha o balde ao chegar uma amostra do próximo intervalo, com média, mínimo e máximo', () => {
    let state = addToBucket(null, sample(T0, 60));
    state = addToBucket(state.bucket, sample(T0 + 1200, 70));
    state = addToBucket(state.bucket, sample(T0 + 2400, null)); // sem leitura: não entra na média
    expect(state.closed).toBeNull();

    state = addToBucket(state.bucket, sample(T0 + BUCKET_MS, 80));
    const closed = state.closed!;
    expect(closed.t).toBe(T0 + BUCKET_MS / 2);
    expect(closed.cpuTemp).toBe(65);
    expect(closed.min?.cpuTemp).toBe(60);
    expect(closed.max?.cpuTemp).toBe(70);
    expect(closed.gpuTemp).toBeNull();

    expect(closeBucket(state.bucket).cpuTemp).toBe(80);
  });

  it('o resumo usa o mínimo e o máximo reais das médias', () => {
    const buckets: HistorySample[] = [
      {
        ...sample(T0, 65),
        min: { cpuTemp: 60, gpuTemp: null, cpuLoad: 10, ramPercent: 50 },
        max: { cpuTemp: 90, gpuTemp: null, cpuLoad: 10, ramPercent: 50 },
      },
      sample(T0 + BUCKET_MS, 55),
    ];
    expect(summarizeKey(buckets, 'cpuTemp')).toEqual({ min: 55, avg: 60, max: 90 });
    expect(summarizeKey([], 'cpuTemp')).toEqual({ min: null, avg: null, max: null });
  });

  it('descarta do começo ao passar do limite', () => {
    expect(appendCapped([1, 2, 3], 4, 3)).toEqual([2, 3, 4]);
    expect(appendCapped([1], 2, 3)).toEqual([1, 2]);
  });
});

describe('sessões de jogo', () => {
  const fps = (exe: string | null) => ({ profile: 'COMPETITIVE_FPS', foregroundExe: exe });

  it('abre quando o perfil vira jogo e fecha quando deixa de ser, ou quando o jogo muda', () => {
    let sessions: GameSession[] = [];
    sessions = updateGameSessions(sessions, { profile: 'IDLE', foregroundExe: 'explorer.exe' }, T0);
    expect(sessions).toEqual([]);

    sessions = updateGameSessions(sessions, fps('cs2.exe'), T0 + 1000);
    const same = updateGameSessions(sessions, fps('cs2.exe'), T0 + 2000);
    expect(same).toBe(sessions); // nada mudou: o mesmo array

    sessions = updateGameSessions(sessions, { profile: 'AAA_GRAPHICS', foregroundExe: 'skate.exe' }, T0 + 5000);
    sessions = updateGameSessions(sessions, null, T0 + 9000); // conexão caiu
    expect(sessions).toEqual([
      { exe: 'cs2.exe', profile: 'COMPETITIVE_FPS', start: T0 + 1000, end: T0 + 5000 },
      { exe: 'skate.exe', profile: 'AAA_GRAPHICS', start: T0 + 5000, end: T0 + 9000 },
    ]);
    expect(gameAt(sessions, T0 + 4999)?.exe).toBe('cs2.exe');
    expect(gameAt(sessions, T0 + 5000)?.exe).toBe('skate.exe');
    expect(gameAt(sessions, T0 + 9000)).toBeNull();
  });

  it('esquece sessões de mais de 24 h', () => {
    const old: GameSession[] = [{ exe: 'a.exe', profile: 'AAA_GRAPHICS', start: T0, end: T0 + 1000 }];
    expect(updateGameSessions(old, null, T0 + 25 * 3600_000)).toEqual([]);
  });
});

describe('CSV do histórico', () => {
  it('sai no formato do Excel em português, com o jogo de cada leitura', () => {
    const sessions: GameSession[] = [{ exe: 'cs2.exe', profile: 'COMPETITIVE_FPS', start: T0 + 1000, end: null }];
    const csv = historyCsv([sample(T0, 61.25), sample(T0 + 1200, null, { cpuLoad: 99.5 })], sessions);
    const lines = csv.split('\r\n');

    expect(csv.startsWith('﻿')).toBe(true);
    expect(lines[0]).toBe('﻿Data e hora;CPU (°C);GPU (°C);Processador (%);Memória (%);Jogo');
    expect(lines[1]).toBe('2026-12-11 20:00:00;61,3;;10;50;');
    expect(lines[2]).toBe('2026-12-11 20:00:01;;;99,5;50;cs2');
  });

  it('em médias de 30 s inclui os máximos', () => {
    const bucket = closeBucket(addToBucket(addToBucket(null, sample(T0, 60)).bucket, sample(T0 + 1000, 80)).bucket);
    const [header, row] = historyCsv([bucket]).split('\r\n');
    expect(header).toContain('CPU máx. (°C)');
    expect(row).toBe('2026-12-11 20:00:15;70;;10;50;80;;10;50;');
  });
});
