const { app, ipcMain, shell } = require('electron');
const { releaseNotesUrl } = require('./updater');
const { ProcessIconCache } = require('./process-icons');
const path = require('path');
const { StartupAppsManager } = require('./startup-apps');
const { DiskHealthReader } = require('./disk-health');
const { MemoryTester } = require('./memory-test');

const SENSOR_DRIVER_URL = 'https://pawnio.eu';

/**
 * Canais IPC expostos ao renderer pelo preload (src/preload/index.js).
 * Cada handler só delega para os serviços do contexto; a regra de negócio fica neles.
 */
function registerIpcHandlers(ctx, actions) {
  const { collector, mobileServer, settingsStore, windows, autoLaunch } = ctx;

  const settingsWithAutoLaunch = (settings) => ({ ...settings, autoLaunch: autoLaunch.getState() });

  ipcMain.handle('metrics:snapshot', () => collector.getMetricsSnapshot());
  ipcMain.handle('hardware:info', (_event, forceRefresh) => collector.getHardwareInfo(forceRefresh));

  ipcMain.handle('mobile-server:get-info', () => mobileServer.getServerInfo());
  ipcMain.handle('mobile-server:toggle', async (_event, shouldStart) => {
    if (shouldStart) return mobileServer.start();
    await mobileServer.stop();
    return mobileServer.getServerInfo();
  });
  // Revoga o pareamento: novo token persistido e todos os celulares desconectados
  ipcMain.handle('mobile-server:revoke-token', () => mobileServer.rotateToken(settingsStore.rotateToken()));

  ipcMain.handle('window:toggle-mini-widget', (_event, toMini) => windows.toggleMiniWidget(toMini));

  ipcMain.handle('settings:get', () => settingsWithAutoLaunch(settingsStore.get()));
  ipcMain.handle('settings:update', async (_event, partial = {}) => {
    const previousPort = settingsStore.get().mobilePort;
    const next = settingsStore.update(partial);
    mobileServer.actionRouter.setBoostTargets(next.boostTargets);

    if (typeof partial.autoLaunch === 'boolean') await actions.setAutoLaunch(partial.autoLaunch);
    if (next.mobilePort !== previousPort) {
      await mobileServer.changePort(next.mobilePort);
      actions.refreshTray();
    }
    return { ...settingsWithAutoLaunch(next), serverInfo: await mobileServer.getServerInfo() };
  });

  ipcMain.handle('app:info', () => ({
    version: app.getVersion(),
    isPackaged: app.isPackaged,
    isElevated: ctx.isElevated,
    // Em `npm run dev` o reinício mataria o Vite (concurrently -k); lá o terminal é que deve ser elevado
    canRelaunchElevated: !ctx.isElevated && !windows.loadedFromViteDev && process.platform === 'win32',
  }));
  ipcMain.handle('app:relaunch-as-admin', () => actions.relaunchAsAdmin());
  // Página oficial do driver PawnIO (endereço fixo aqui; a tela só pede para abrir)
  ipcMain.handle('app:open-sensor-driver-page', () => shell.openExternal(SENSOR_DRIVER_URL));

  // Endereço do serviço nativo para a camada de tempo real (src/renderer/realtime)
  ipcMain.handle('service:endpoint', () =>
    ctx.service?.available ? { url: `ws://127.0.0.1:${ctx.service.port}/ws`, token: settingsStore.sessionToken } : null,
  );

  ipcMain.handle('updates:get-state', () => ctx.updates.getState());
  ipcMain.handle('updates:check', () => ctx.updates.check());
  ipcMain.handle('updates:install', () => actions.installUpdate());
  // Novidades da versão no GitHub (o endereço é montado aqui; da tela só vem o número da versão)
  ipcMain.handle('updates:open-notes', (_event, version) => shell.openExternal(releaseNotesUrl(version)));

  ipcMain.handle('action:execute', (_event, payload) => mobileServer.actionRouter.handleAction(payload));

  // Ícone do programa na tela de Processos (pelo PID; o caminho do .exe fica no processo principal)
  const processIcons = new ProcessIconCache({
    getExecutablePath: (pid) => ctx.collector?.processMonitor?.getExecutablePath(pid) ?? null,
    getFileIcon: (exePath) => app.getFileIcon(exePath, { size: 'normal' }),
  });
  ipcMain.handle('process:icon', (_event, pid) => processIcons.get(pid));

  // Programas da inicialização: só pelo app do PC (não passa pelo servidor do celular). Erros voltam como
  // { ok: false, error } para a tela mostrar a mensagem em português, sem o prefixo do Electron.
  const startupApps = new StartupAppsManager();
  const startupResult = async (work) => {
    try {
      return { ok: true, ...(await work()) };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  };
  ipcMain.handle('startup:list', () => startupResult(async () => ({ apps: await startupApps.list() })));
  ipcMain.handle('startup:set-enabled', (_event, id, enabled) =>
    startupResult(async () => ({ apps: await startupApps.setEnabled(id, enabled) })),
  );
  ipcMain.handle('startup:disable-recommended', () => startupResult(() => startupApps.disableRecommended()));

  // Diagnóstico (Hardware): saúde dos discos e teste de memória, só no app do PC
  const diskHealth = new DiskHealthReader();
  const memoryTester = new MemoryTester();
  ipcMain.handle('diagnostics:disk-health', () => startupResult(() => diskHealth.read()));
  ipcMain.handle('diagnostics:memory-test', (event) =>
    startupResult(async () => ({
      result: await memoryTester.start((progress) => {
        if (!event.sender.isDestroyed()) event.sender.send('diagnostics:memory-progress', progress);
      }),
    })),
  );
  ipcMain.handle('diagnostics:memory-test-cancel', () => ({ ok: memoryTester.cancel() }));
  // Diagnóstico de Memória do Windows: o próprio Windows pede administrador e oferece reiniciar agora ou depois
  ipcMain.handle('diagnostics:windows-memory-diagnostic', async () => {
    const error = await shell.openPath(path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'mdsched.exe'));
    return error ? { ok: false, error: 'Não foi possível abrir o Diagnóstico de Memória do Windows.' } : { ok: true };
  });
}

module.exports = { registerIpcHandlers };
