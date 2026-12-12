import { describe, it, expect } from 'vitest';
const { EventEmitter } = require('events');
const { DiskHealthReader, parseDiskHealthOutput } = require('../../src/main/disk-health');
const { MemoryTester, runMemoryTest, testSizeMb, PATTERNS } = require('../../src/main/memory-test');
const { createFakeExec } = require('../helpers/fake-exec');

const disk = (extra) => ({
  id: '1',
  name: 'KINGSTON SNV3S500G ',
  media: 'SSD',
  bus: 'NVMe',
  sizeBytes: 500107862016,
  health: 'Healthy',
  operational: 'OK',
  counters: true,
  temperature: 41,
  temperatureMax: 70,
  wear: 3,
  powerOnHours: 5120,
  readErrors: 0,
  writeErrors: 0,
  ...extra,
});

describe('saúde dos discos', () => {
  it('disco saudável, com os contadores lidos como administrador', () => {
    const [d] = parseDiskHealthOutput(JSON.stringify(disk()));
    expect(d).toMatchObject({
      name: 'KINGSTON SNV3S500G',
      media: 'SSD',
      healthLabel: 'Saudável',
      level: 'ok',
      wear: 3,
      temperature: 41,
      powerOnHours: 5120,
      issues: [],
    });
  });

  it('sem administrador mostra só o estado geral', () => {
    const [d] = parseDiskHealthOutput(
      JSON.stringify([disk({ counters: false, temperature: null, wear: null, powerOnHours: null })]),
    );
    expect(d.countersAvailable).toBe(false);
    expect(d.wear).toBeNull();
    expect(d.level).toBe('ok');
  });

  it('avisa desgaste, erros, calor e o estado marcado pelo Windows', () => {
    const [worn, errors, hot, failing] = parseDiskHealthOutput(
      JSON.stringify([
        disk({ id: '0', wear: 93 }),
        disk({ id: '1', readErrors: 2, writeErrors: 1 }),
        disk({ id: '2', media: 'HDD', temperature: 58, wear: 40 }),
        disk({ id: '3', health: 'Unhealthy' }),
      ]),
    );
    expect(worn.level).toBe('critical');
    expect(worn.issues[0]).toContain('93% da vida útil');
    expect(errors.level).toBe('caution');
    expect(errors.issues[0]).toContain('3 erro(s)');
    expect(hot.level).toBe('caution');
    expect(hot.media).toBe('HD');
    expect(hot.wear).toBeNull(); // desgaste só vale para SSD
    expect(failing.level).toBe('critical');
    expect(failing.healthLabel).toBe('Com defeito');
  });

  it('temperatura 0 é "não informada"', () => {
    expect(parseDiskHealthOutput(JSON.stringify(disk({ temperature: 0 })))[0].temperature).toBeNull();
  });

  it('roda o PowerShell sem shell e só no Windows', async () => {
    const exec = createFakeExec({ 'powershell.exe': () => ({ stdout: JSON.stringify([disk()]) }) });
    const result = await new DiskHealthReader({ execFileFn: exec, platform: 'win32' }).read();
    expect(result.countersAvailable).toBe(true);
    expect(exec.calls[0].args).toContain('-EncodedCommand');

    expect(await new DiskHealthReader({ execFileFn: exec, platform: 'linux' }).read()).toEqual({
      disks: [],
      countersAvailable: false,
    });
  });

  it('erro do PowerShell vira mensagem em português', async () => {
    const exec = createFakeExec({ 'powershell.exe': () => ({ error: new Error('x') }) });
    await expect(new DiskHealthReader({ execFileFn: exec, platform: 'win32' }).read()).rejects.toThrow(
      'Não foi possível ler a saúde dos discos.',
    );
  });
});

describe('teste de memória', () => {
  it('testa um quarto da memória livre, entre 256 MB e 4 GB, em fatias de 64 MB', () => {
    const GB = 1024 ** 3;
    expect(testSizeMb(0.5 * GB)).toBe(256);
    expect(testSizeMb(2 * GB)).toBe(512);
    expect(testSizeMb(3.1 * GB)).toBe(768);
    expect(testSizeMb(64 * GB)).toBe(4096);
  });

  it('grava e confere todos os padrões', () => {
    const progress = [];
    const result = runMemoryTest({ sizeMb: 2, chunkMb: 1, patterns: PATTERNS, passes: 2 }, (m) => progress.push(m));
    expect(result).toMatchObject({ sizeMb: 2, passes: 2, errors: 0, samples: [] });
    expect(progress).toHaveLength(2 * PATTERNS.length * 2);
    expect(progress.at(-1).progress).toBe(1);
  });

  it('conta os valores diferentes do gravado', () => {
    // Simula um bit preso na segunda fatia, no padrão "uns"
    const corrupt = (chunk, c, pattern) => {
      if (c === 1 && pattern.name === 'uns') chunk[10] = 0xfffffffe;
    };
    const result = runMemoryTest({ sizeMb: 2, chunkMb: 1, patterns: PATTERNS }, () => {}, corrupt);
    expect(result.errors).toBe(1);
    expect(result.samples).toEqual([{ pattern: 'uns', offsetMb: 1 }]);
  });

  it('um teste por vez, com progresso, resultado e cancelamento', async () => {
    const workers = [];
    const createWorker = (source, options) => {
      const worker = Object.assign(new EventEmitter(), { options, terminate: () => worker.emit('exit', 1) });
      workers.push(worker);
      return worker;
    };
    const tester = new MemoryTester({ createWorker, freemem: () => 2 * 1024 ** 3 });
    const progress = [];
    const done = tester.start((p) => progress.push(p));
    await expect(tester.start()).rejects.toThrow('já está em andamento');

    expect(workers[0].options.workerData.sizeMb).toBe(512);
    workers[0].emit('message', { type: 'progress', progress: 0.5, pattern: 'zeros', pass: 1 });
    workers[0].emit('message', { type: 'done', result: { sizeMb: 512, errors: 0 } });
    expect(await done).toMatchObject({ sizeMb: 512, errors: 0 });
    expect(progress).toEqual([{ progress: 0.5, pattern: 'zeros', pass: 1, sizeMb: 512 }]);
    expect(tester.running).toBe(false);

    const cancelled = tester.start();
    expect(tester.cancel()).toBe(true);
    await expect(cancelled).rejects.toThrow('Teste cancelado.');
    expect(tester.cancel()).toBe(false);
  });

  it('falta de memória vira mensagem clara', async () => {
    const createWorker = () => {
      const worker = new EventEmitter();
      setImmediate(() => worker.emit('message', { type: 'error', error: 'Array buffer allocation failed' }));
      return worker;
    };
    await expect(new MemoryTester({ createWorker, freemem: () => 0 }).start()).rejects.toThrow(
      'Não havia memória livre suficiente',
    );
  });

  it('roda numa thread de verdade', async () => {
    const result = await new MemoryTester({ freemem: () => 0 }).start();
    expect(result).toMatchObject({ sizeMb: 256, passes: 3, errors: 0 });
  }, 60_000);
});
