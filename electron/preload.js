'use strict';
// 画面側に「デスクトップ版で動いている」ことだけを伝える（Node の機能は公開しない）
const { contextBridge } = require('electron');

contextBridge.exposeInMainWorld('desktop', {
  isDesktop: true,
  platform: process.platform,
});
