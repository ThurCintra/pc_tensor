import { useCallback, useEffect, useState } from 'react';
import { Power } from '@phosphor-icons/react';
import { Card, Badge, InfoBar, Switch, EmptyState } from '../components/ui';
import { Dialog } from '../components/Dialog';
import { getTransport } from '../lib/transport';

/**
 * Controles → Inicialização com o Windows: os mesmos itens da aba Inicializar do Gerenciador de Tarefas, com os
 * apps pesados conhecidos destacados e um botão para desativar todos os recomendados de uma vez.
 * Só no app do PC (capability `startupApps`).
 */
export function StartupAppsCard() {
  const transport = getTransport();
  const [apps, setApps] = useState(null);
  const [busy, setBusy] = useState(null);
  const [result, setResult] = useState(null);
  const [confirm, setConfirm] = useState(false);

  const apply = useCallback((response, successMessage) => {
    if (!response?.ok) {
      setResult({ tone: 'critical', message: response?.error || 'Não foi possível concluir.' });
      return;
    }
    if (response.apps) setApps(response.apps);
    if (successMessage) setResult({ tone: 'success', message: successMessage });
  }, []);

  useEffect(() => {
    let active = true;
    transport.getStartupApps().then((response) => active && apply(response));
    return () => {
      active = false;
    };
  }, [transport, apply]);

  const toggle = async (app, enabled) => {
    setBusy(app.id);
    setResult(null);
    apply(await transport.setStartupAppEnabled(app.id, enabled));
    setBusy(null);
  };

  const disableRecommended = async () => {
    setConfirm(false);
    setBusy('recommended');
    setResult(null);
    const response = await transport.disableRecommendedStartupApps();
    setBusy(null);
    if (!response?.ok) return apply(response);
    setApps(response.apps);
    const done = response.disabled.length;
    const failed = response.failed;
    if (failed.length === 0) {
      setResult({
        tone: 'success',
        message: `${done === 1 ? '1 programa desativado' : `${done} programas desativados`}. Vale a partir do próximo início do Windows.`,
      });
    } else {
      setResult({
        tone: 'caution',
        message: `${done} desativado(s). Não deu para desativar: ${failed.map((f) => f.error).join(' ')}`,
      });
    }
  };

  const recommended = apps?.filter((a) => a.recommended) ?? [];
  const enabledCount = apps?.filter((a) => a.enabled).length ?? 0;

  return (
    <Card
      title="Inicialização com o Windows"
      icon={Power}
      action={
        recommended.length > 0 && (
          <button className="btn accent" disabled={busy !== null} onClick={() => setConfirm(true)}>
            {busy === 'recommended' ? 'Desativando…' : `Desativar recomendados (${recommended.length})`}
          </button>
        )
      }
      footer={
        <p className="hint">
          &ldquo;Impacto alto&rdquo; vem de uma lista do PC Sentinel com apps conhecidos por pesar ao ligar o PC
          (launchers de jogos, chat, música), não de uma medição. Desativar não desinstala nada: dá para reativar aqui
          ou no Gerenciador de Tarefas.
        </p>
      }
    >
      <div className="stack">
        {result && (
          <InfoBar tone={result.tone} onDismiss={() => setResult(null)}>
            {result.message}
          </InfoBar>
        )}

        {apps === null ? (
          <p className="muted">Lendo os programas da inicialização…</p>
        ) : apps.length === 0 ? (
          <EmptyState>Nenhum programa abre junto com o Windows.</EmptyState>
        ) : (
          <>
            <p className="muted">
              {enabledCount === 1 ? '1 programa abre' : `${enabledCount} programas abrem`} com o Windows
              {recommended.length > 0
                ? `; ${recommended.length === 1 ? '1 é pesado e pode' : `${recommended.length} são pesados e podem`} ser desativado${recommended.length === 1 ? '' : 's'}.`
                : '. Nenhum app pesado conhecido está ativado.'}
            </p>
            <table className="table">
              <thead>
                <tr>
                  <th>Programa</th>
                  <th className="hide-sm">Impacto</th>
                  <th className="num">Ativado</th>
                </tr>
              </thead>
              <tbody>
                {apps.map((app) => (
                  <tr key={app.id}>
                    <td className="name" title={app.command}>
                      {app.name}
                    </td>
                    <td className="hide-sm">
                      {app.impact === 'high' ? (
                        <Badge tone={app.enabled ? 'caution' : undefined}>Impacto alto</Badge>
                      ) : (
                        <span className="faint">—</span>
                      )}
                    </td>
                    <td className="num">
                      <Switch
                        checked={app.enabled}
                        disabled={busy !== null}
                        onChange={(enabled) => toggle(app, enabled)}
                        label={<span className="sr-only">{`${app.enabled ? 'Desativar' : 'Ativar'} ${app.name}`}</span>}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        )}
      </div>

      {confirm && (
        <Dialog
          title="Desativar os programas recomendados?"
          onClose={() => setConfirm(false)}
          footer={
            <>
              <button className="btn accent" onClick={disableRecommended}>
                Desativar
              </button>
              <button className="btn" onClick={() => setConfirm(false)}>
                Cancelar
              </button>
            </>
          }
        >
          <p className="muted">
            Eles deixam de abrir junto com o Windows, mas continuam instalados e abrem normalmente quando você quiser:
          </p>
          <ul>
            {recommended.map((app) => (
              <li key={app.id}>{app.name}</li>
            ))}
          </ul>
        </Dialog>
      )}
    </Card>
  );
}
