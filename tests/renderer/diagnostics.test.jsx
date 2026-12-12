// @vitest-environment happy-dom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';

// O transporte desktop é criado uma vez e guarda a API do preload: ela repassa para a simulação de cada teste
const current = vi.hoisted(() => {
  const ref = { api: {}, progress: null };
  const forward =
    (name) =>
    (...args) =>
      ref.api[name](...args);
  window.sentinelAPI = {
    getDiskHealth: forward('getDiskHealth'),
    runMemoryTest: forward('runMemoryTest'),
    cancelMemoryTest: forward('cancelMemoryTest'),
    openWindowsMemoryDiagnostic: forward('openWindowsMemoryDiagnostic'),
    onMemoryTestProgress: (cb) => {
      ref.progress = cb;
      return () => {};
    },
  };
  return ref;
});

import { DiskHealthCard, GpuTestCard, MemoryTestCard } from '../../src/renderer/pages/Diagnostics';

const DISK = {
  id: '1',
  name: 'KINGSTON SNV3S500G',
  media: 'SSD',
  bus: 'NVMe',
  sizeBytes: 500107862016,
  healthLabel: 'Saudável',
  countersAvailable: true,
  temperature: 41,
  wear: 93,
  powerOnHours: 5120,
  readErrors: 0,
  writeErrors: 0,
  level: 'critical',
  issues: ['SSD com 93% da vida útil usada: planeje a troca.'],
};

describe('Diagnóstico', () => {
  afterEach(() => cleanup());

  it('mostra a saúde de cada disco com os motivos', async () => {
    current.api.getDiskHealth = async () => ({ ok: true, disks: [DISK], countersAvailable: true });
    render(<DiskHealthCard />);

    await screen.findByText('KINGSTON SNV3S500G');
    expect(screen.getByText('Crítico')).toBeTruthy();
    expect(screen.getByText('93%')).toBeTruthy();
    expect(screen.getByText('5.120 h')).toBeTruthy();
    expect(screen.getByText('SSD com 93% da vida útil usada: planeje a troca.')).toBeTruthy();
  });

  it('sem administrador não mostra os contadores', async () => {
    current.api.getDiskHealth = async () => ({
      ok: true,
      disks: [{ ...DISK, countersAvailable: false, level: 'ok', issues: [] }],
      countersAvailable: false,
    });
    render(<DiskHealthCard />);
    await screen.findByText('Saudável');
    expect(screen.queryByText('Vida útil usada')).toBeNull();
  });

  it('roda o teste de memória com progresso e resultado', async () => {
    let finish;
    current.api.runMemoryTest = () => new Promise((resolve) => (finish = resolve));
    render(<MemoryTestCard />);

    fireEvent.click(screen.getByRole('button', { name: 'Testar memória' }));
    act(() => current.progress({ progress: 0.5, sizeMb: 512, pass: 2 }));
    expect(screen.getByRole('status').textContent).toContain('Testando 512 MB · passada 2 de 3… 50%');

    await act(async () =>
      finish({ ok: true, result: { sizeMb: 512, passes: 3, errors: 0, writeGBps: 14.2, durationS: 2.04 } }),
    );
    expect(screen.getByText('Nenhum erro em 512 MB, em 3 passadas (2,0 s).')).toBeTruthy();
    expect(screen.getByText('14,2 GB/s')).toBeTruthy();
  });

  it('avisa quando a memória devolve valores errados', async () => {
    current.api.runMemoryTest = async () => ({
      ok: true,
      result: { sizeMb: 256, passes: 3, errors: 4, writeGBps: 10, durationS: 1 },
    });
    render(<MemoryTestCard />);
    fireEvent.click(screen.getByRole('button', { name: 'Testar memória' }));
    expect(await screen.findByText(/devolveu 4 valor\(es\) diferente\(s\)/)).toBeTruthy();
  });

  it('abre o Diagnóstico de Memória do Windows', async () => {
    current.api.openWindowsMemoryDiagnostic = vi.fn(async () => ({ ok: true }));
    render(<MemoryTestCard />);
    fireEvent.click(screen.getByRole('button', { name: 'Abrir o Diagnóstico de Memória do Windows' }));
    expect(current.api.openWindowsMemoryDiagnostic).toHaveBeenCalledOnce();
  });

  it('sem WebGL2 o teste da placa de vídeo explica e não roda', () => {
    render(<GpuTestCard metrics={null} />);
    fireEvent.click(screen.getByRole('button', { name: 'Testar por 1 minuto' }));
    expect(screen.getByText(/não oferece WebGL2/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Testar por 1 minuto' })).toBeTruthy();
  });
});
