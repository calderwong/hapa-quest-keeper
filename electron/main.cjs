const { app, BrowserWindow, shell } = require('electron');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

let apiApp = null;
let closing = false;

async function loadApiModule() {
  const modulePath = path.join(__dirname, '..', 'src', 'server.mjs');
  return import(pathToFileURL(modulePath).href);
}

async function startApi() {
  const { createQuestServer } = await loadApiModule();
  apiApp = createQuestServer();
  try {
    await apiApp.listen();
    return {
      baseUrl: `http://${apiApp.config.host}:${apiApp.config.port}`,
      ownsServer: true
    };
  } catch (error) {
    if (error && error.code === 'EADDRINUSE') {
      const { host, port } = apiApp.config;
      apiApp = null;
      return {
        baseUrl: `http://${host}:${port}`,
        ownsServer: false
      };
    }
    throw error;
  }
}

async function createWindow(baseUrl) {
  const win = new BrowserWindow({
    width: 1440,
    height: 940,
    minWidth: 1024,
    minHeight: 720,
    title: 'Hapa Quest Keeper',
    backgroundColor: '#0d1015',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false
    }
  });

  win.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: 'deny' };
  });

  await win.loadURL(baseUrl);
}

app.whenReady().then(async () => {
  const { baseUrl, ownsServer } = await startApi();

  if (process.env.HAPA_QUEST_KEEPER_DESKTOP_SMOKE === '1') {
    const response = await fetch(`${baseUrl}/health`);
    if (!response.ok) throw new Error(`Desktop smoke health failed: ${response.status}`);
    if (ownsServer) await shutdownApi();
    app.exit(0);
    return;
  }

  await createWindow(baseUrl);

  app.on('activate', async () => {
    if (BrowserWindow.getAllWindows().length === 0) await createWindow(baseUrl);
  });
});

app.on('window-all-closed', async () => {
  if (process.platform !== 'darwin') app.quit();
});

app.on('before-quit', async (event) => {
  if (!apiApp || closing) return;
  event.preventDefault();
  closing = true;
  await shutdownApi();
  app.exit(0);
});

async function shutdownApi() {
  if (!apiApp) return;
  const appToClose = apiApp;
  apiApp = null;
  try {
    await appToClose.close();
  } catch (error) {
    if (!String(error?.code || error?.message || '').includes('ERR_SERVER_NOT_RUNNING')) throw error;
  }
}
