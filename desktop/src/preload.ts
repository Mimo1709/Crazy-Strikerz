import { contextBridge, ipcRenderer } from 'electron';

/** The only things the game can ask the application (see client/src/desktop.ts). */
contextBridge.exposeInMainWorld('desktop', {
  onlineServer: process.argv
    .find((arg) => arg.startsWith('--online-server='))
    ?.slice('--online-server='.length),
  hostLan: () => ipcRenderer.invoke('host-lan') as Promise<string>,
});
