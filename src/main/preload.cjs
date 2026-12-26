const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('ripen', {
  get: () => ipcRenderer.invoke('get'),
  cmd: (name, arg) => ipcRenderer.invoke('cmd', name, arg),
  on: (channel, fn) => {
    if (['state', 'bell', 'blocked', 'go', 'say', 'seen', 'back'].includes(channel)) ipcRenderer.on(channel, (_e, v) => fn(v));
  },
});
