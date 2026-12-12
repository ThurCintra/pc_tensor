// @vitest-environment happy-dom
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { Overview } from '../../src/renderer/pages/Overview';
import { OVERVIEW_CARDS, readHiddenCards, saveHiddenCards } from '../../src/renderer/lib/overview-cards';

const METRICS = {
  temperatures: { cpuMain: 52, gpu: 61 },
  cpu: { loadPercent: 12, cores: [10, 14] },
  memory: { percentUsed: 41, usedGB: 6.5, totalGB: 16 },
  network: { status: 'GOOD', latencyMs: 12 },
  disks: [],
  processes: [{ pid: 1, name: 'chrome.exe', cpuPercent: 3, memoryMB: 400 }],
};

const renderOverview = () => {
  const onNavigate = vi.fn();
  render(<Overview metrics={METRICS} history={[]} onNavigate={onNavigate} />);
  return onNavigate;
};

const cardOf = (title) => screen.getByRole('button', { name: new RegExp(`^${title}: abrir`) }).closest('section');

describe('Visão geral: cards', () => {
  beforeEach(() => window.localStorage.clear());
  afterEach(() => cleanup());

  it('clicar no card abre a página dele', () => {
    const onNavigate = renderOverview();
    fireEvent.click(within(cardOf('Processador')).getByText('Normal'));
    expect(onNavigate).toHaveBeenLastCalledWith('history');

    fireEvent.click(cardOf('Rede'));
    expect(onNavigate).toHaveBeenLastCalledWith('hardware');
    expect(onNavigate).toHaveBeenCalledTimes(2);
  });

  it('o título é um botão, para quem usa o teclado', () => {
    const onNavigate = renderOverview();
    fireEvent.click(screen.getByRole('button', { name: 'Memória: abrir Processos' }));
    expect(onNavigate).toHaveBeenCalledOnce();
    expect(onNavigate).toHaveBeenCalledWith('processes');
  });

  it('os botões de dentro do card continuam com a ação deles', () => {
    const onNavigate = renderOverview();
    fireEvent.click(screen.getByRole('button', { name: /Ver todos/ }));
    expect(onNavigate).toHaveBeenCalledOnce();
  });

  it('esconde cards e lembra a escolha neste aparelho', () => {
    renderOverview();
    fireEvent.click(screen.getByRole('button', { name: /Personalizar/ }));
    fireEvent.click(screen.getByLabelText('Mostrar Rede'));
    fireEvent.click(screen.getByRole('button', { name: 'Pronto' }));

    expect(screen.queryByRole('button', { name: /^Rede: abrir/ })).toBeNull();
    expect(readHiddenCards()).toEqual(['network']);

    cleanup();
    renderOverview();
    expect(screen.queryByRole('button', { name: /^Rede: abrir/ })).toBeNull();
    expect(screen.getByRole('button', { name: /^Processador: abrir/ })).toBeTruthy();
  });

  it('com todos escondidos, explica como voltar', () => {
    saveHiddenCards(OVERVIEW_CARDS.map((c) => c.id));
    renderOverview();
    expect(screen.getByText(/Todos os cards estão escondidos/)).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /Personalizar/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Mostrar todos' }));
    expect(readHiddenCards()).toEqual([]);
    expect(screen.queryByText(/Todos os cards estão escondidos/)).toBeNull();
  });

  it('ignora ids desconhecidos e dados estragados', () => {
    window.localStorage.setItem('pc-sentinel-overview-hidden', JSON.stringify(['cpu', 'velho']));
    expect(readHiddenCards()).toEqual(['cpu']);
    window.localStorage.setItem('pc-sentinel-overview-hidden', '{x');
    expect(readHiddenCards()).toEqual([]);
  });
});
