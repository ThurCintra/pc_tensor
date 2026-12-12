import { describe, it, expect } from 'vitest';
import { analyzeGpuRun, nextDrawCount } from '../../src/renderer/lib/gpu-stress';

/** 60 pontos, um por segundo: desempenho e temperatura por função do tempo. */
const run = (score, temp = () => 70, load = () => 98) =>
  Array.from({ length: 60 }, (_, i) => ({ t: i + 1, score: score(i + 1), gpuTemp: temp(i + 1), gpuLoad: load(i + 1) }));

describe('teste da placa de vídeo', () => {
  it('ajusta os desenhos por quadro para o quadro levar entre 12 e 15 ms', () => {
    expect(nextDrawCount(8, 2)).toBe(10);
    expect(nextDrawCount(100, 20)).toBe(80);
    expect(nextDrawCount(100, 13)).toBe(100);
    expect(nextDrawCount(100, 10)).toBe(125);
    expect(nextDrawCount(1, 50)).toBe(1);
    expect(nextDrawCount(4000, 1)).toBe(4000);
  });

  it('estável: desempenho constante', () => {
    const v = analyzeGpuRun({ points: run(() => 1000), limitC: 85 });
    expect(v.level).toBe('ok');
    expect(v.message).toBe('Estável: desempenho constante e temperatura máxima de 70 °C.');
    expect(v.drop).toBe(0);
    expect(v.avgLoad).toBe(98);
  });

  it('queda de desempenho com o tempo vira aviso', () => {
    const v = analyzeGpuRun({ points: run((t) => (t < 30 ? 1000 : 800)), limitC: 85 });
    expect(v.level).toBe('caution');
    expect(v.message).toContain('caiu 20%');
  });

  it('temperatura acima do limite e driver reiniciado são críticos', () => {
    expect(
      analyzeGpuRun({
        points: run(
          () => 1000,
          (t) => 60 + t * 0.5,
        ),
        limitC: 85,
      }).message,
    ).toContain('chegou a 90 °C');
    const lost = analyzeGpuRun({ points: run(() => 1000).slice(0, 20), limitC: 85, contextLost: true });
    expect(lost.level).toBe('critical');
    expect(lost.message).toContain('driver reiniciou');
    expect(lost.drop).toBeNull(); // pouco tempo para comparar
  });

  it('sem sensor de temperatura não inventa leitura', () => {
    const v = analyzeGpuRun({
      points: run(
        () => 1000,
        () => null,
        () => null,
      ),
      limitC: 85,
    });
    expect(v.maxTemp).toBeNull();
    expect(v.avgLoad).toBeNull();
    expect(v.message).toContain('Sem leitura de temperatura');
  });
});
