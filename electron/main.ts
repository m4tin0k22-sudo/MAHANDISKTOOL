import { app, BrowserWindow, dialog, ipcMain, IpcMainEvent, IpcMainInvokeEvent } from 'electron';
import { appendFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { Disk, Inventory, maskSerial, parseInventory } from '../shared/inventory';
import type { Command } from '../shared/api';
import { isDestructive, validate } from '../shared/validate';
import { Job, root, start } from './helper';
import { exportReport } from './report';
import * as store from './store';

let win: BrowserWindow | null = null;
let pending: Promise<Inventory> | null = null;
/** Only one disk operation at a time. */
let active: { command: Command; job: Job } | null = null;
let reserved = false;
const disks = new Map<string, Disk>();
const LONG: Command[] = ['scan', 'bench', 'writebench', 'check', 'format', 'convert', 'createPartition', 'deletePartition'];

function log(message: string): void {
  const file = path.join(app.getPath('userData'), 'operations.log');
  appendFile(file, `${new Date().toISOString()} ${message}\n`).catch(console.error);
}

function assertSender(event: IpcMainInvokeEvent | IpcMainEvent): void {
  if (!win || event.sender !== win.webContents || event.senderFrame !== win.webContents.mainFrame) throw new Error('Rejected IPC sender');
}

function handle(channel: string, fn: (...args: unknown[]) => unknown): void {
  ipcMain.handle(channel, (event, ...args) => { assertSender(event); return fn(...args); });
}

const masked = (d: Disk): Disk => ({ ...d, serial: maskSerial(d.serial) });

handle('disk:inventory', async () => {
  pending ??= start('inventory', {}, undefined, 60_000).done
    .then((data) => parseInventory(JSON.stringify(data)))
    .finally(() => { pending = null; });
  const inventory = await pending;
  disks.clear();
  inventory.disks.forEach((d) => disks.set(d.id, d));
  log(`inventory ok disks=${inventory.disks.length}`);
  return { ...inventory, disks: inventory.disks.map(masked) };
});

handle('disk:revealSerial', (id) => (typeof id === 'string' ? disks.get(id)?.serial ?? null : null));

handle('system:info', () => {
  const [major, , build] = os.release().split('.').map(Number);
  return {
    osName: process.platform !== 'win32' ? os.type() : major === 10 && build >= 22000 ? 'Windows 11' : 'Windows 10',
    arch: os.arch(), ramBytes: os.totalmem(), uptimeSeconds: os.uptime(),
  };
});

async function confirm(command: Command, args: Record<string, unknown>): Promise<boolean> {
  const disk = disks.get(String(args.id));
  if (!disk || !win) throw new Error('Refresh the disk list first');
  const target = args.letter ? `درایو ${args.letter}:` : args.offset !== undefined ? `پارتیشن در offset ${args.offset}` : 'فضای خالی دیسک';
  const answer = await dialog.showMessageBox(win, {
    type: 'warning', buttons: ['انصراف', 'بله، انجام بده'], defaultId: 0, cancelId: 0, noLink: true,
    title: 'تأیید عملیات', message: `${command} — ${target}`,
    detail: `دیسک ${disk.number}: ${disk.model ?? ''}\n${((disk.sizeBytes ?? 0) / 1e9).toFixed(1)} GB\n\nاین عملیات می‌تواند داده‌ها را تغییر دهد یا پاک کند. بکاپ دارید؟`,
  });
  return answer.response === 1;
}

handle('helper:run', async (rawCommand, rawArgs) => {
  const { command, args } = validate(rawCommand, rawArgs);
  const long = LONG.includes(command);
  if (long && (active || reserved)) throw new Error('یک عملیات دیگر در حال اجراست.');
  if (long) reserved = true;
  try {
    if (isDestructive(command, args) && !(await confirm(command, args))) return null;
    log(`${command} start ${JSON.stringify(args)}`);
    const job = start(command, args, (data) => win?.webContents.send('helper:progress', command, data), long ? 0 : 60_000);
    if (long) active = { command, job };
    const result = await job.done;
    const diskId = typeof args.id === 'string' ? args.id : [...disks.values()].find((d) => d.number === args.disk)?.id;
    if (diskId) store.record(command, diskId, result);
    if (long) log(`${command} ok`);
    return result;
  } catch (e) {
    log(`${command} failed: ${(e as Error).message}`);
    if (long && typeof args.id === 'string') store.record(command, args.id, { error: (e as Error).message });
    throw e;
  } finally {
    if (long) { active = null; reserved = false; }
  }
});

ipcMain.on('helper:control', (e, action) => {
  assertSender(e);
  if (active?.command === 'scan' && ['pause', 'resume', 'cancel'].includes(action)) active.job.child.stdin.write(action + '\n');
});

handle('history:list', (id) => store.history(typeof id === 'string' ? id : undefined));
handle('settings:get', () => store.getSettings());
handle('settings:save', (value) => store.saveSettings(value));
handle('report:export', (id, format) => {
  const disk = disks.get(String(id));
  if (!disk || !win || (format !== 'pdf' && format !== 'json')) throw new Error('Invalid report request');
  return exportReport(win, masked(disk), format);
});

ipcMain.on('window:minimize', (e) => { assertSender(e); win?.minimize(); });
ipcMain.on('window:maximize', (e) => { assertSender(e); if (win?.isMaximized()) win.unmaximize(); else win?.maximize(); });
ipcMain.on('window:close', (e) => { assertSender(e); win?.close(); });

function createWindow(): void {
  win = new BrowserWindow({
    width: 1440, height: 860, minWidth: 1180, minHeight: 700, frame: false, backgroundColor: '#030806',
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true },
  });
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  win.on('close', (e) => {
    // Interrupting a format or repair can damage the volume.
    if (active && !['scan', 'bench'].includes(active.command)) {
      e.preventDefault();
      dialog.showMessageBoxSync(win!, { message: 'تا پایان عملیات روی دیسک، برنامه را نبندید.' });
    } else active?.job.child.kill();
  });
  win.on('closed', () => { win = null; });
  void win.loadFile(path.join(root, 'dist', 'ui', 'index.html'));
}

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => { win?.restore(); win?.focus(); });
  void app.whenReady().then(createWindow);
  app.on('window-all-closed', () => app.quit());
}
