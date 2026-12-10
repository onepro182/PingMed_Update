'use strict';
const { contextBridge, ipcRenderer } = require('electron');

const EVENTS = ['ai:chunk', 'ai:done', 'ai:error', 'updates:progress', 'local:progress'];

contextBridge.exposeInMainWorld('pingmed', {
  invoke: (channel, payload) => ipcRenderer.invoke(channel, payload || {}),
  on: (channel, cb) => {
    if (!EVENTS.includes(channel)) return () => {};
    const handler = (_event, data) => cb(data);
    ipcRenderer.on(channel, handler);
    return () => ipcRenderer.removeListener(channel, handler);
  },
  platform: process.platform,
  isElectron: true,
});
