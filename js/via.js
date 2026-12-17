'use strict';
/*
 * VIA プロトコル（QMK の Raw HID: Usage Page 0xFF60 / Usage 0x61、32バイト固定長）で
 * キーボードと通信する。QMK 側で VIA_ENABLE = yes にしたファームウェアが対象。
 */
const VIA = {
  USAGE_PAGE: 0xff60,
  USAGE: 0x61,
  REPORT_SIZE: 32,
  CMD: {
    GET_PROTOCOL_VERSION: 0x01,
    GET_KEYBOARD_VALUE: 0x02,
    SET_KEYBOARD_VALUE: 0x03,
    DYNAMIC_KEYMAP_GET_KEYCODE: 0x04,
    DYNAMIC_KEYMAP_SET_KEYCODE: 0x05,
    DYNAMIC_KEYMAP_RESET: 0x06,
    DYNAMIC_KEYMAP_GET_LAYER_COUNT: 0x11,
    DYNAMIC_KEYMAP_GET_BUFFER: 0x12,
    DYNAMIC_KEYMAP_SET_BUFFER: 0x13,
    VIAL_PREFIX: 0xfe,
    UNHANDLED: 0xff,
  },
  // Vial 拡張命令（0xFE の次のバイト）
  VIAL: {
    GET_KEYBOARD_ID: 0x00,
    GET_SIZE: 0x01,
    GET_DEFINITION: 0x02,
    GET_UNLOCK_STATUS: 0x05,
    UNLOCK_START: 0x06,
    UNLOCK_POLL: 0x07,
  },
  KB_VALUE: { UPTIME: 0x01, LAYOUT_OPTIONS: 0x02, SWITCH_MATRIX_STATE: 0x03 },
  isViaDevice(d) {
    return d.collections.some(c => c.usagePage === VIA.USAGE_PAGE && c.usage === VIA.USAGE);
  },
};

// 翻訳（i18n.js があればそれを使う）
const trv = (key, vars, ja) => (typeof I18N !== 'undefined' ? I18N.t(key, vars)
  : ja.replace(/\{(\w+)\}/g, (_, k) => (vars && k in vars ? vars[k] : '')));

class ViaDevice {
  constructor(hid) {
    this.hid = hid;
    this.isMock = false;
    this._queue = Promise.resolve();
    this._pending = null;
    this._onInput = e => {
      const p = this._pending;
      if (!p) return;
      this._pending = null;
      p(new Uint8Array(e.data.buffer.slice(e.data.byteOffset, e.data.byteOffset + e.data.byteLength)));
    };
  }
  get vendorId() { return this.hid.vendorId; }
  get productId() { return this.hid.productId; }
  get name() { return this.hid.productName || 'Keyboard'; }

  async open() {
    if (!this.hid.opened) await this.hid.open();
    this.hid.addEventListener('inputreport', this._onInput);
  }
  async close() {
    this.hid.removeEventListener('inputreport', this._onInput);
    try { if (this.hid.opened) await this.hid.close(); } catch (_) { /* 切断済み */ }
  }

  /**
   * コマンドを1つ送り、応答を待つ（同時に1つだけ実行されるよう直列化）。
   * raw: Vial の命令は応答の先頭バイトを命令番号で上書きしないので、そのまま返す
   */
  command(bytes, { raw = false } = {}) {
    const run = () => new Promise((resolve, reject) => {
      const buf = new Uint8Array(VIA.REPORT_SIZE);
      buf.set(bytes);
      const timer = setTimeout(() => { this._pending = null; reject(new Error(trv('via.noResponse', null, 'キーボードからの応答がありません'))); }, 1500);
      this._pending = data => {
        clearTimeout(timer);
        if (raw) resolve(data);
        else if (data[0] === VIA.CMD.UNHANDLED) reject(new Error(trv('via.unhandled', { cmd: bytes[0].toString(16) }, 'このファームウェアは命令 0x{cmd} に未対応です')));
        else if (data[0] !== bytes[0]) reject(new Error(trv('via.unexpected', null, '想定外の応答を受信しました')));
        else resolve(data);
      };
      this.hid.sendReport(0, buf).catch(err => { clearTimeout(timer); this._pending = null; reject(err); });
    });
    const p = this._queue.then(run, run);
    this._queue = p.catch(() => {});
    return p;
  }

  async getProtocolVersion() {
    const d = await this.command([VIA.CMD.GET_PROTOCOL_VERSION]);
    return (d[1] << 8) | d[2];
  }
  async getLayerCount() {
    const d = await this.command([VIA.CMD.DYNAMIC_KEYMAP_GET_LAYER_COUNT]);
    return d[1];
  }
  async getKeycode(layer, row, col) {
    const d = await this.command([VIA.CMD.DYNAMIC_KEYMAP_GET_KEYCODE, layer, row, col]);
    return (d[4] << 8) | d[5];
  }
  async setKeycode(layer, row, col, code) {
    await this.command([VIA.CMD.DYNAMIC_KEYMAP_SET_KEYCODE, layer, row, col, code >> 8, code & 0xff]);
  }
  /** 全レイヤーのキーマップを一括読み出し（レイヤー→行→列の順、各2バイト big-endian） */
  async readKeymap(layers, rows, cols, onProgress) {
    const total = layers * rows * cols * 2;
    const bytes = new Uint8Array(total);
    for (let off = 0; off < total; off += 28) {
      const size = Math.min(28, total - off);
      const d = await this.command([VIA.CMD.DYNAMIC_KEYMAP_GET_BUFFER, off >> 8, off & 0xff, size]);
      bytes.set(d.slice(4, 4 + size), off);
      if (onProgress) onProgress(Math.min(1, (off + size) / total));
    }
    const out = new Uint16Array(total / 2);
    for (let i = 0; i < out.length; i++) out[i] = (bytes[i * 2] << 8) | bytes[i * 2 + 1];
    return out;
  }
  /** キーマップを一括書き込み */
  async writeKeymap(codes, onProgress) {
    const bytes = new Uint8Array(codes.length * 2);
    codes.forEach((c, i) => { bytes[i * 2] = c >> 8; bytes[i * 2 + 1] = c & 0xff; });
    for (let off = 0; off < bytes.length; off += 28) {
      const size = Math.min(28, bytes.length - off);
      await this.command([VIA.CMD.DYNAMIC_KEYMAP_SET_BUFFER, off >> 8, off & 0xff, size, ...bytes.slice(off, off + size)]);
      if (onProgress) onProgress(Math.min(1, (off + size) / bytes.length));
    }
  }
  async resetKeymap() {
    await this.command([VIA.CMD.DYNAMIC_KEYMAP_RESET]);
  }
  /* ---------- Vial ---------- */
  vialCommand(sub, ...args) {
    return this.command([VIA.CMD.VIAL_PREFIX, sub, ...args], { raw: true });
  }

  /** Vial ファームウェアなら { protocol, uid } を、そうでなければ null を返す */
  async getVialInfo() {
    let d;
    try { d = await this.vialCommand(VIA.VIAL.GET_KEYBOARD_ID); } catch (_) { return null; }
    if (d[0] === VIA.CMD.UNHANDLED) return null; // 普通の VIA ファームウェアは「未対応」と返す
    const protocol = (d[0] | (d[1] << 8) | (d[2] << 16) | (d[3] << 24)) >>> 0;
    if (protocol === 0 || protocol > 1000) return null;
    const uid = [...d.slice(4, 12)].reverse().map(b => b.toString(16).padStart(2, '0')).join('');
    return { protocol, uid };
  }

  /** キーボード内に保存されている配列定義（xz 圧縮 JSON）を読み出して展開する */
  async readVialDefinition(onProgress) {
    const d = await this.vialCommand(VIA.VIAL.GET_SIZE);
    const size = (d[0] | (d[1] << 8) | (d[2] << 16) | (d[3] << 24)) >>> 0;
    if (!size || size > 256 * 1024) throw new Error(trv('via.badSize', { size }, '配列定義のサイズが不正です ({size} バイト)'));
    const buf = new Uint8Array(size);
    const blocks = Math.ceil(size / VIA.REPORT_SIZE);
    for (let b = 0; b < blocks; b++) {
      const chunk = await this.vialCommand(VIA.VIAL.GET_DEFINITION, b & 0xff, (b >> 8) & 0xff, (b >> 16) & 0xff, (b >>> 24) & 0xff);
      const off = b * VIA.REPORT_SIZE;
      buf.set(chunk.slice(0, Math.min(VIA.REPORT_SIZE, size - off)), off);
      if (onProgress) onProgress((b + 1) / blocks);
    }
    const text = new TextDecoder().decode(await xzDecompress(buf));
    return JSON.parse(text);
  }

  /** ロック状態と、解除のために押すキーの一覧 */
  async getUnlockStatus() {
    const d = await this.vialCommand(VIA.VIAL.GET_UNLOCK_STATUS);
    const keys = [];
    for (let i = 2; i + 1 < VIA.REPORT_SIZE; i += 2) {
      if (d[i] === 0xff || d[i + 1] === 0xff) break;
      keys.push({ row: d[i], col: d[i + 1] });
    }
    return { unlocked: d[0] === 1, inProgress: d[1] === 1, keys };
  }
  async unlockStart() { await this.vialCommand(VIA.VIAL.UNLOCK_START); }
  /** 解除の進み具合（counter が 0 に近づくと解除） */
  async unlockPoll() {
    const d = await this.vialCommand(VIA.VIAL.UNLOCK_POLL);
    return { unlocked: d[0] === 1, inProgress: d[1] === 1, counter: d[2] };
  }

  /** 現在押されているキー（スイッチマトリクスの状態）を取得 */
  async getMatrixState(rows, cols) {
    const d = await this.command([VIA.CMD.GET_KEYBOARD_VALUE, VIA.KB_VALUE.SWITCH_MATRIX_STATE]);
    const bpr = Math.ceil(cols / 8);
    const pressed = [];
    for (let r = 0; r < rows; r++) {
      const base = 2 + r * bpr;
      for (let c = 0; c < cols; c++) {
        const byte = d[base + bpr - 1 - Math.floor(c / 8)];
        if ((byte >> (c % 8)) & 1) pressed.push(`${r},${c}`);
      }
    }
    return pressed;
  }
}

/* ------------------------------------------------------------------
 * デモ用の仮想キーボード（実機なしで画面の動作を試すため）
 * ------------------------------------------------------------------ */
const DEMO_DEFINITION = {
  name: 'Demo Split 42',
  vendorId: '0xFEED',
  productId: '0xDE42',
  matrix: { rows: 8, cols: 6 },
  layouts: {
    keymap: [
      ['0,0', '0,1', '0,2', '0,3', '0,4', '0,5', { x: 1.5 }, '4,0', '4,1', '4,2', '4,3', '4,4', '4,5'],
      ['1,0', '1,1', '1,2', '1,3', '1,4', '1,5', { x: 1.5 }, '5,0', '5,1', '5,2', '5,3', '5,4', '5,5'],
      ['2,0', '2,1', '2,2', '2,3', '2,4', '2,5', { x: 1.5 }, '6,0', '6,1', '6,2', '6,3', '6,4', '6,5'],
      [{ y: 0.2, x: 3.1 }, '3,3', '3,4', { x: 3.4 }, '7,1', '7,2'],
      [{ r: 22, rx: 5.2, ry: 3.2, y: 0, x: 0, h: 1.5 }, '3,5'],
      [{ r: -22, rx: 8.3, ry: 3.2, y: 0, x: -1, h: 1.5 }, '7,0'],
    ],
  },
};

const DEMO_KEYMAP = [
  [
    ['KC_TAB', 'KC_Q', 'KC_W', 'KC_E', 'KC_R', 'KC_T'],
    ['KC_LCTL', 'LGUI_T(KC_A)', 'LALT_T(KC_S)', 'LCTL_T(KC_D)', 'LSFT_T(KC_F)', 'KC_G'],
    ['KC_LSFT', 'KC_Z', 'KC_X', 'KC_C', 'KC_V', 'KC_B'],
    ['KC_NO', 'KC_NO', 'KC_NO', 'KC_LGUI', 'LT(2, KC_LNG2)', 'LT(1, KC_SPC)'],
    ['KC_Y', 'KC_U', 'KC_I', 'KC_O', 'KC_P', 'KC_BSPC'],
    ['KC_H', 'RSFT_T(KC_J)', 'RCTL_T(KC_K)', 'RALT_T(KC_L)', 'RGUI_T(KC_SCLN)', 'KC_QUOT'],
    ['KC_N', 'KC_M', 'KC_COMM', 'KC_DOT', 'KC_SLSH', 'KC_ESC'],
    ['LT(1, KC_ENT)', 'LT(2, KC_LNG1)', 'KC_RALT', 'KC_NO', 'KC_NO', 'KC_NO'],
  ],
  [
    ['KC_GRV', 'KC_1', 'KC_2', 'KC_3', 'KC_4', 'KC_5'],
    ['_______', 'KC_EXLM', 'KC_AT', 'KC_HASH', 'KC_DLR', 'KC_PERC'],
    ['_______', 'KC_TILD', 'KC_PIPE', 'KC_LCBR', 'KC_RCBR', 'LCTL(KC_Z)'],
    ['KC_NO', 'KC_NO', 'KC_NO', '_______', '_______', '_______'],
    ['KC_6', 'KC_7', 'KC_8', 'KC_9', 'KC_0', 'KC_DEL'],
    ['KC_CIRC', 'KC_AMPR', 'KC_ASTR', 'KC_LPRN', 'KC_RPRN', 'KC_BSLS'],
    ['KC_MINS', 'KC_EQL', 'KC_LBRC', 'KC_RBRC', 'KC_UNDS', 'KC_PLUS'],
    ['_______', 'MO(3)', '_______', 'KC_NO', 'KC_NO', 'KC_NO'],
  ],
  [
    ['QK_BOOT', 'KC_F1', 'KC_F2', 'KC_F3', 'KC_F4', 'KC_F5'],
    ['_______', 'KC_MUTE', 'KC_VOLD', 'KC_VOLU', 'KC_MPLY', 'KC_F11'],
    ['_______', 'KC_MPRV', 'KC_MNXT', 'KC_BRID', 'KC_BRIU', 'KC_F12'],
    ['KC_NO', 'KC_NO', 'KC_NO', '_______', '_______', '_______'],
    ['KC_F6', 'KC_F7', 'KC_F8', 'KC_F9', 'KC_F10', '_______'],
    ['KC_LEFT', 'KC_DOWN', 'KC_UP', 'KC_RGHT', 'KC_HOME', 'KC_END'],
    ['MS_LEFT', 'MS_DOWN', 'MS_UP', 'MS_RGHT', 'KC_PGUP', 'KC_PGDN'],
    ['MS_BTN1', '_______', 'MS_BTN2', 'KC_NO', 'KC_NO', 'KC_NO'],
  ],
];

class MockDevice {
  constructor() {
    this.isMock = true;
    this.vendorId = 0xfeed;
    this.productId = 0xde42;
    this.name = 'Demo Split 42';
    this.layers = 4;
    const { rows, cols } = DEMO_DEFINITION.matrix;
    this.rows = rows; this.cols = cols;
    this.map = new Uint16Array(this.layers * rows * cols).fill(1);
    DEMO_KEYMAP.forEach((layer, l) => layer.forEach((row, r) => row.forEach((e, c) => {
      this.map[(l * rows + r) * cols + c] = KC.parse(e);
    })));
    this.initial = this.map.slice();
    this.held = new Set();
  }
  async open() {}
  async close() {}
  async getProtocolVersion() { return 12; }
  async getVialInfo() { return null; }
  async getLayerCount() { return this.layers; }
  async getKeycode(l, r, c) { return this.map[(l * this.rows + r) * this.cols + c]; }
  async setKeycode(l, r, c, code) { await sleep(15); this.map[(l * this.rows + r) * this.cols + c] = code; }
  async readKeymap(layers, rows, cols, onProgress) { await sleep(150); onProgress && onProgress(1); return this.map.slice(); }
  async writeKeymap(codes) { await sleep(150); this.map.set(codes); }
  async resetKeymap() { this.map = this.initial.slice(); }
  async getMatrixState() { await sleep(30); return [...this.held]; }
}

const sleep = ms => new Promise(r => setTimeout(r, ms));

/** xz 形式のデータを展開（js/vendor/xz-decompress.min.js を使用） */
async function xzDecompress(bytes) {
  const lib = (typeof window !== 'undefined' && window['xz-decompress']) || null;
  if (!lib) throw new Error(trv('via.noXz', null, 'xz 展開ライブラリが読み込まれていません'));
  const stream = new lib.XzReadableStream(new Blob([bytes]).stream());
  return new Uint8Array(await new Response(stream).arrayBuffer());
}
