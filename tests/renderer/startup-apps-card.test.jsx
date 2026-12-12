// @vitest-environment happy-dom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';

// O transporte desktop é criado uma vez e guarda a API do preload: ela repassa para a simulação de cada teste
const current = vi.hoisted(() => {
  const ref = { api: null };
  const forward =
    (name) =>
    (...args) =>
      ref.api[name](...args);
  globalThis.window.sentinelAPI = {
    getStartupApps: forward('getStartupApps'),
    setStartupAppEnabled: forward('setStartupAppEnabled'),
    disableRecommendedStartupApps: forward('disableRecommendedStartupApps'),
  };
  return ref;
});

import { StartupAppsCard } from '../../src/renderer/pages/StartupAppsCard';

const APPS = [
  { id: 'HKCU_RUN:Lunar Client', name: 'Lunar Client', command: 'x', enabled: true, impact: 'high', recommended: true },
  {
    id: 'HKLM_RUN:SecurityHealth',
    name: 'SecurityHealth',
    command: 'y',
    enabled: true,
    impact: null,
    recommended: false,
  },
  { id: 'HKCU_RUN:Steam', name: 'Steam', command: 'z', enabled: false, impact: 'high', recommended: false },
];

/** API do preload simulada: a tela usa o transporte desktop, que fala com ela. */
function mockApi(overrides = {}) {
  const off = (apps) => apps.map((a) => (a.recommended ? { ...a, enabled: false, recommended: false } : a));
  return {
    getStartupApps: vi.fn(async () => ({ ok: true, apps: APPS })),
    setStartupAppEnabled: vi.fn(async (id, enabled) => ({
      ok: true,
      apps: APPS.map((a) => (a.id === id ? { ...a, enabled, recommended: false } : a)),
    })),
    disableRecommendedStartupApps: vi.fn(async () => ({
      ok: true,
      disabled: ['Lunar Client'],
      failed: [],
      apps: off(APPS),
    })),
    ...overrides,
  };
}

async function renderCard(api) {
  current.api = api;
  render(<StartupAppsCard />);
  await screen.findByText('Lunar Client');
}

describe('StartupAppsCard', () => {
  afterEach(() => cleanup());

  it('deve listar os programas, destacar o impacto alto e resumir os recomendados', async () => {
    await renderCard(mockApi());

    expect(screen.getByText(/2 programas abrem com o Windows; 1 é pesado e pode ser desativado/)).toBeTruthy();
    expect(screen.getAllByText('Impacto alto')).toHaveLength(2);
    expect(screen.getByRole('button', { name: 'Desativar recomendados (1)' })).toBeTruthy();
  });

  it('deve pedir confirmação antes de desativar os recomendados', async () => {
    const api = mockApi();
    await renderCard(api);

    fireEvent.click(screen.getByRole('button', { name: 'Desativar recomendados (1)' }));
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByText('Lunar Client')).toBeTruthy();
    expect(api.disableRecommendedStartupApps).not.toHaveBeenCalled();

    fireEvent.click(within(dialog).getByRole('button', { name: 'Desativar' }));
    await screen.findByText(/1 programa desativado/);
    expect(api.disableRecommendedStartupApps).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('button', { name: /Desativar recomendados/ })).toBeNull();
  });

  it('deve ativar ou desativar um programa pelo interruptor', async () => {
    const api = mockApi();
    await renderCard(api);

    fireEvent.click(screen.getByLabelText('Ativar Steam'));
    await waitFor(() => expect(api.setStartupAppEnabled).toHaveBeenCalledWith('HKCU_RUN:Steam', true));
  });

  it('deve mostrar o erro vindo do processo principal', async () => {
    const api = mockApi({
      setStartupAppEnabled: vi.fn(async () => ({ ok: false, error: 'abra o PC Sentinel como administrador' })),
    });
    await renderCard(api);

    fireEvent.click(screen.getByLabelText('Desativar SecurityHealth'));
    await screen.findByText('abra o PC Sentinel como administrador');
  });
});
