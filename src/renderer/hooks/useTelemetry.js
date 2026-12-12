import { useEffect, useRef, useState } from 'react';
import { getTransport } from '../lib/transport';
import { isNum } from '../lib/format';
import { MAX_BUCKETS, MAX_FULL_SAMPLES, addToBucket, appendCapped } from '../lib/history';

function toSample(m) {
  return {
    t: m.timestamp || Date.now(),
    cpuTemp: isNum(m.temperatures?.cpuMain) ? m.temperatures.cpuMain : null,
    gpuTemp: isNum(m.temperatures?.gpu) ? m.temperatures.gpu : null,
    cpuLoad: isNum(m.cpu?.loadPercent) ? m.cpu.loadPercent : null,
    ramPercent: isNum(m.memory?.percentUsed) ? m.memory.percentUsed : null,
  };
}

/**
 * Estado ao vivo da telemetria: último snapshot, histórico da sessão, picos reais,
 * status da conexão e o último relatório de sessão térmica.
 * O histórico tem duas camadas: `history`, com todas as leituras da última hora, e `longHistory`, com médias de
 * 30 s (mais mínimo e máximo) das últimas 24 h.
 */
export function useTelemetry() {
  const [metrics, setMetrics] = useState(null);
  const [history, setHistory] = useState([]);
  const [longHistory, setLongHistory] = useState([]);
  const bucketRef = useRef(null);
  const [status, setStatus] = useState('connecting');
  const [sessionReport, setSessionReport] = useState(null);

  useEffect(() => {
    const transport = getTransport();

    const unsubMetrics = transport.subscribeMetrics((data) => {
      setMetrics(data);
      const sample = toSample(data);
      setHistory((prev) => appendCapped(prev, sample, MAX_FULL_SAMPLES));
      const { bucket, closed } = addToBucket(bucketRef.current, sample);
      bucketRef.current = bucket;
      if (closed) setLongHistory((prev) => appendCapped(prev, closed, MAX_BUCKETS));
    });
    const unsubReport = transport.subscribeSessionReport(setSessionReport);
    const unsubStatus = transport.subscribeStatus(setStatus);

    return () => {
      unsubMetrics();
      unsubReport();
      unsubStatus();
    };
  }, []);

  return {
    metrics,
    history,
    longHistory,
    status,
    sessionReport,
    dismissSessionReport: () => setSessionReport(null),
  };
}

export function peakOf(history, key) {
  let peak = null;
  for (const sample of history) {
    if (isNum(sample[key]) && (peak === null || sample[key] > peak)) peak = sample[key];
  }
  return peak;
}
