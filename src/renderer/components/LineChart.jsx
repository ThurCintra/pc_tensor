import { useEffect, useMemo, useRef, useState } from 'react';
import { isNum, clockTime } from '../lib/format';

const HEIGHT = 220;
const PAD = { top: 12, right: 12, bottom: 24, left: 36 };

/** Índice da amostra mais próxima do instante `t` (as amostras estão em ordem de tempo). */
export function nearestIndex(samples, t) {
  let lo = 0;
  let hi = samples.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (samples[mid].t < t) lo = mid + 1;
    else hi = mid;
  }
  if (lo > 0 && Math.abs(samples[lo - 1].t - t) <= Math.abs(samples[lo].t - t)) return lo - 1;
  return lo;
}

/**
 * Gráfico de linhas em SVG para séries temporais da telemetria.
 * Lacunas (sem leitura) interrompem a linha em vez de serem interpoladas.
 * `markers` ({ start, end, label }) pinta um período (ex.: um jogo em primeiro plano) com uma linha no início.
 */
export function LineChart({
  samples,
  series,
  min = 0,
  max = 100,
  unit = '',
  threshold,
  height = HEIGHT,
  markers = [],
}) {
  const [hover, setHover] = useState(null);
  const wrapperRef = useRef(null);
  const [width, setWidth] = useState(800);

  // A largura real do contêiner vira o viewBox: o SVG não estica texto nem linhas
  useEffect(() => {
    const el = wrapperRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(([entry]) => setWidth(Math.max(200, Math.round(entry.contentRect.width))));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const plotW = width - PAD.left - PAD.right;
  const plotH = height - PAD.top - PAD.bottom;

  const { paths, xOf, yOf } = useMemo(() => {
    const n = samples.length;
    const xOfFn = (i) => PAD.left + (n <= 1 ? plotW : (i / (n - 1)) * plotW);
    const yOfFn = (v) => PAD.top + (1 - (Math.max(min, Math.min(max, v)) - min) / (max - min)) * plotH;
    const built = series.map((s) => {
      let d = '';
      let penDown = false;
      samples.forEach((sample, i) => {
        const v = sample[s.key];
        if (!isNum(v)) {
          penDown = false;
          return;
        }
        d += `${penDown ? 'L' : 'M'}${xOfFn(i).toFixed(1)},${yOfFn(v).toFixed(1)}`;
        penDown = true;
      });
      return { ...s, d };
    });
    return { paths: built, xOf: xOfFn, yOf: yOfFn };
  }, [samples, series, min, max, plotW, plotH]);

  const ticks = [min, min + (max - min) / 2, max];

  // Só os períodos que cruzam a janela do gráfico; o que começou antes dela fica sem a linha de início
  const first = samples[0]?.t;
  const last = samples[samples.length - 1]?.t;
  const bands =
    samples.length > 1
      ? markers
          .filter((m) => m.start <= last && (m.end === null || m.end >= first))
          .map((m) => ({
            ...m,
            x1: xOf(m.start < first ? 0 : nearestIndex(samples, m.start)),
            x2: xOf(m.end === null || m.end > last ? samples.length - 1 : nearestIndex(samples, m.end)),
            startsInside: m.start >= first,
          }))
      : [];

  const handleMove = (event) => {
    if (samples.length === 0) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const x = ((event.clientX - rect.left) / rect.width) * width;
    const ratio = (x - PAD.left) / plotW;
    const idx = Math.round(ratio * (samples.length - 1));
    setHover(Math.max(0, Math.min(samples.length - 1, idx)));
  };

  const hovered = hover !== null ? samples[hover] : null;

  return (
    <div ref={wrapperRef}>
      <svg
        className="chart"
        viewBox={`0 0 ${width} ${height}`}
        style={{ height }}
        onMouseMove={handleMove}
        onMouseLeave={() => setHover(null)}
        role="img"
        aria-label={series.map((s) => s.label).join(', ')}
      >
        {ticks.map((t) => (
          <g key={t}>
            <line x1={PAD.left} x2={width - PAD.right} y1={yOf(t)} y2={yOf(t)} stroke="var(--border)" />
            <text x={PAD.left - 6} y={yOf(t) + 4} textAnchor="end" fontSize="11" fill="var(--text-tertiary)">
              {Math.round(t)}
            </text>
          </g>
        ))}

        {bands.map((b) => (
          <g key={`${b.label}-${b.start}`} className="chart-marker">
            <rect
              x={b.x1}
              y={PAD.top}
              width={Math.max(1, b.x2 - b.x1)}
              height={plotH}
              fill="var(--text-secondary)"
              opacity="0.1"
            />
            {b.startsInside && (
              <>
                <line
                  x1={b.x1}
                  x2={b.x1}
                  y1={PAD.top}
                  y2={height - PAD.bottom}
                  stroke="var(--text-secondary)"
                  strokeDasharray="3 3"
                />
                <text x={b.x1 + 4} y={PAD.top + 11} fontSize="11" fill="var(--text-secondary)">
                  {b.label}
                </text>
              </>
            )}
          </g>
        ))}

        {isNum(threshold) && threshold <= max && (
          <line
            x1={PAD.left}
            x2={width - PAD.right}
            y1={yOf(threshold)}
            y2={yOf(threshold)}
            stroke="var(--critical)"
            strokeDasharray="4 4"
          />
        )}

        {paths.map((p) => (
          <path
            key={p.key}
            d={p.d}
            fill="none"
            color={p.color}
            stroke={p.color}
            strokeWidth="2"
            strokeLinejoin="round"
          />
        ))}

        {hovered && (
          <line x1={xOf(hover)} x2={xOf(hover)} y1={PAD.top} y2={height - PAD.bottom} stroke="var(--text-tertiary)" />
        )}
      </svg>

      <div className="chart-legend">
        {series.map((s) => (
          <span key={s.key}>
            <i style={{ background: s.color }} />
            {s.label}
            {hovered && (
              <b className="tabular">{isNum(hovered[s.key]) ? `${hovered[s.key].toFixed(1)}${unit}` : 'sem leitura'}</b>
            )}
          </span>
        ))}
        {hovered && <span className="faint">{clockTime(hovered.t)}</span>}
        {isNum(threshold) && !hovered && (
          <span>
            <i style={{ background: 'var(--critical)' }} />
            Limite de alerta {threshold}
            {unit}
          </span>
        )}
      </div>
    </div>
  );
}
