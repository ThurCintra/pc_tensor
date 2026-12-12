import { useCallback, useEffect, useState } from 'react';
import { Badge, EmptyState, InfoBar, Setting } from '../components/ui';
import { PROFILE_LABELS } from '../pit-wall/layout';
import { useSentinel } from '../realtime/useSentinel';
import type { DetectedGame, Profile, ProfileRule } from '../realtime/protocol';

const PROFILES: Profile[] = ['COMPETITIVE_FPS', 'AAA_GRAPHICS', 'DEV_WORKSTATION', 'IDLE'];
const STORE_LABEL: Record<DetectedGame['store'], string> = { STEAM: 'Steam', EPIC: 'Epic' };

type Feedback = { tone: 'success' | 'caution' | 'critical'; message: string } | null;

function errorText(err: unknown, fallback: string): string {
  return err instanceof Error && err.message ? err.message : fallback;
}

/** O que vale hoje para o jogo, em palavras. */
function currentText(game: DetectedGame): string {
  if (game.rule) return `Seu perfil: ${PROFILE_LABELS[game.rule]}`;
  if (game.builtin) return `Reconhecido: ${PROFILE_LABELS[game.builtin]}`;
  return 'Automático, pelo uso da GPU';
}

/** As regras salvas são a fonte do perfil de cada jogo (a lista de jogos pode ser de antes de uma mudança). */
function withRules(list: DetectedGame[], saved: ProfileRule[]): DetectedGame[] {
  const byExe = new Map(saved.map((r) => [r.exe, r.profile]));
  return list.map((g) => {
    const rule = byExe.get(g.exe) ?? null;
    return { ...g, rule, suggested: rule ?? g.builtin ?? 'AAA_GRAPHICS' };
  });
}

/**
 * Configurações → Perfis por jogo: os jogos instalados pela Steam e pela Epic com o perfil de cada um (o que muda o
 * layout do Pit Wall quando o jogo está em foco). Um clique cria a regra com o perfil sugerido; a lista vem do
 * serviço nativo (DETECT_GAMES), que só responde ao app do próprio PC.
 */
export function GameProfilesSection() {
  const { store, status } = useSentinel();
  const [games, setGames] = useState<DetectedGame[] | null>(null);
  const [rules, setRules] = useState<ProfileRule[]>([]);
  const [choice, setChoice] = useState<Record<string, Profile>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<Feedback>(null);

  const fetchAll = useCallback(
    () => Promise.all([store.send('DETECT_GAMES', {}), store.send('GET_PROFILE_RULES', {})]),
    [store],
  );

  useEffect(() => {
    if (status !== 'online') return undefined;
    let active = true;
    fetchAll()
      .then(([detected, saved]) => {
        if (!active) return;
        setGames(withRules(detected.games, saved.rules));
        setRules(saved.rules);
      })
      .catch((err) => {
        if (!active) return;
        setGames([]);
        setFeedback({ tone: 'critical', message: errorText(err, 'Não foi possível procurar os jogos instalados.') });
      });
    return () => {
      active = false;
    };
  }, [status, fetchAll]);

  const applyRules = (saved: ProfileRule[]) => {
    setRules(saved);
    setGames((list) => (list ? withRules(list, saved) : list));
  };

  const save = async (game: DetectedGame, profile: Profile) => {
    setBusy(game.exe);
    setFeedback(null);
    try {
      const result = await store.send('SET_PROFILE_RULE', { exe: game.exe, profile });
      applyRules(result.rules);
      setChoice(({ [game.exe]: _done, ...rest }) => rest);
      setFeedback({
        tone: 'success',
        message: `${game.name} agora usa o perfil ${PROFILE_LABELS[profile]} quando está em primeiro plano.`,
      });
    } catch (err) {
      setFeedback({ tone: 'critical', message: errorText(err, `Não foi possível salvar o perfil de ${game.name}.`) });
    } finally {
      setBusy(null);
    }
  };

  const remove = async (exe: string, name: string) => {
    setBusy(exe);
    setFeedback(null);
    try {
      const result = await store.send('REMOVE_PROFILE_RULE', { exe });
      applyRules(result.rules);
      setChoice(({ [exe]: _done, ...rest }) => rest);
      setFeedback({ tone: 'success', message: `${name} voltou ao perfil automático.` });
    } catch (err) {
      setFeedback({ tone: 'critical', message: errorText(err, `Não foi possível remover o perfil de ${name}.`) });
    } finally {
      setBusy(null);
    }
  };

  /** Cria a regra, com o perfil sugerido, para cada jogo que ainda não tem perfil nenhum. */
  const createAll = async (pending: DetectedGame[]) => {
    setBusy('all');
    setFeedback(null);
    const failed: string[] = [];
    let saved: ProfileRule[] | null = null;
    for (const game of pending) {
      try {
        saved = (await store.send('SET_PROFILE_RULE', { exe: game.exe, profile: choice[game.exe] ?? game.suggested }))
          .rules;
      } catch {
        failed.push(game.name);
      }
    }
    if (saved) applyRules(saved);
    setChoice({});
    setBusy(null);
    const done = pending.length - failed.length;
    setFeedback(
      failed.length === 0
        ? { tone: 'success', message: `${done === 1 ? '1 perfil criado' : `${done} perfis criados`}.` }
        : { tone: 'caution', message: `Não deu para criar o perfil de: ${failed.join(', ')}.` },
    );
  };

  const refresh = () => {
    setBusy('refresh');
    setFeedback(null);
    fetchAll()
      .then(([detected, saved]) => {
        setGames(withRules(detected.games, saved.rules));
        setRules(saved.rules);
      })
      .catch((err) => setFeedback({ tone: 'critical', message: errorText(err, 'Não foi possível procurar os jogos.') }))
      .finally(() => setBusy(null));
  };

  if (status !== 'online') {
    return <Setting title="Jogos instalados" description="Aguardando o serviço de telemetria do PC…" />;
  }

  const unclassified = games?.filter((g) => !g.rule && !g.builtin) ?? [];
  const detectedExes = new Set(games?.map((g) => g.exe));
  const otherRules = rules.filter((r) => !detectedExes.has(r.exe));

  return (
    <>
      <Setting
        stacked
        title="Jogos instalados"
        description={
          <>
            Jogos da Steam e da Epic deste PC. O perfil muda o Pit Wall quando o jogo está em primeiro plano: em{' '}
            <b>FPS competitivo</b> a latência vem primeiro; em <b>Jogo gráfico pesado</b>, GPU e VRAM.
          </>
        }
      >
        <div className="stack">
          {feedback && (
            <InfoBar tone={feedback.tone} onDismiss={() => setFeedback(null)}>
              {feedback.message}
            </InfoBar>
          )}

          {games === null ? (
            <p className="muted">Procurando os jogos instalados…</p>
          ) : games.length === 0 ? (
            <EmptyState>Nenhum jogo da Steam ou da Epic encontrado neste PC.</EmptyState>
          ) : (
            <table className="table">
              <thead>
                <tr>
                  <th>Jogo</th>
                  <th className="hide-sm">Hoje</th>
                  <th>Perfil</th>
                  <th className="num">
                    <span className="sr-only">Ação</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {games.map((game) => {
                  const selected = choice[game.exe] ?? game.suggested;
                  const changed = game.rule !== null && selected !== game.rule;
                  return (
                    <tr key={game.exe}>
                      <td className="name" title={`${game.exe}.exe`}>
                        {game.name} <Badge>{STORE_LABEL[game.store]}</Badge>
                      </td>
                      <td className="hide-sm muted">{currentText(game)}</td>
                      <td>
                        <select
                          className="input auto"
                          aria-label={`Perfil de ${game.name}`}
                          value={selected}
                          disabled={busy !== null}
                          onChange={(e) => setChoice((c) => ({ ...c, [game.exe]: e.target.value as Profile }))}
                        >
                          {PROFILES.map((p) => (
                            <option key={p} value={p}>
                              {PROFILE_LABELS[p]}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="num">
                        {game.rule === null ? (
                          <button className="btn" disabled={busy !== null} onClick={() => save(game, selected)}>
                            {busy === game.exe ? 'Salvando…' : 'Criar perfil'}
                          </button>
                        ) : changed ? (
                          <button className="btn accent" disabled={busy !== null} onClick={() => save(game, selected)}>
                            {busy === game.exe ? 'Salvando…' : 'Salvar'}
                          </button>
                        ) : (
                          <button
                            className="btn"
                            disabled={busy !== null}
                            onClick={() => remove(game.exe, game.name)}
                            aria-label={`Voltar ${game.name} ao perfil automático`}
                          >
                            {busy === game.exe ? 'Removendo…' : 'Automático'}
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}

          <div className="cluster">
            {unclassified.length > 0 && (
              <button className="btn accent" disabled={busy !== null} onClick={() => createAll(unclassified)}>
                {busy === 'all'
                  ? 'Criando…'
                  : `Criar perfis para ${unclassified.length === 1 ? '1 jogo' : `${unclassified.length} jogos`} sem perfil`}
              </button>
            )}
            <button className="btn" disabled={busy !== null} onClick={refresh}>
              {busy === 'refresh' ? 'Procurando…' : 'Procurar de novo'}
            </button>
          </div>
          <p className="hint">
            Jogos ainda baixando aparecem quando o download termina. Sem perfil, um jogo desconhecido é tratado como
            pesado enquanto a GPU passa de 70%.
          </p>
        </div>
      </Setting>

      {otherRules.length > 0 && (
        <Setting
          stacked
          title="Outros perfis salvos"
          description="Regras de executáveis que não vieram da Steam ou Epic."
        >
          <table className="table">
            <tbody>
              {otherRules.map((rule) => (
                <tr key={rule.exe}>
                  <td className="name">{rule.exe}.exe</td>
                  <td className="muted">{PROFILE_LABELS[rule.profile]}</td>
                  <td className="num">
                    <button
                      className="btn"
                      disabled={busy !== null}
                      onClick={() => remove(rule.exe, `${rule.exe}.exe`)}
                      aria-label={`Remover o perfil de ${rule.exe}.exe`}
                    >
                      Remover
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Setting>
      )}
    </>
  );
}
