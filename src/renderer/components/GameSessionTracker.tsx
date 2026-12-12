import { useEffect } from 'react';
import { useSentinel } from '../realtime/useSentinel';
import { updateGameSessions, type GameSession } from '../lib/history';

/**
 * Acompanha o app em primeiro plano pelo serviço nativo (perfil FPS competitivo ou jogo pesado) e avisa quando uma
 * sessão de jogo começa ou termina, para o Histórico marcar no gráfico. Não desenha nada; fica montado no App para
 * registrar mesmo com a tela do Histórico fechada. As sessões ficam com quem monta (o App), não aqui.
 */
export function GameSessionTracker({
  sessions,
  onChange,
}: {
  sessions: GameSession[];
  onChange: (sessions: GameSession[]) => void;
}) {
  const { status, frame } = useSentinel();

  useEffect(() => {
    const context = status === 'online' && frame ? frame.context : null;
    const next = updateGameSessions(sessions, context, Date.now());
    if (next !== sessions) onChange(next);
  }, [status, frame, sessions, onChange]);

  return null;
}
