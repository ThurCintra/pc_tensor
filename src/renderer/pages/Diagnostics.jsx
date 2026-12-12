import { useEffect, useRef, useState } from 'react';
import { GraphicsCard, HardDrive, Memory } from '@phosphor-icons/react';
import { Badge, Card, EmptyState, InfoBar, Meter, Row, Rows, Section } from '../components/ui';
import { getTransport } from '../lib/transport';
import { formatBytes, isNum, DASH } from '../lib/format';
import { DURATION_S, analyzeGpuRun, createGpuStress, nextDrawCount } from '../lib/gpu-stress';

const LEVEL_TONE = { ok: 'success', caution: 'caution', critical: 'critical', unknown: '' };
const INFO_TONE = { ok: 'success', caution: 'caution', critical: 'critical' };
const BADGE_TEXT = { ok: 'Saudável', caution: 'Atenção', critical: 'Crítico' };

/** Saúde dos discos pelo Windows: estado geral sempre; desgaste, temperatura e erros só como administrador. */
export function DiskHealthCard() {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    let active = true;
    getTransport()
      .getDiskHealth()
      .then((res) => {
        if (!active) return;
        if (res.ok) setData(res);
        else setError(res.error);
      })
      .catch(() => active && setError('Não foi possível ler a saúde dos discos.'));
    return () => {
      active = false;
    };
  }, []);

  return (
    <Card
      title="Saúde dos discos"
      icon={HardDrive}
      footer={
        <p className="hint">
          Dados do próprio Windows (SMART). Desgaste, temperatura, horas ligado e erros só aparecem com o app aberto
          como administrador.
        </p>
      }
    >
      {error ? (
        <InfoBar tone="critical">{error}</InfoBar>
      ) : data === null ? (
        <p className="muted">Lendo os discos…</p>
      ) : data.disks.length === 0 ? (
        <EmptyState>Nenhum disco encontrado.</EmptyState>
      ) : (
        <div className="stack">
          {data.disks.map((disk) => (
            <div key={disk.id} className="stack-sm">
              <div className="cluster">
                <b>{disk.name}</b>
                <Badge tone={LEVEL_TONE[disk.level]} dot>
                  {BADGE_TEXT[disk.level] ?? disk.healthLabel}
                </Badge>
              </div>
              <Rows>
                <Row label="Tipo">
                  {[disk.media, disk.bus, isNum(disk.sizeBytes) ? formatBytes(disk.sizeBytes, 0) : null]
                    .filter(Boolean)
                    .join(' · ') || DASH}
                </Row>
                {disk.countersAvailable && (
                  <>
                    {disk.media === 'SSD' && (
                      <Row label="Vida útil usada">{isNum(disk.wear) ? `${disk.wear}%` : DASH}</Row>
                    )}
                    <Row label="Temperatura">{isNum(disk.temperature) ? `${disk.temperature} °C` : DASH}</Row>
                    <Row label="Horas ligado">
                      {isNum(disk.powerOnHours) ? `${disk.powerOnHours.toLocaleString('pt-BR')} h` : DASH}
                    </Row>
                    <Row label="Erros sem correção">
                      {isNum(disk.readErrors) || isNum(disk.writeErrors)
                        ? (disk.readErrors || 0) + (disk.writeErrors || 0)
                        : DASH}
                    </Row>
                  </>
                )}
              </Rows>
              {disk.issues.map((issue) => (
                <p key={issue} className="muted">
                  {issue}
                </p>
              ))}
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}

/** Teste rápido de memória: grava e confere padrões num bloco da RAM livre. */
export function MemoryTestCard() {
  const [progress, setProgress] = useState(null);
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);
  const running = progress !== null;

  useEffect(() => getTransport().subscribeMemoryTestProgress((p) => setProgress(p)), []);

  const run = async () => {
    setResult(null);
    setError(null);
    setProgress({ progress: 0 });
    try {
      const res = await getTransport().runMemoryTest();
      if (res.ok) setResult(res.result);
      else setError(res.error);
    } catch {
      setError('O teste de memória falhou.');
    } finally {
      setProgress(null);
    }
  };

  const openWindowsDiagnostic = async () => {
    const res = await getTransport().openWindowsMemoryDiagnostic();
    if (!res.ok) setError(res.error);
  };

  return (
    <Card
      title="Teste de memória"
      icon={Memory}
      action={
        running ? (
          <button className="btn" onClick={() => getTransport().cancelMemoryTest()}>
            Cancelar
          </button>
        ) : (
          <button className="btn accent" onClick={run}>
            Testar memória
          </button>
        )
      }
      footer={
        <p className="hint">
          Grava e confere padrões em parte da memória livre, com o Windows ligado. Para testar a memória inteira, use o
          Diagnóstico de Memória do Windows, que roda ao reiniciar o PC.{' '}
          <button className="btn subtle" onClick={openWindowsDiagnostic} disabled={running}>
            Abrir o Diagnóstico de Memória do Windows
          </button>
        </p>
      }
    >
      <div className="stack">
        {running && (
          <>
            <Meter value={Math.round(progress.progress * 100)} label="Progresso do teste de memória" />
            <p className="muted" role="status">
              {progress.sizeMb ? `Testando ${progress.sizeMb} MB` : 'Preparando'}
              {progress.pass ? ` · passada ${progress.pass} de 3` : ''}… {Math.round(progress.progress * 100)}%
            </p>
          </>
        )}
        {error && <InfoBar tone="critical">{error}</InfoBar>}
        {result &&
          (result.errors === 0 ? (
            <InfoBar tone="success">
              Nenhum erro em {result.sizeMb} MB, em {result.passes} passadas (
              {result.durationS.toFixed(1).replace('.', ',')} s).
            </InfoBar>
          ) : (
            <InfoBar tone="critical">
              A memória devolveu {result.errors} valor(es) diferente(s) do gravado. Rode o Diagnóstico de Memória do
              Windows e, se confirmar, teste os pentes um por vez.
            </InfoBar>
          ))}
        {result && (
          <Rows>
            <Row label="Memória testada">{result.sizeMb} MB</Row>
            <Row label="Velocidade de escrita">
              {isNum(result.writeGBps) ? `${result.writeGBps.toFixed(1).replace('.', ',')} GB/s` : DASH}
            </Row>
          </Rows>
        )}
        {!running && !result && !error && <p className="muted">Leva alguns segundos e não mexe nos seus arquivos.</p>}
      </div>
    </Card>
  );
}

/** Teste da placa de vídeo: 1 minuto de carga em WebGL, com temperatura e uso pela telemetria. */
export function GpuTestCard({ metrics }) {
  const canvasRef = useRef(null);
  const metricsRef = useRef(metrics);
  const stopRef = useRef(null);
  const [elapsed, setElapsed] = useState(null);
  const [verdict, setVerdict] = useState(null);
  const [error, setError] = useState(null);
  const running = elapsed !== null;
  const limitC = metrics?.alerts?.thresholds?.gpuTempC;

  useEffect(() => {
    metricsRef.current = metrics;
  }, [metrics]);

  // Sair da tela no meio do teste encerra a carga
  useEffect(() => () => stopRef.current?.('unmount'), []);

  const run = () => {
    setVerdict(null);
    setError(null);
    const canvas = canvasRef.current;
    let stress;
    try {
      stress = createGpuStress(canvas);
    } catch {
      stress = null;
    }
    if (!stress) {
      setError('Este computador não oferece WebGL2, que o teste usa para carregar a placa de vídeo.');
      return;
    }

    const points = [];
    let contextLost = false;
    let draws = 8;
    let frame = 0;
    let second = { draws: 0, startedAt: performance.now() };
    const started = performance.now();
    const onLost = (event) => {
      event.preventDefault();
      contextLost = true;
    };
    const onHidden = () => document.hidden && stop('hidden');
    canvas.addEventListener('webglcontextlost', onLost);
    document.addEventListener('visibilitychange', onHidden);

    function stop(reason) {
      cancelAnimationFrame(frame);
      canvas.removeEventListener('webglcontextlost', onLost);
      document.removeEventListener('visibilitychange', onHidden);
      stopRef.current = null;
      if (!contextLost) stress.dispose();
      if (reason === 'unmount') return;
      setElapsed(null);
      if (reason === 'hidden') setError('O teste parou porque a janela foi minimizada ou ficou em segundo plano.');
      else if (reason === 'cancel') setError('Teste cancelado.');
      else setVerdict(analyzeGpuRun({ points, limitC, contextLost }));
    }
    stopRef.current = stop;

    const tick = () => {
      if (contextLost || stress.isContextLost()) {
        contextLost = true;
        stop('done');
        return;
      }
      const now = performance.now();
      const frameMs = stress.draw(draws, (now - started) / 1000);
      second.draws += draws;
      draws = nextDrawCount(draws, frameMs);

      if (now - second.startedAt >= 1000) {
        const m = metricsRef.current;
        points.push({
          t: Math.round((now - started) / 1000),
          score: (second.draws * 1000) / (now - second.startedAt),
          gpuTemp: isNum(m?.temperatures?.gpu) ? m.temperatures.gpu : null,
          gpuLoad: isNum(m?.gpu?.loadPercent) ? m.gpu.loadPercent : null,
        });
        second = { draws: 0, startedAt: now };
        setElapsed((now - started) / 1000);
      }
      if (now - started >= DURATION_S * 1000) stop('done');
      else frame = requestAnimationFrame(tick);
    };
    setElapsed(0);
    frame = requestAnimationFrame(tick);
  };

  const gpuTemp = metrics?.temperatures?.gpu;
  return (
    <Card
      title="Teste da placa de vídeo"
      icon={GraphicsCard}
      action={
        running ? (
          <button className="btn" onClick={() => stopRef.current?.('cancel')}>
            Cancelar
          </button>
        ) : (
          <button className="btn accent" onClick={run}>
            Testar por 1 minuto
          </button>
        )
      }
      footer={
        <p className="hint">
          Carrega a placa de vídeo com um efeito gráfico pesado e compara o desempenho do começo e do fim. Deixe esta
          tela aberta durante o teste.
        </p>
      }
    >
      <div className="stack">
        <canvas
          ref={canvasRef}
          width={1280}
          height={720}
          className="gpu-stress-canvas"
          hidden={!running}
          aria-label="Efeito gráfico do teste da placa de vídeo"
        />
        {running && (
          <>
            <Meter value={Math.round((elapsed / DURATION_S) * 100)} label="Progresso do teste da placa de vídeo" />
            <p className="muted" role="status">
              {Math.floor(elapsed)} de {DURATION_S} s{isNum(gpuTemp) ? ` · GPU a ${Math.round(gpuTemp)} °C` : ''}
              {isNum(metrics?.gpu?.loadPercent) ? ` · ${Math.round(metrics.gpu.loadPercent)}% de uso` : ''}
            </p>
          </>
        )}
        {error && <InfoBar tone="caution">{error}</InfoBar>}
        {verdict && (
          <>
            <InfoBar tone={INFO_TONE[verdict.level]}>{verdict.message}</InfoBar>
            <Rows>
              <Row label="Temperatura máxima">
                {isNum(verdict.maxTemp) ? `${Math.round(verdict.maxTemp)} °C` : DASH}
              </Row>
              <Row label="Uso médio da GPU">{isNum(verdict.avgLoad) ? `${Math.round(verdict.avgLoad)}%` : DASH}</Row>
              <Row label="Variação do desempenho">
                {isNum(verdict.drop)
                  ? `${verdict.drop > 0 ? '−' : '+'}${Math.abs(Math.round(verdict.drop * 100))}%`
                  : DASH}
              </Row>
            </Rows>
          </>
        )}
        {!running && !verdict && !error && (
          <p className="muted">Bom para conferir ventilação, overclock e driver antes de jogar.</p>
        )}
      </div>
    </Card>
  );
}

/** Hardware → Diagnóstico (só no app do PC). */
export function Diagnostics({ metrics }) {
  return (
    <Section title="Diagnóstico">
      <div className="grid-2">
        <DiskHealthCard />
        <div className="stack">
          <MemoryTestCard />
          <GpuTestCard metrics={metrics} />
        </div>
      </div>
    </Section>
  );
}
