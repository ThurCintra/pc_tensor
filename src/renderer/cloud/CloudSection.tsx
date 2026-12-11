import { useEffect, useState, type FormEvent } from 'react';
import { Setting } from '../components/ui';
import { useSentinel } from '../realtime/useSentinel';
import type { CloudStatus } from '../realtime/protocol';

const STATE_TEXT: Record<CloudStatus['state'], string> = {
  UNPAIRED: 'Este PC não está vinculado a uma conta.',
  CONNECTING: 'Conectando à nuvem…',
  CONNECTED: 'Conectado',
  OFFLINE: 'Sem conexão com a nuvem; tentando de novo',
  UNAUTHORIZED: 'Este PC foi removido da conta no site. Vincule de novo.',
};

const API_URL_KEY = 'pc-sentinel-cloud-url';

/** Site oficial do pc_tensor Cloud. Quem hospeda a própria nuvem troca o endereço no campo. */
export const DEFAULT_CLOUD_URL = 'https://pc-tensor-cloud.vercel.app';

/** Endereço do último vínculo feito neste PC ou, sem nenhum, o site oficial. */
export function readSavedUrl(): string {
  try {
    return window.localStorage.getItem(API_URL_KEY) || DEFAULT_CLOUD_URL;
  } catch {
    return DEFAULT_CLOUD_URL;
  }
}

/**
 * Configurações → pc_tensor Cloud: vincula este PC à conta do site com o código de 6 dígitos (uma vez) e
 * mostra o estado da conexão. O pedido vai para o serviço nativo, que guarda o token cifrado (DPAPI).
 */
export function CloudSection() {
  const { store, status: connection } = useSentinel();
  const [cloud, setCloud] = useState<CloudStatus | null>(null);
  const [apiUrl, setApiUrl] = useState(readSavedUrl);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // O estado da nuvem muda sozinho (reconexões, modo ao vivo): consulta a cada 3 s enquanto a tela está aberta
  useEffect(() => {
    if (connection !== 'online') return undefined;
    let active = true;
    const refresh = () =>
      store
        .send('CLOUD_STATUS', {})
        .then((s) => active && setCloud(s))
        .catch(() => undefined);
    refresh();
    const timer = window.setInterval(refresh, 3000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [store, connection]);

  const pair = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const url = apiUrl.trim().replace(/\/$/, '');
      setCloud(await store.send('CLOUD_PAIR', { code: code.trim(), apiUrl: url }));
      setCode('');
      try {
        window.localStorage.setItem(API_URL_KEY, url);
      } catch {
        // sem armazenamento: só não lembra o endereço
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível vincular.');
    } finally {
      setBusy(false);
    }
  };

  const unpair = async () => {
    setBusy(true);
    try {
      setCloud(await store.send('CLOUD_UNPAIR', {}));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível desvincular.');
    } finally {
      setBusy(false);
    }
  };

  if (connection !== 'online' || !cloud) {
    return <Setting title="Conta na nuvem" description="Aguardando o serviço de telemetria do PC…" />;
  }

  const paired = cloud.state !== 'UNPAIRED' && cloud.state !== 'UNAUTHORIZED';
  const description =
    cloud.state === 'CONNECTED'
      ? `${STATE_TEXT.CONNECTED} a ${cloud.apiUrl} · ${cloud.mode === 'LIVE' ? 'alguém está vendo ao vivo' : 'enviando um resumo por minuto'}`
      : cloud.state === 'OFFLINE' && cloud.lastError
        ? `${STATE_TEXT.OFFLINE} (${cloud.lastError})`
        : STATE_TEXT[cloud.state];

  return (
    <>
      <Setting title="Conta na nuvem" description={description}>
        {paired && (
          <button className="btn danger" onClick={unpair} disabled={busy}>
            Desvincular
          </button>
        )}
      </Setting>

      {!paired && (
        <Setting
          as="form"
          stacked
          onSubmit={pair}
          title="Vincular este PC"
          description={
            <>
              Entre no site com a sua conta, abra <b>Meus Computadores → Adicionar computador</b> e digite aqui o código
              de 6 dígitos.
            </>
          }
        >
          <div className="cluster">
            <input
              className="input grow"
              type="url"
              placeholder={DEFAULT_CLOUD_URL}
              aria-label="Endereço do site"
              value={apiUrl}
              onChange={(e) => setApiUrl(e.target.value)}
              required
            />
            <input
              className="input code"
              inputMode="numeric"
              pattern="\d{6}"
              maxLength={6}
              placeholder="000000"
              aria-label="Código de 6 dígitos"
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
              required
            />
            <button className="btn accent" type="submit" disabled={busy || code.length !== 6}>
              {busy ? 'Vinculando…' : 'Vincular'}
            </button>
          </div>
          {error && (
            <div className="field-error" role="alert">
              {error}
            </div>
          )}
        </Setting>
      )}
    </>
  );
}
