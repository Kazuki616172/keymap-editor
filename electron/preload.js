'use strict';
// 画面側に「デスクトップ版で動いている」ことと、言語設定の通知だけを公開する（Node の機能は公開しない）
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('desktop', {
  isDesktop: true,
  platform: process.platform,
  setLanguage: lang => ipcRenderer.send('set-language', String(lang)),
});
