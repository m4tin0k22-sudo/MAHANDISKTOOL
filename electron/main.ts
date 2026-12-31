import { app, BrowserWindow, ipcMain, IpcMainEvent, IpcMainInvokeEvent } from 'electron';
import { execFile } from 'node:child_process';
import { appendFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { Inventory, maskSerial, parseInventory } from '../shared/inventory';

let win: BrowserWindow | null = null;
let pending: Promise<Inventory> | null = null;
const serials = new Map<string, string>();

const root = path.join(__dirname, '..', '..');
const helperPath = () =>
  app.isPackaged
    ? path.join(process.resourcesPath, 'helper', 'MdtHelper.exe')
    : path.join(root, 'native-helper', 'publish', 'MdtHelper.exe');

function log(message: string): void {
  const file = path.join(app.getPath('userData'), 'operations.log');
  appendFile(file, `${new Date().toISOString()} ${message}\n`).catch(console.error);
}

function runInventory(): Promise<Inventory> {
  return new Promise((resolve, reject) => {
    // Fixed executable and fixed argument. Nothing from the renderer reaches the command line.
    execFile(
      helperPath(), ['inventory'],
      { timeout: 30_000, maxBuffer: 4 * 1024 * 1024, windowsHide: true, encoding: 'utf8' },
      (error, stdout, stderr) => {
        if (error) return reject(new Error(stderr.trim() || error.message));
        try { resolve(parseInventory(stdout)); } catch (e) { reject(e); }
      },
    );
  });
}

function assertSender(event: IpcMainInvokeEvent | IpcMainEvent): void {
  if (!win || event.sender !== win.webContents || event.senderFrame !== win.webContents.mainFrame) {
    throw new Error('Rejected IPC sender');
  }
}

ipcMain.handle('disk:inventory', async (event) => {
  assertSender(event);
  pending ??= runInventory().finally(() => { pending = null; });
  try {
    const inventory = await pending;
    serials.clear();
    log(`inventory ok disks=${inventory.disks.length}`);
    return {
      ...inventory,
      disks: inventory.disks.map((d) => {
        if (d.serial) serials.set(d.id, d.serial);
        return { ...d, serial: maskSerial(d.serial) };
      }),
    };
  } catch (e) {
    log(`inventory failed: ${(e as Error).message}`);
    throw e;
  }
});

ipcMain.handle('system:info', (event) => {
  assertSender(event);
  const [major, , build] = os.release().split('.').map(Number);
  return {
    // Windows 11 still reports NT 10.0; the build number tells them apart.
    osName: process.platform !== 'win32' ? os.type() : major === 10 && build >= 22000 ? 'Windows 11' : 'Windows 10',
    arch: os.arch(),
    ramBytes: os.totalmem(),
    uptimeSeconds: os.uptime(),
  };
});

ipcMain.handle('disk:revealSerial', (event, id: unknown) => {
  assertSender(event);
  return typeof id === 'string' ? serials.get(id) ?? null : null;
});

ipcMain.on('window:minimize', (e) => { assertSender(e); win?.minimize(); });
ipcMain.on('window:maximize', (e) => {
  assertSender(e);
  if (win?.isMaximized()) win.unmaximize(); else win?.maximize();
});
ipcMain.on('window:close', (e) => { assertSender(e); win?.close(); });

function createWindow(): void {
  win = new BrowserWindow({
    width: 1440, height: 860, minWidth: 1180, minHeight: 700,
    frame: false, backgroundColor: '#070908',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true, nodeIntegration: false, sandbox: true,
    },
  });
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  win.on('closed', () => { win = null; });
  void win.loadFile(path.join(root, 'dist', 'ui', 'index.html'));
}

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => { win?.restore(); win?.focus(); });
  void app.whenReady().then(createWindow);
  app.on('window-all-closed', () => app.quit());
}
