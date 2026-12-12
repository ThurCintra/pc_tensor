// @vitest-environment happy-dom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { DetectedGame, ProfileRule } from '../../src/renderer/realtime/protocol';

// Comandos enviados ao serviço: cada teste troca a simulação
const sentinel = vi.hoisted(() => {
  const state = {
    status: 'online',
    send: (async () => ({})) as (action: string, params: unknown) => Promise<unknown>,
    store: {} as { send: (action: string, params: unknown) => Promise<unknown> },
  };
  // Um store só, como o compartilhado do app
  state.store.send = (action, params) => state.send(action, params);
  return state;
});

vi.mock('../../src/renderer/realtime/useSentinel', () => ({
  useSentinel: () => ({ status: sentinel.status, store: sentinel.store }),
}));

import { GameProfilesSection } from '../../src/renderer/pages/GameProfilesSection';

const GAMES: DetectedGame[] = [
  {
    name: 'ARC Raiders',
    store: 'STEAM',
    exe: 'pioneergame-win64-shipping',
    rule: null,
    builtin: null,
    suggested: 'AAA_GRAPHICS',
  },
  {
    name: 'Counter-Strike 2',
    store: 'STEAM',
    exe: 'cs2',
    rule: null,
    builtin: 'COMPETITIVE_FPS',
    suggested: 'COMPETITIVE_FPS',
  },
  {
    name: 'Rocket League',
    store: 'EPIC',
    exe: 'rocketleague',
    rule: 'AAA_GRAPHICS',
    builtin: 'COMPETITIVE_FPS',
    suggested: 'AAA_GRAPHICS',
  },
];

/** Serviço simulado com regras em memória. */
function fakeService(
  initial: ProfileRule[] = [
    { exe: 'rocketleague', profile: 'AAA_GRAPHICS' },
    { exe: 'meu_app', profile: 'DEV_WORKSTATION' },
  ],
) {
  let rules = [...initial];
  const calls: [string, unknown][] = [];
  sentinel.send = async (action, params) => {
    calls.push([action, params]);
    const p = params as { exe: string; profile: ProfileRule['profile'] };
    switch (action) {
      case 'DETECT_GAMES':
        return { games: GAMES };
      case 'GET_PROFILE_RULES':
        return { rules };
      case 'SET_PROFILE_RULE':
        rules = [...rules.filter((r) => r.exe !== p.exe), { exe: p.exe, profile: p.profile }];
        return { rule: { exe: p.exe, profile: p.profile }, rules };
      case 'REMOVE_PROFILE_RULE':
        rules = rules.filter((r) => r.exe !== p.exe);
        return { rules };
      default:
        throw new Error(`inesperado: ${action}`);
    }
  };
  return calls;
}

describe('GameProfilesSection', () => {
  afterEach(() => {
    cleanup();
    sentinel.status = 'online';
  });

  it('lista os jogos com o perfil de hoje e os outros perfis salvos', async () => {
    fakeService();
    render(<GameProfilesSection />);

    await screen.findByText('Counter-Strike 2');
    expect(screen.getByText('Reconhecido: FPS competitivo')).toBeTruthy();
    expect(screen.getByText('Automático, pelo uso da GPU')).toBeTruthy();
    expect(screen.getByText('Seu perfil: Jogo gráfico pesado')).toBeTruthy();
    expect((screen.getByLabelText('Perfil de Counter-Strike 2') as HTMLSelectElement).value).toBe('COMPETITIVE_FPS');
    expect(screen.getByText('Epic')).toBeTruthy();
    // Regra de um executável que não é da Steam nem da Epic
    expect(screen.getByText('meu_app.exe')).toBeTruthy();
    // Só o ARC Raiders não tem perfil nenhum
    expect(screen.getByRole('button', { name: 'Criar perfis para 1 jogo sem perfil' })).toBeTruthy();
  });

  it('cria o perfil escolhido com um clique', async () => {
    const calls = fakeService();
    render(<GameProfilesSection />);
    await screen.findByText('ARC Raiders');

    fireEvent.change(screen.getByLabelText('Perfil de ARC Raiders'), { target: { value: 'COMPETITIVE_FPS' } });
    fireEvent.click(screen.getAllByRole('button', { name: 'Criar perfil' })[0]!);

    await screen.findByText('ARC Raiders agora usa o perfil FPS competitivo quando está em primeiro plano.');
    expect(calls).toContainEqual([
      'SET_PROFILE_RULE',
      { exe: 'pioneergame-win64-shipping', profile: 'COMPETITIVE_FPS' },
    ]);
    expect(screen.getByText('Seu perfil: FPS competitivo')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Criar perfis para/ })).toBeNull();
  });

  it('cria de uma vez os perfis dos jogos sem perfil', async () => {
    const calls = fakeService([]);
    render(<GameProfilesSection />);

    fireEvent.click(await screen.findByRole('button', { name: 'Criar perfis para 1 jogo sem perfil' }));

    await screen.findByText('1 perfil criado.');
    expect(calls.filter(([a]) => a === 'SET_PROFILE_RULE')).toEqual([
      ['SET_PROFILE_RULE', { exe: 'pioneergame-win64-shipping', profile: 'AAA_GRAPHICS' }],
    ]);
  });

  it('volta um jogo ao perfil automático e remove outros perfis', async () => {
    const calls = fakeService();
    render(<GameProfilesSection />);
    await screen.findByText('Rocket League');

    fireEvent.click(screen.getByRole('button', { name: 'Voltar Rocket League ao perfil automático' }));
    await screen.findByText('Rocket League voltou ao perfil automático.');
    expect(calls).toContainEqual(['REMOVE_PROFILE_RULE', { exe: 'rocketleague' }]);

    fireEvent.click(screen.getByRole('button', { name: 'Remover o perfil de meu_app.exe' }));
    await waitFor(() => expect(screen.queryByText('meu_app.exe')).toBeNull());
  });

  it('mostra o erro do serviço', async () => {
    sentinel.send = async () => {
      throw new Error('Disponível só no app do próprio PC.');
    };
    render(<GameProfilesSection />);
    await screen.findByText('Disponível só no app do próprio PC.');
    expect(screen.getByText('Nenhum jogo da Steam ou da Epic encontrado neste PC.')).toBeTruthy();
  });

  it('espera o serviço conectar', () => {
    sentinel.status = 'connecting';
    render(<GameProfilesSection />);
    expect(screen.getByText('Aguardando o serviço de telemetria do PC…')).toBeTruthy();
  });
});
