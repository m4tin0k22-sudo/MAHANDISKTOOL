import { contextBridge, ipcRenderer, IpcRendererEvent } from 'electron';
import type { Command, MdtApi } from '../shared/api';

const api: MdtApi = {
  getSystem: () => ipcRenderer.invoke('system:info'),
  getInventory: () => ipcRenderer.invoke('disk:inventory'),
  revealSerial: (id) => ipcRenderer.invoke('disk:revealSerial', id),
  run: (command, args) => ipcRenderer.invoke('helper:run', command, args),
  control: (action) => ipcRenderer.send('helper:control', action),
  onProgress: (listener) => {
    const handler = (_: IpcRendererEvent, command: Command, data: unknown) => listener(command, data);
    ipcRenderer.on('helper:progress', handler);
    return () => { ipcRenderer.removeListener('helper:progress', handler); };
  },
  history: (id) => ipcRenderer.invoke('history:list', id),
  getSettings: () => ipcRenderer.invoke('settings:get'),
  saveSettings: (s) => ipcRenderer.invoke('settings:save', s),
  exportReport: (id, format) => ipcRenderer.invoke('report:export', id, format),
  minimize: () => ipcRenderer.send('window:minimize'),
  toggleMaximize: () => ipcRenderer.send('window:maximize'),
  close: () => ipcRenderer.send('window:close'),
};

contextBridge.exposeInMainWorld('mdt', api);
