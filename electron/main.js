'use strict';
/*
 * Keymap Editor デスクトップ版（Electron）
 *  - 画面は index.html / js / css をそのまま使う（ブラウザ版と共通）
 *  - WebHID の許可をアプリ側で自動的に与えるので、キーボードを挿すだけで認識できる
 */
const { app, BrowserWindow, protocol, net, session, dialog, shell, ipcMain } = require('electron');
const path = require('path');
const { pathToFileURL } = require('url');

const ROOT = path.join(__dirname, '..');
const SCHEME = 'app';
const ORIGIN = `${SCHEME}://local`;

// ダイアログの文言（画面の言語設定に合わせる）
const TEXT = {
  ja: {
    noneTitle: 'キーボードが見つかりません',
    noneMsg: 'VIA 対応のキーボードが見つかりません',
    noneDetail: 'QMK を VIA 有効（VIA_ENABLE = yes）でビルドしたファームウェアが書き込まれているか、USB ケーブルがデータ通信対応かを確認してください。',
    noneLinux: '\n\nLinux の場合は udev ルールの設定も必要です（README 参照）。',
    pickTitle: 'キーボードの選択',
    pickMsg: '接続するキーボードを選んでください',
    cancel: 'キャンセル',
  },
  en: {
    noneTitle: 'No keyboard found',
    noneMsg: 'No VIA-compatible keyboard was found',
    noneDetail: 'Check that the keyboard runs QMK firmware built with VIA enabled (VIA_ENABLE = yes) and that the USB cable supports data.',
    noneLinux: '\n\nOn Linux you also need a udev rule (see the README).',
    pickTitle: 'Choose a keyboard',
    pickMsg: 'Choose the keyboard to connect',
    cancel: 'Cancel',
  },
};
let lang = 'ja';
const tx = key => (TEXT[lang] || TEXT.ja)[key];

// 画面ファイルを app://local/... で配信（file:// だと definitions/ の fetch ができないため）
protocol.registerSchemesAsPrivileged([
  { scheme: SCHEME, privileges: { standard: true, secure: true, supportFetchAPI: true } },
]);

// 二重起動するとキーボードの取り合いになるので1つに限定
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    const w = BrowserWindow.getAllWindows()[0];
    if (w) { if (w.isMinimized()) w.restore(); w.focus(); }
  });
  app.whenReady().then(() => {
    lang = app.getLocale().startsWith('ja') ? 'ja' : 'en';
    ipcMain.on('set-language', (_e, l) => { if (TEXT[l]) lang = l; });
    setupProtocol();
    setupHidPermissions(session.defaultSession);
    createWindow();
    app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
  });
}

app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });

function setupProtocol() {
  protocol.handle(SCHEME, req => {
    const { pathname } = new URL(req.url);
    const file = path.normalize(path.join(ROOT, decodeURIComponent(pathname)));
    if (!file.startsWith(ROOT + path.sep)) return new Response('Forbidden', { status: 403 });
    return net.fetch(pathToFileURL(file).toString());
  });
}

function setupHidPermissions(ses) {
  const ours = origin => typeof origin === 'string' && origin.startsWith(ORIGIN);

  // アプリ自身の画面には権限を与える（WebHID・クリップボードなど）
  ses.setPermissionCheckHandler((_wc, _permission, origin) => ours(origin));
  ses.setPermissionRequestHandler((wc, _permission, callback) => callback(ours(wc.getURL())));

  // 接続済みの HID 機器へのアクセスを常に許可 → getDevices() と connect イベントで自動認識できる
  ses.setDevicePermissionHandler(details => details.deviceType === 'hid' && ours(details.origin));

  // 「キーボードを接続」ボタン（navigator.hid.requestDevice）の機器選択
  ses.on('select-hid-device', async (event, details, callback) => {
    event.preventDefault();
    const list = details.deviceList || [];
    const win = BrowserWindow.getFocusedWindow() || BrowserWindow.getAllWindows()[0];
    if (list.length === 0) {
      callback();
      dialog.showMessageBox(win, {
        type: 'info',
        title: tx('noneTitle'),
        message: tx('noneMsg'),
        detail: tx('noneDetail') + (process.platform === 'linux' ? tx('noneLinux') : ''),
      });
      return;
    }
    if (list.length === 1) { callback(list[0].deviceId); return; }
    const labels = list.map(d => `${d.name || 'Keyboard'}  (${hex(d.vendorId)}:${hex(d.productId)})`);
    const { response } = await dialog.showMessageBox(win, {
      type: 'question',
      title: tx('pickTitle'),
      message: tx('pickMsg'),
      buttons: [...labels, tx('cancel')],
      cancelId: labels.length,
    });
    callback(response < list.length ? list[response].deviceId : undefined);
  });
}

const hex = n => '0x' + Number(n).toString(16).toUpperCase().padStart(4, '0');

function createWindow() {
  const win = new BrowserWindow({
    width: 1320,
    height: 960,
    minWidth: 900,
    minHeight: 640,
    backgroundColor: '#15171c',
    title: 'Keymap Editor',
    icon: path.join(ROOT, 'build', 'icon.png'),
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
    },
  });
  // 外部リンクは既定のブラウザで開く
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e, url) => {
    if (!url.startsWith(ORIGIN)) { e.preventDefault(); if (/^https?:/.test(url)) shell.openExternal(url); }
  });
  win.loadURL(`${ORIGIN}/index.html`);
  return win;
}
