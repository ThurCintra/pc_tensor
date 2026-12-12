// @vitest-environment happy-dom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { nearestIndex } from '../../src/renderer/components/LineChart';
import { History } from '../../src/renderer/pages/History';

const T0 = new Date('2026-12-11T20:00:00').getTime();

function sample(t, cpuTemp, extra = {}) {
  return { t, cpuTemp, gpuTemp: null, cpuLoad: 10, ramPercent: 50, ...extra };
}

describe('Histórico', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  // Uma leitura a cada 1,2 s por 10 min, com um jogo começando aos 5 min
  const history = Array.from({ length: 500 }, (_, i) => sample(T0 + i * 1200, 50 + (i % 10)));
  const games = [{ exe: 'cs2.exe', profile: 'COMPETITIVE_FPS', start: T0 + 300_000, end: null }];

  it('marca o jogo no gráfico e lista os jogos do intervalo', () => {
    render(<History history={history} longHistory={[]} gameSessions={games} metrics={null} lastReport={null} />);

    fireEvent.click(screen.getByRole('radio', { name: '15 min' }));
    expect(document.querySelectorAll('.chart-marker').length).toBe(2); // temperatura e uso
    expect(screen.getAllByText('cs2').length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText('desde 20:05')).toBeTruthy();
  });

  it('acima de 1 h usa as médias e avisa enquanto não há pontos', () => {
    render(<History history={history} longHistory={[]} gameSessions={[]} metrics={null} lastReport={null} />);
    fireEvent.click(screen.getByRole('radio', { name: '6 h' }));
    expect(screen.getByRole('status').textContent).toContain('O app está aberto há 9 min');
  });

  it('exporta o intervalo em CSV', async () => {
    const created = [];
    vi.spyOn(URL, 'createObjectURL').mockImplementation((blob) => {
      created.push(blob);
      return 'blob:x';
    });
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);

    render(<History history={history} longHistory={[]} gameSessions={games} metrics={null} lastReport={null} />);
    fireEvent.click(screen.getByRole('button', { name: /Exportar CSV/ }));

    expect(click).toHaveBeenCalledOnce();
    expect(created[0]?.type).toBe('text/csv;charset=utf-8');
    // 5 min a 1,2 s: 251 leituras (a do limite entra) e o cabeçalho
    const lines = (await created[0].text()).trim().split('\r\n');
    expect(lines).toHaveLength(252);
    expect(lines.at(-1)).toMatch(/;cs2$/);
  });

  it('acha a amostra mais próxima de um instante', () => {
    expect(nearestIndex(history, T0)).toBe(0);
    expect(nearestIndex(history, T0 + 1300)).toBe(1);
    expect(nearestIndex(history, T0 + 1900)).toBe(2);
    expect(nearestIndex(history, T0 + 10 ** 9)).toBe(499);
  });
});
