import { readFile } from 'node:fs/promises';
import { extname, join, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { app, BrowserWindow, ipcMain, Menu, protocol, shell } from 'electron';

/** Where the online parties and the accounts are. Another address can be given for tests. */
const ONLINE_SERVER = process.env.CRAZY_STRIKERZ_SERVER ?? 'https://epistrikers.onrender.com';
const GAME_DIR = fileURLToPath(new URL('./game', import.meta.url));
/** The game has a fixed address of its own, so its settings and the session are kept from one launch to the next. */
const GAME_URL = 'crazy-strikerz://game/';

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.json': 'application/json',
  '.glb': 'model/gltf-binary',
  '.wav': 'audio/wav',
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
  '.woff2': 'font/woff2',
};

// Laptops have two graphics chips: the game takes the strong one.
app.commandLine.appendSwitch('force_high_performance_gpu');

protocol.registerSchemesAsPrivileged([
  {
    scheme: 'crazy-strikerz',
    privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true },
  },
]);

/** The files of the game, read from the application. */
const serveGame = (): void => {
  protocol.handle('crazy-strikerz', async (request) => {
    const { pathname } = new URL(request.url);
    const file = join(GAME_DIR, pathname === '/' ? 'index.html' : decodeURIComponent(pathname));
    if (!file.startsWith(GAME_DIR + sep)) return new Response(null, { status: 403 });
    try {
      const type = MIME[extname(file)] ?? 'application/octet-stream';
      return new Response(new Uint8Array(await readFile(file)), { headers: { 'Content-Type': type } });
    } catch {
      return new Response(null, { status: 404 });
    }
  });
};

/** The LAN server, started the first time the player hosts. It lives as long as the application. */
let lan: Promise<number> | null = null;

const hostLan = async (): Promise<string> => {
  lan ??= (async () => {
    process.env.TELEMETRY_FILE ??= join(app.getPath('userData'), 'ultis.jsonl');
    const { startLan } = await import('./lan-server.ts');
    return startLan(GAME_DIR);
  })();
  try {
    return `http://localhost:${await lan}`;
  } catch (error) {
    lan = null;
    throw error;
  }
};

const openWindow = (): void => {
  const window = new BrowserWindow({
    width: 1280,
    height: 720,
    minWidth: 960,
    minHeight: 540,
    show: false,
    backgroundColor: '#0a7dff',
    title: 'Crazy Strikerz',
    webPreferences: {
      preload: fileURLToPath(new URL('./preload.cjs', import.meta.url)),
      additionalArguments: [`--online-server=${ONLINE_SERVER}`],
      // A LAN party is on a plain http address: the friend's computer has no certificate.
      allowRunningInsecureContent: true,
      // An online match goes on when the window is behind another one.
      backgroundThrottling: false,
    },
  });
  window.once('ready-to-show', () => {
    window.maximize();
    window.show();
  });
  window.webContents.on('before-input-event', (event, input) => {
    if (input.type !== 'keyDown' || input.key !== 'F11') return;
    window.setFullScreen(!window.isFullScreen());
    event.preventDefault();
  });
  // The window only ever shows the game; a web link opens in the browser.
  window.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://')) void shell.openExternal(url);
    return { action: 'deny' };
  });
  window.webContents.on('will-navigate', (event, url) => {
    if (!url.startsWith(GAME_URL)) event.preventDefault();
  });
  void window.loadURL(GAME_URL);
};

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => {
    const [window] = BrowserWindow.getAllWindows();
    if (window?.isMinimized()) window.restore();
    window?.focus();
  });
  app.on('window-all-closed', () => app.quit());
  // macOS needs a menu for copy, paste and quit. Elsewhere it would only take room (and steal shortcuts).
  Menu.setApplicationMenu(
    process.platform === 'darwin'
      ? Menu.buildFromTemplate([{ role: 'appMenu' }, { role: 'editMenu' }, { role: 'windowMenu' }])
      : null,
  );
  void app.whenReady().then(() => {
    serveGame();
    ipcMain.handle('host-lan', hostLan);
    openWindow();
  });
}
