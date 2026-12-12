import { describe, it, expect } from 'vitest';
const {
  StartupAppsManager,
  parseStartupOutput,
  executableName,
  LOCATIONS,
  APPROVED_VALUE,
} = require('../../src/main/startup-apps');
const { createFakeExec } = require('../helpers/fake-exec');

const ENTRIES = [
  {
    location: 'HKCU_RUN',
    name: 'Lunar Client',
    command: '"C:\\Users\\a\\AppData\\Local\\Programs\\Lunar Client\\Lunar Client.exe" --hidden',
    enabled: true,
  },
  {
    location: 'HKCU_RUN',
    name: 'Steam',
    command: '"C:\\Program Files (x86)\\Steam\\steam.exe" -silent',
    enabled: false,
  },
  {
    location: 'HKLM_RUN',
    name: 'SecurityHealth',
    command: 'C:\\WINDOWS\\system32\\SecurityHealthSystray.exe',
    enabled: true,
  },
  {
    location: 'HKLM_RUN',
    name: 'Riot Vanguard',
    command: '"C:\\Program Files\\Riot Vanguard\\vgtray.exe"',
    enabled: true,
  },
  {
    location: 'HKLM_RUN32',
    name: 'Discord',
    command: 'C:\\ProgramData\\SquirrelMachineInstalls\\Discord.exe --checkInstall',
    enabled: true,
  },
];

function createManager({ entries = ENTRIES, regFails = () => false } = {}) {
  let current = entries.map((e) => ({ ...e }));
  const execFileFn = createFakeExec({
    'powershell.exe': () => ({ stdout: JSON.stringify(current) }),
    reg: (args) => {
      const [, key, , name, , , , value] = args;
      if (regFails(key, name)) return { error: new Error('falhou'), stderr: 'ERRO: Acesso negado.' };
      const location = Object.keys(LOCATIONS).find((l) => LOCATIONS[l] === key);
      current = current.map((e) =>
        e.location === location && e.name === name ? { ...e, enabled: value === APPROVED_VALUE.enabled } : e,
      );
      return {};
    },
  });
  return { manager: new StartupAppsManager({ execFileFn, platform: 'win32' }), execFileFn };
}

const regCalls = (execFileFn) => execFileFn.calls.filter((c) => c.cmd === 'reg');

describe('executableName', () => {
  it('deve achar o executável em caminhos com e sem aspas, com espaços', () => {
    expect(executableName('"C:\\Program Files (x86)\\Steam\\steam.exe" -silent')).toBe('steam.exe');
    expect(executableName('C:\\Program Files\\Docker\\Docker\\Docker Desktop.exe')).toBe('docker desktop.exe');
    expect(executableName('C:\\WINDOWS\\system32\\SecurityHealthSystray.exe')).toBe('securityhealthsystray.exe');
  });

  it('deve olhar o programa iniciado pelo Update.exe do Squirrel', () => {
    expect(executableName('C:\\Users\\a\\AppData\\Local\\Discord\\Update.exe --processStart Discord.exe')).toBe(
      'discord.exe',
    );
  });
});

describe('parseStartupOutput', () => {
  it('deve marcar só apps pesados conhecidos e ativados como recomendados, nunca os essenciais', () => {
    const apps = parseStartupOutput(JSON.stringify(ENTRIES));
    const byName = Object.fromEntries(apps.map((a) => [a.name, a]));

    expect(byName['Lunar Client']).toMatchObject({ impact: 'high', enabled: true, recommended: true });
    expect(byName.Discord).toMatchObject({ impact: 'high', recommended: true, id: 'HKLM_RUN32:Discord' });
    expect(byName.Steam).toMatchObject({ impact: 'high', enabled: false, recommended: false });
    expect(byName.SecurityHealth).toMatchObject({ impact: null, recommended: false });
    expect(byName['Riot Vanguard']).toMatchObject({ impact: null, recommended: false });
  });

  it('deve listar recomendados, depois ativos e por fim desativados', () => {
    const names = parseStartupOutput(JSON.stringify(ENTRIES)).map((a) => a.name);
    expect(names).toEqual(['Discord', 'Lunar Client', 'Riot Vanguard', 'SecurityHealth', 'Steam']);
  });

  it('deve descartar locais desconhecidos e saídas inválidas', () => {
    expect(parseStartupOutput(JSON.stringify([{ location: 'HKCU_EVIL', name: 'x', command: 'x.exe' }]))).toEqual([]);
    expect(parseStartupOutput(JSON.stringify([{ location: 'HKCU_RUN', name: '', command: 'x.exe' }]))).toEqual([]);
    expect(parseStartupOutput('não é json')).toEqual([]);
    expect(parseStartupOutput('')).toEqual([]);
  });

  it('deve tirar o .lnk do nome dos atalhos da pasta Inicializar', () => {
    const [app] = parseStartupOutput(
      JSON.stringify([{ location: 'USER_FOLDER', name: 'Meu App.lnk', command: '"C:\\a\\app.exe"', enabled: true }]),
    );
    expect(app).toMatchObject({ name: 'Meu App', entryName: 'Meu App.lnk', id: 'USER_FOLDER:Meu App.lnk' });
  });
});

describe('StartupAppsManager', () => {
  it('deve desativar gravando em StartupApproved, como o Gerenciador de Tarefas, sem shell', async () => {
    const { manager, execFileFn } = createManager();
    const apps = await manager.setEnabled('HKCU_RUN:Lunar Client', false);

    expect(regCalls(execFileFn)).toHaveLength(1);
    expect(regCalls(execFileFn)[0].args).toEqual([
      'add',
      'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\StartupApproved\\Run',
      '/v',
      'Lunar Client',
      '/t',
      'REG_BINARY',
      '/d',
      '030000000000000000000000',
      '/f',
      '/reg:64',
    ]);
    expect(apps.find((a) => a.name === 'Lunar Client')).toMatchObject({ enabled: false, recommended: false });
  });

  it('deve reativar com o valor de ativado', async () => {
    const { manager, execFileFn } = createManager();
    await manager.setEnabled('HKCU_RUN:Steam', true);
    expect(regCalls(execFileFn)[0].args).toContain(APPROVED_VALUE.enabled);
  });

  it('não deve gravar nada para um id que não está na lista nem para pedidos inválidos', async () => {
    const { manager, execFileFn } = createManager();
    await expect(manager.setEnabled('HKCU_RUN:Inventado', false)).rejects.toThrow(/não está mais/);
    await expect(manager.setEnabled('HKCU_RUN:Steam', 'sim')).rejects.toThrow(/inválido/);
    expect(regCalls(execFileFn)).toHaveLength(0);
  });

  it('não deve gravar quando o item já está no estado pedido', async () => {
    const { manager, execFileFn } = createManager();
    await manager.setEnabled('HKCU_RUN:Steam', false);
    expect(regCalls(execFileFn)).toHaveLength(0);
  });

  it('deve explicar que itens de todos os usuários pedem administrador', async () => {
    const { manager } = createManager({ regFails: (key) => key.startsWith('HKLM') });
    await expect(manager.setEnabled('HKLM_RUN32:Discord', false)).rejects.toThrow(/administrador/);
  });

  it('deve desativar os recomendados e seguir quando um deles falha', async () => {
    const { manager, execFileFn } = createManager({ regFails: (key) => key.startsWith('HKLM') });
    const result = await manager.disableRecommended();

    expect(regCalls(execFileFn)).toHaveLength(2);
    expect(result.disabled).toEqual(['Lunar Client']);
    expect(result.failed).toEqual([{ name: 'Discord', error: expect.stringMatching(/administrador/) }]);
    expect(result.apps.filter((a) => a.recommended).map((a) => a.name)).toEqual(['Discord']);
  });

  it('não deve fazer nada fora do Windows', async () => {
    const execFileFn = createFakeExec();
    const manager = new StartupAppsManager({ execFileFn, platform: 'linux' });
    expect(await manager.list()).toEqual([]);
    expect(execFileFn.calls).toHaveLength(0);
  });
});
