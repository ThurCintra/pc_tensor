import { useMemo, useState } from 'react';
import { DownloadSimple, GameController, Pulse, Sigma, Thermometer, Timer } from '@phosphor-icons/react';
import { PageHeader, Card, Segmented, Rows, Row, EmptyState } from '../components/ui';
import { LineChart } from '../components/LineChart';
import { isNum, DASH } from '../lib/format';
import { gameLabel, historyCsv, summarizeKey } from '../lib/history';

const RANGES = [
  { value: 5, label: '5 min' },
  { value: 15, label: '15 min' },
  { value: 60, label: '1 h' },
  { value: 360, label: '6 h' },
  { value: 1440, label: '24 h' },
];

/** Até 1 h o gráfico usa todas as leituras; acima, as médias de 30 s. */
const FULL_RESOLUTION_MINUTES = 60;

const hourMinute = (t) => new Date(t).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });

/** Baixa o CSV do intervalo (no PC abre a janela de salvar; no celular vai para os downloads). */
function downloadCsv(samples, sessions) {
  const blob = new Blob([historyCsv(samples, sessions)], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const stamp = new Date().toISOString().slice(0, 16).replace('T', '-').replace(':', '');
  a.href = url;
  a.download = `pc-sentinel-historico-${stamp}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

function statText(stats, unit) {
  if (!isNum(stats.avg)) return DASH;
  return `${stats.min.toFixed(0)} / ${stats.avg.toFixed(0)} / ${stats.max.toFixed(0)} ${unit}`;
}

/** O que o detector de sessões está fazendo agora: sessão aberta, detectando carga alta ou em repouso. */
export function sessionStatusText(session) {
  if (!session) return null;
  if (session.state === 'HIGH_LOAD' || session.state === 'COOLDOWN') {
    const since = isNum(session.sessionStartTime)
      ? ` desde ${new Date(session.sessionStartTime).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`
      : '';
    return session.state === 'COOLDOWN'
      ? `Sessão em andamento${since}: carga baixa, encerra em 1 min se continuar assim.`
      : `Sessão em andamento${since}.`;
  }
  if (session.armingProgress > 0) {
    return `Carga alta detectada: a sessão começa em instantes (${Math.round(session.armingProgress * 100)}%).`;
  }
  return null;
}

export function History({ history, longHistory = [], gameSessions = [], metrics, lastReport }) {
  const [minutes, setMinutes] = useState(5);
  const thresholds = metrics?.alerts?.thresholds;
  const bucketed = minutes > FULL_RESOLUTION_MINUTES;

  // A janela termina na amostra mais recente (chega uma a cada 1,2 s), não no relógio
  const samples = useMemo(() => {
    const source = bucketed ? longHistory : history;
    const latest = history.length > 0 ? history[history.length - 1].t : 0;
    const since = latest - minutes * 60 * 1000;
    return source.filter((s) => s.t >= since);
  }, [history, longHistory, minutes, bucketed]);

  const stats = useMemo(
    () => ({
      cpuTemp: summarizeKey(samples, 'cpuTemp'),
      gpuTemp: summarizeKey(samples, 'gpuTemp'),
      cpuLoad: summarizeKey(samples, 'cpuLoad'),
      ram: summarizeKey(samples, 'ramPercent'),
    }),
    [samples],
  );

  // Jogos em primeiro plano que cruzam o intervalo, como marcações no gráfico
  const games = useMemo(() => {
    const first = samples[0]?.t;
    if (first === undefined) return [];
    return gameSessions.filter((g) => g.end === null || g.end >= first);
  }, [gameSessions, samples]);
  const markers = games.map((g) => ({ start: g.start, end: g.end, label: gameLabel(g.exe) }));
  const coveredMinutes = history.length > 1 ? (history[history.length - 1].t - history[0].t) / 60000 : 0;

  const hasTemps = samples.some((s) => isNum(s.cpuTemp) || isNum(s.gpuTemp));
  const report = lastReport || metrics?.sessionBenchmark?.lastReport;
  const sessionStatus = sessionStatusText(metrics?.sessionBenchmark);

  return (
    <div className="page">
      <PageHeader title="Histórico" subtitle="Leituras guardadas enquanto o app está aberto, até 24 horas">
        <Segmented options={RANGES} value={minutes} onChange={setMinutes} label="Intervalo" />
        <button
          className="btn"
          disabled={samples.length === 0}
          onClick={() => downloadCsv(samples, gameSessions)}
          title="Exporta as leituras do intervalo escolhido"
        >
          <DownloadSimple size={16} aria-hidden />
          Exportar CSV
        </button>
      </PageHeader>

      {bucketed && samples.length < 2 && (
        <p className="muted" role="status">
          {coveredMinutes < 1
            ? 'Ainda não há leituras suficientes.'
            : `O app está aberto há ${Math.floor(coveredMinutes)} min: as médias de 30 s aparecem aqui conforme o tempo passa. Use 1 h para ver tudo até agora.`}
        </p>
      )}

      <Card title="Temperatura" icon={Thermometer}>
        {hasTemps ? (
          <LineChart
            samples={samples}
            markers={markers}
            min={20}
            max={105}
            unit=" °C"
            threshold={thresholds?.cpuTempC}
            series={[
              { key: 'cpuTemp', label: 'CPU', color: 'var(--chart-1)' },
              { key: 'gpuTemp', label: 'GPU', color: 'var(--chart-2)' },
            ]}
          />
        ) : (
          <EmptyState>Nenhuma leitura de temperatura neste intervalo.</EmptyState>
        )}
      </Card>

      <Card title="Uso" icon={Pulse}>
        {samples.length > 1 ? (
          <LineChart
            samples={samples}
            markers={markers}
            unit="%"
            series={[
              { key: 'cpuLoad', label: 'Processador', color: 'var(--chart-1)' },
              { key: 'ramPercent', label: 'Memória', color: 'var(--chart-3)' },
            ]}
          />
        ) : (
          <EmptyState>Coletando amostras…</EmptyState>
        )}
      </Card>

      <div className="grid-2">
        <Card title="Resumo do intervalo" icon={Sigma} action={<span className="hint">mín / média / máx</span>}>
          <Rows>
            <Row label="Temperatura da CPU">{statText(stats.cpuTemp, '°C')}</Row>
            <Row label="Temperatura da GPU">{statText(stats.gpuTemp, '°C')}</Row>
            <Row label="Uso do processador">{statText(stats.cpuLoad, '%')}</Row>
            <Row label="Uso de memória">{statText(stats.ram, '%')}</Row>
            <Row label={bucketed ? 'Pontos (médias de 30 s)' : 'Amostras'}>{samples.length}</Row>
          </Rows>
        </Card>

        <Card title="Jogos no intervalo" icon={GameController}>
          {games.length > 0 ? (
            <Rows>
              {games.map((g) => (
                <Row key={`${g.exe}-${g.start}`} label={gameLabel(g.exe)}>
                  {g.end === null
                    ? `desde ${hourMinute(g.start)}`
                    : `${hourMinute(g.start)} – ${hourMinute(g.end)} (${Math.max(1, Math.round((g.end - g.start) / 60000))} min)`}
                </Row>
              ))}
            </Rows>
          ) : (
            <p className="muted">
              Quando um jogo fica em primeiro plano (perfil FPS competitivo ou jogo pesado), ele aparece aqui e é
              marcado nos gráficos.
            </p>
          )}
        </Card>

        <Card title="Última sessão de carga" icon={Timer}>
          <div className="stack">
            {sessionStatus && (
              <p className="muted" role="status">
                {sessionStatus}
              </p>
            )}
            {report ? (
              <Rows>
                <Row label="Duração">{report.durationFormatted}</Row>
                <Row label="CPU (pico / média)">
                  {isNum(report.cpu?.peakTemp) ? `${report.cpu.peakTemp} / ${report.cpu.avgTemp} °C` : DASH}
                </Row>
                <Row label="GPU (pico / média)">
                  {isNum(report.gpu?.peakTemp) ? `${report.gpu.peakTemp} / ${report.gpu.avgTemp} °C` : DASH}
                </Row>
                <Row label="Memória (pico)">{isNum(report.ram?.peakUsedGB) ? `${report.ram.peakUsedGB} GB` : DASH}</Row>
                <Row label="Gargalo predominante">{report.bottleneckDominant || DASH}</Row>
              </Rows>
            ) : (
              <p className="muted">
                Uma sessão começa quando o processador ou a placa de vídeo passam de 60% de uso por cerca de 1 minuto
                (jogo, renderização) e termina depois de 1 minuto em repouso. O resumo aparece aqui.
              </p>
            )}
          </div>
        </Card>
      </div>
    </div>
  );
}
