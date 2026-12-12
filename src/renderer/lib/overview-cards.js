/** Cards da Visão geral, na ordem da tela, com a página que cada um abre. */
export const OVERVIEW_CARDS = [
  { id: 'cpu', label: 'Processador', target: 'history' },
  { id: 'gpu', label: 'Placa de vídeo', target: 'history' },
  { id: 'memory', label: 'Memória', target: 'processes' },
  { id: 'network', label: 'Rede', target: 'hardware' },
  { id: 'cores', label: 'Núcleos', target: 'processes' },
  { id: 'storage', label: 'Armazenamento', target: 'hardware' },
  { id: 'bottleneck', label: 'Diagnóstico', target: 'processes' },
  { id: 'sensors', label: 'Outros sensores', target: 'hardware' },
  { id: 'processes', label: 'Processos que mais consomem', target: 'processes' },
];

export const PAGE_NAMES = { history: 'Histórico', processes: 'Processos', hardware: 'Hardware' };

const STORAGE_KEY = 'pc-sentinel-overview-hidden';
const KNOWN = new Set(OVERVIEW_CARDS.map((c) => c.id));

/**
 * Cards escondidos neste aparelho (PC e celular escolhem separado). Guarda os escondidos, não os visíveis: um card
 * novo numa versão futura aparece sozinho.
 */
export function readHiddenCards(storage = globalThis.localStorage) {
  try {
    const list = JSON.parse(storage?.getItem(STORAGE_KEY) || '[]');
    return Array.isArray(list) ? list.filter((id) => KNOWN.has(id)) : [];
  } catch {
    return [];
  }
}

export function saveHiddenCards(hidden, storage = globalThis.localStorage) {
  try {
    storage?.setItem(STORAGE_KEY, JSON.stringify(hidden));
  } catch {
    // sem armazenamento: vale só até fechar o app
  }
}
