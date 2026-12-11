import { describe, it, expect } from 'vitest';
const { DeviceBatteryMonitor, parseBatteryOutput } = require('../../../src/main/telemetry/device-battery');
const { createFakeExec } = require('../../helpers/fake-exec');

const mouse = (percent) => ({ id: 'BTHLE\\DEV_1', name: 'MX Anywhere 3', kind: 'bluetooth', percent });
const pad = (level) => ({ id: 'xinput-0', name: 'Controle 1', kind: 'xinput', level });

function createMonitor({ alerts = {}, outputs = [] } = {}) {
  const notified = [];
  const settings = { alerts: { enabled: true, batteryPercent: 20, ...alerts } };
  let call = 0;
  const execFileFn = createFakeExec({
    'powershell.exe': () => {
      const next = outputs[Math.min(call++, outputs.length - 1)];
      return next instanceof Error ? { error: next } : { stdout: JSON.stringify(next ?? []) };
    },
  });
  const monitor = new DeviceBatteryMonitor({
    execFileFn,
    platform: 'win32',
    refreshMs: 1000,
    getSettings: () => settings,
    notify: (a) => notified.push(a),
  });
  return { monitor, notified, settings, execFileFn };
}

describe('parseBatteryOutput', () => {
  it('deve ler aparelhos Bluetooth com porcentagem e controles só com nível', () => {
    const devices = parseBatteryOutput(JSON.stringify([mouse(64), pad(1)]));
    expect(devices).toEqual([
      { id: 'BTHLE\\DEV_1', name: 'MX Anywhere 3', kind: 'bluetooth', percent: 64, level: 'medium' },
      { id: 'xinput-0', name: 'Controle 1', kind: 'xinput', percent: null, level: 'low' },
    ]);
  });

  it('deve aceitar um objeto sozinho e descartar entradas malformadas', () => {
    expect(parseBatteryOutput(JSON.stringify(mouse(10)))).toHaveLength(1);
    expect(
      parseBatteryOutput(
        JSON.stringify([
          { ...mouse(150) },
          { ...mouse(null), percent: 'x' },
          { id: '', kind: 'bluetooth', percent: 5 },
          { ...pad(9) },
          { id: 'z', kind: 'usb', percent: 5 },
        ]),
      ),
    ).toEqual([]);
  });

  it('deve devolver lista vazia para saída vazia ou inválida', () => {
    expect(parseBatteryOutput('')).toEqual([]);
    expect(parseBatteryOutput('[]')).toEqual([]);
    expect(parseBatteryOutput('erro do PowerShell')).toEqual([]);
  });
});

describe('DeviceBatteryMonitor', () => {
  it('deve consultar no máximo uma vez por intervalo, sem shell', async () => {
    const { monitor, execFileFn } = createMonitor({ outputs: [[mouse(80)]] });
    await monitor.refresh(10_000);
    monitor.refresh(10_500);
    await monitor.refresh(11_000);

    expect(execFileFn.calls).toHaveLength(2);
    expect(execFileFn.calls[0].args).toContain('-EncodedCommand');
    expect(monitor.devices[0].percent).toBe(80);
  });

  it('não deve consultar fora do Windows', () => {
    const { execFileFn } = createMonitor();
    const monitor = new DeviceBatteryMonitor({ execFileFn, platform: 'linux', getSettings: () => ({}) });
    expect(monitor.refresh()).toBeNull();
    expect(execFileFn.calls).toHaveLength(0);
  });

  it('deve avisar uma vez quando a bateria chega no limite e rearmar 10 pontos acima', () => {
    const { monitor, notified } = createMonitor();
    monitor.update([mouse(40)]);
    monitor.update([mouse(20)]);
    monitor.update([mouse(15)]);
    monitor.update([mouse(25)]); // ainda abaixo de 30: não rearma
    monitor.update([mouse(19)]);
    expect(notified).toHaveLength(1);
    expect(notified[0]).toMatchObject({ sensor: 'battery', name: 'MX Anywhere 3', percent: 20, limit: 20 });

    monitor.update([mouse(30)]);
    monitor.update([mouse(18)]);
    expect(notified).toHaveLength(2);
  });

  it('deve avisar de novo um aparelho que sumiu e voltou ainda baixo', () => {
    const { monitor, notified } = createMonitor();
    monitor.update([mouse(10)]);
    monitor.update([]);
    monitor.update([mouse(10)]);
    expect(notified).toHaveLength(2);
  });

  it('deve usar o nível nos controles de Xbox', () => {
    const { monitor: m, notified } = createMonitor();
    // como no app: a saída do script passa pela conversão antes de chegar ao monitor
    const monitor = { update: (raw) => m.update(parseBatteryOutput(JSON.stringify(raw))) };
    monitor.update([pad(2)]);
    monitor.update([pad(1)]);
    monitor.update([pad(0)]);
    expect(notified.map((a) => a.level)).toEqual(['low']);

    monitor.update([pad(2)]);
    monitor.update([pad(0)]);
    expect(notified.map((a) => a.level)).toEqual(['low', 'empty']);
  });

  it('não deve avisar com os alertas desligados, mas avisar ao religar', () => {
    const { monitor, notified, settings } = createMonitor({ alerts: { enabled: false } });
    monitor.update([mouse(10)]);
    expect(notified).toHaveLength(0);

    settings.alerts.enabled = true;
    monitor.update([mouse(10)]);
    expect(notified).toHaveLength(1);
  });

  it('deve manter a última leitura quando a consulta falha', async () => {
    const { monitor } = createMonitor({ outputs: [[mouse(55)], new Error('timeout')] });
    await monitor.refresh(10_000);
    await monitor.refresh(20_000);
    expect(monitor.devices).toEqual([expect.objectContaining({ percent: 55 })]);
  });
});
