const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('api', {
  getDb: () => ipcRenderer.invoke('db:get'),
  getSettings: () => ipcRenderer.invoke('settings:get'),
  saveSettings: s => ipcRenderer.invoke('settings:save', s),
  steamCommon: ids => ipcRenderer.invoke('steam:common', ids),
  getImages: () => ipcRenderer.invoke('images:get'),
  bossImage: (wiki, boss, query) => ipcRenderer.invoke('boss:image', wiki, boss, query),
  launch: target => ipcRenderer.invoke('launch', target),
  pick: kind => ipcRenderer.invoke('pick', kind),
  applySave: (appid, boss) => ipcRenderer.invoke('save:apply', appid, boss),
  prepareBoss: (appid, boss, attempt) => ipcRenderer.invoke('boss:prepare', appid, boss, attempt),
  drawGear: (appid, boss, cls, attempt) => ipcRenderer.invoke('boss:draw', appid, boss, cls, attempt),
  pickGear: (appid, boss, i, attempt) => ipcRenderer.invoke('boss:gear', appid, boss, i, attempt),
  bossResult: (appid, boss) => ipcRenderer.invoke('boss:result', appid, boss),
  setupStatus: () => ipcRenderer.invoke('setup:status'),
  setupInstall: () => ipcRenderer.invoke('setup:install'),
  setupCheck: wanted => ipcRenderer.invoke('setup:check', wanted),
  onUpdate: f => ipcRenderer.on('update', (_, u) => f(u)),
  installUpdate: () => ipcRenderer.invoke('update:install'),
});
