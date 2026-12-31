import { contextBridge, ipcRenderer } from 'electron';
import type { MdtApi } from '../shared/inventory';

const api: MdtApi = {
  getSystem: () => ipcRenderer.invoke('system:info'),
  getInventory: () => ipcRenderer.invoke('disk:inventory'),
  revealSerial: (id) => ipcRenderer.invoke('disk:revealSerial', id),
  minimize: () => ipcRenderer.send('window:minimize'),
  toggleMaximize: () => ipcRenderer.send('window:maximize'),
  close: () => ipcRenderer.send('window:close'),
};

contextBridge.exposeInMainWorld('mdt', api);
