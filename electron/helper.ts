import { app } from 'electron';
import { ChildProcessWithoutNullStreams, spawn } from 'node:child_process';
import path from 'node:path';
import { createInterface } from 'node:readline';

export const root = path.join(__dirname, '..', '..');
const helperPath = () =>
  app.isPackaged
    ? path.join(process.resourcesPath, 'helper', 'MdtHelper.exe')
    : path.join(root, 'native-helper', 'publish', 'MdtHelper.exe');

export interface Job { done: Promise<unknown>; child: ChildProcessWithoutNullStreams }

/** Fixed executable; the command comes from an allow-list and arguments travel as JSON on stdin. */
export function start(command: string, args: object, onProgress?: (data: unknown) => void, timeoutMs = 0): Job {
  const child = spawn(helperPath(), [command], { windowsHide: true });
  child.stdin.on('error', () => {});
  child.stdin.write(JSON.stringify(args) + '\n');
  const done = new Promise<unknown>((resolve, reject) => {
    let result: unknown;
    let failure = '';
    const timer = timeoutMs ? setTimeout(() => { failure = 'Operation timed out'; child.kill(); }, timeoutMs) : null;
    createInterface({ input: child.stdout }).on('line', (line) => {
      try {
        const message = JSON.parse(line);
        if (message.type === 'progress') onProgress?.(message.data);
        else if (message.type === 'result') result = message.data;
        else if (message.type === 'error') failure = String(message.message);
      } catch { /* ignore non-JSON noise */ }
    });
    child.stderr.on('data', (d) => { if (!failure) failure = String(d).slice(0, 500); });
    child.on('error', (e) => reject(e));
    child.on('close', (code) => {
      if (timer) clearTimeout(timer);
      if (result !== undefined && code === 0) resolve(result);
      else reject(new Error(failure || `Helper exited with code ${code}`));
    });
  });
  return { done, child };
}
