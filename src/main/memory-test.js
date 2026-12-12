const os = require('os');
const { Worker } = require('worker_threads');

const MB = 1024 * 1024;
/** Fatias de 64 MB: um bloco gigante único falharia em PCs com a memória fragmentada. */
const CHUNK_MB = 64;
const MIN_MB = 256;
const MAX_MB = 4096;
/** Passadas de todos os padrões: erro de memória costuma ser intermitente. */
const PASSES = 3;

/** Padrões gravados e conferidos em cada fatia (o último depende da posição, para pegar endereços trocados). */
const PATTERNS = [
  { name: 'zeros', value: 0x00000000 },
  { name: 'uns', value: 0xffffffff },
  { name: 'alternado 01', value: 0x55555555 },
  { name: 'alternado 10', value: 0xaaaaaaaa },
  { name: 'endereço', value: null },
];

/** Quanto testar: um quarto da memória livre, entre 256 MB e 4 GB, em fatias inteiras. */
function testSizeMb(freeBytes = os.freemem()) {
  const quarter = Math.floor(freeBytes / MB / 4);
  const size = Math.max(MIN_MB, Math.min(MAX_MB, quarter));
  return Math.floor(size / CHUNK_MB) * CHUNK_MB;
}

/**
 * Corpo da thread: aloca as fatias, grava e confere cada padrão e mede a velocidade de escrita.
 * Exportado como função para os testes rodarem sem thread; na thread vai como texto (eval), sem arquivo extra
 * para empacotar no asar.
 */
function runMemoryTest({ sizeMb, chunkMb, patterns, passes = 1 }, post, corrupt) {
  const words = (chunkMb * MB) / 4;
  const chunks = [];
  for (let i = 0; i < sizeMb / chunkMb; i++) chunks.push(new Uint32Array(words));

  let errors = 0;
  const samples = [];
  let writeBytes = 0;
  let writeMs = 0;
  const steps = passes * patterns.length * chunks.length;
  let step = 0;

  for (let pass = 0; pass < passes; pass++) {
    for (const pattern of patterns) {
      for (let c = 0; c < chunks.length; c++) {
        const chunk = chunks[c];
        const started = performance.now();
        if (pattern.value === null) {
          const seed = (c * words) >>> 0;
          for (let i = 0; i < words; i++) chunk[i] = ((seed + i) ^ 0xa5a5a5a5) >>> 0;
        } else {
          chunk.fill(pattern.value);
          writeBytes += chunk.byteLength;
          writeMs += performance.now() - started;
        }
        if (corrupt) corrupt(chunk, c, pattern);

        const seed = (c * words) >>> 0;
        for (let i = 0; i < words; i++) {
          const expected = pattern.value === null ? ((seed + i) ^ 0xa5a5a5a5) >>> 0 : pattern.value >>> 0;
          if (chunk[i] !== expected) {
            errors++;
            if (samples.length < 5) {
              samples.push({ pattern: pattern.name, offsetMb: c * chunkMb + Math.floor((i * 4) / MB) });
            }
          }
        }
        step++;
        post({ type: 'progress', progress: step / steps, pattern: pattern.name, pass: pass + 1 });
      }
    }
  }
  const writeGBps = writeMs > 0 ? writeBytes / (1024 * MB) / (writeMs / 1000) : null;
  return { sizeMb, passes, errors, samples, writeGBps };
}

const WORKER_SOURCE = `
const { parentPort, workerData } = require('worker_threads');
const runMemoryTest = ${runMemoryTest.toString()};
const MB = ${MB};
try {
  const result = runMemoryTest(workerData, (msg) => parentPort.postMessage(msg));
  parentPort.postMessage({ type: 'done', result });
} catch (err) {
  parentPort.postMessage({ type: 'error', error: String(err && err.message || err) });
}
`;

/** Um teste por vez; `start` resolve com o resultado e avisa o progresso por `onProgress`. */
class MemoryTester {
  constructor({ createWorker = (source, options) => new Worker(source, options), freemem = os.freemem } = {}) {
    this.createWorker = createWorker;
    this.freemem = freemem;
    this.worker = null;
  }

  get running() {
    return this.worker !== null;
  }

  start(onProgress = () => {}) {
    if (this.worker) return Promise.reject(new Error('O teste de memória já está em andamento.'));
    const sizeMb = testSizeMb(this.freemem());
    const started = Date.now();

    return new Promise((resolve, reject) => {
      const worker = this.createWorker(WORKER_SOURCE, {
        eval: true,
        workerData: { sizeMb, chunkMb: CHUNK_MB, patterns: PATTERNS, passes: PASSES },
        // Folga acima do bloco testado: os Uint32Array ficam fora do heap, mas o limite vale para o total
        resourceLimits: { maxOldGenerationSizeMb: 256 },
      });
      this.worker = worker;
      let settled = false;
      const finish = (fn, value) => {
        if (settled) return;
        settled = true;
        this.worker = null;
        fn(value);
      };

      worker.on('message', (msg) => {
        if (msg.type === 'progress')
          onProgress({ progress: msg.progress, pattern: msg.pattern, pass: msg.pass, sizeMb });
        else if (msg.type === 'done') finish(resolve, { ...msg.result, durationS: (Date.now() - started) / 1000 });
        else if (msg.type === 'error') finish(reject, new Error(memoryError(msg.error)));
      });
      worker.on('error', (err) => finish(reject, new Error(memoryError(err?.message))));
      worker.on('exit', (code) => {
        if (code !== 0) finish(reject, new Error(this.cancelled ? 'Teste cancelado.' : 'O teste de memória parou.'));
        this.cancelled = false;
      });
    });
  }

  cancel() {
    if (!this.worker) return false;
    this.cancelled = true;
    this.worker.terminate();
    return true;
  }
}

function memoryError(message) {
  return /alloc|memory|heap/i.test(String(message))
    ? 'Não havia memória livre suficiente para o teste. Feche alguns programas e tente de novo.'
    : 'O teste de memória falhou.';
}

module.exports = { MemoryTester, runMemoryTest, testSizeMb, PATTERNS, CHUNK_MB, PASSES };
