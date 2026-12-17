'use strict';
/*
 * QMK キーコード定義（QMK 0.19 以降 / VIA プロトコル v12 以降の16bitキーコード）
 *  - describe(code): 16bit値 → 表示用ラベルと QMK 表記
 *  - parse(str)    : "LT(1, KC_SPC)" などの QMK 表記 → 16bit値
 */
const KC = (() => {
  const byCode = new Map(); // code -> {code, name, label, cat}
  const byName = new Map(); // NAME -> code

  let lang = 'ja';
  // 翻訳（i18n.js が読み込まれていればそれを使い、なければ日本語の既定文）
  const tr = (key, vars, ja) => (typeof I18N !== 'undefined' ? I18N.t(key, vars)
    : ja.replace(/\{(\w+)\}/g, (_, k) => (vars && k in vars ? vars[k] : '')));

  function add(code, name, label, cat, aliases = [], labelEn) {
    if (!byCode.has(code)) byCode.set(code, { code, name, label, labelEn, cat });
    byName.set(name, code);
    for (const a of aliases) byName.set(a, code);
  }

  // ---- 基本キー (0x00 - 0xFF) ----
  add(0x00, 'KC_NO', '', 'basic', ['XXXXXXX', 'KC_NONE']);
  add(0x01, 'KC_TRNS', '▽', 'basic', ['_______', 'KC_TRANSPARENT']);
  for (let i = 0; i < 26; i++) {
    const ch = String.fromCharCode(65 + i);
    add(0x04 + i, 'KC_' + ch, ch, 'basic');
  }
  '1234567890'.split('').forEach((d, i) => add(0x1e + i, 'KC_' + d, d, 'basic'));
  [
    [0x28, 'KC_ENT', 'Enter', ['KC_ENTER']],
    [0x29, 'KC_ESC', 'Esc', ['KC_ESCAPE']],
    [0x2a, 'KC_BSPC', 'BkSp', ['KC_BACKSPACE']],
    [0x2b, 'KC_TAB', 'Tab'],
    [0x2c, 'KC_SPC', 'Space', ['KC_SPACE']],
    [0x2d, 'KC_MINS', '-', ['KC_MINUS']],
    [0x2e, 'KC_EQL', '=', ['KC_EQUAL']],
    [0x2f, 'KC_LBRC', '[', ['KC_LEFT_BRACKET']],
    [0x30, 'KC_RBRC', ']', ['KC_RIGHT_BRACKET']],
    [0x31, 'KC_BSLS', '\\', ['KC_BACKSLASH']],
    [0x32, 'KC_NUHS', '#~\nISO', ['KC_NONUS_HASH']],
    [0x33, 'KC_SCLN', ';', ['KC_SEMICOLON']],
    [0x34, 'KC_QUOT', "'", ['KC_QUOTE']],
    [0x35, 'KC_GRV', '`', ['KC_GRAVE']],
    [0x36, 'KC_COMM', ',', ['KC_COMMA']],
    [0x37, 'KC_DOT', '.'],
    [0x38, 'KC_SLSH', '/', ['KC_SLASH']],
    [0x39, 'KC_CAPS', 'Caps', ['KC_CAPS_LOCK']],
  ].forEach(([c, n, l, a]) => add(c, n, l, 'basic', a));

  for (let i = 1; i <= 12; i++) add(0x39 + i, 'KC_F' + i, 'F' + i, 'fn');
  for (let i = 13; i <= 24; i++) add(0x68 + i - 13, 'KC_F' + i, 'F' + i, 'fn');
  [
    [0x46, 'KC_PSCR', 'PrtSc', ['KC_PRINT_SCREEN']],
    [0x47, 'KC_SCRL', 'ScrLk', ['KC_SCROLL_LOCK']],
    [0x48, 'KC_PAUS', 'Pause', ['KC_PAUSE']],
    [0x49, 'KC_INS', 'Ins', ['KC_INSERT']],
    [0x4a, 'KC_HOME', 'Home'],
    [0x4b, 'KC_PGUP', 'PgUp', ['KC_PAGE_UP']],
    [0x4c, 'KC_DEL', 'Del', ['KC_DELETE']],
    [0x4d, 'KC_END', 'End'],
    [0x4e, 'KC_PGDN', 'PgDn', ['KC_PAGE_DOWN']],
    [0x4f, 'KC_RGHT', '→', ['KC_RIGHT']],
    [0x50, 'KC_LEFT', '←'],
    [0x51, 'KC_DOWN', '↓'],
    [0x52, 'KC_UP', '↑'],
    [0x65, 'KC_APP', 'Menu', ['KC_APPLICATION']],
    [0x64, 'KC_NUBS', '\\|\nISO', ['KC_NONUS_BACKSLASH']],
  ].forEach(([c, n, l, a]) => add(c, n, l, 'fn', a));

  // テンキー
  [
    [0x53, 'KC_NUM', 'NumLk', ['KC_NUM_LOCK']],
    [0x54, 'KC_PSLS', 'N /'],
    [0x55, 'KC_PAST', 'N *'],
    [0x56, 'KC_PMNS', 'N -'],
    [0x57, 'KC_PPLS', 'N +'],
    [0x58, 'KC_PENT', 'N Ent'],
  ].forEach(([c, n, l, a]) => add(c, n, l, 'numpad', a));
  for (let i = 1; i <= 9; i++) add(0x58 + i, 'KC_P' + i, 'N ' + i, 'numpad');
  add(0x62, 'KC_P0', 'N 0', 'numpad');
  add(0x63, 'KC_PDOT', 'N .', 'numpad');
  add(0x67, 'KC_PEQL', 'N =', 'numpad');

  // 日本語 (JIS)
  [
    [0x87, 'KC_INT1', 'ろ\n\\ _', ['KC_INTERNATIONAL_1', 'KC_RO'], 'Ro\n\\ _'],
    [0x88, 'KC_INT2', 'カナ\nひら', ['KC_INTERNATIONAL_2', 'KC_KANA'], 'Kana\nHira'],
    [0x89, 'KC_INT3', '¥ |', ['KC_INTERNATIONAL_3', 'KC_JYEN'], 'Yen |'],
    [0x8a, 'KC_INT4', '変換', ['KC_INTERNATIONAL_4', 'KC_HENK'], 'Henkan'],
    [0x8b, 'KC_INT5', '無変換', ['KC_INTERNATIONAL_5', 'KC_MHEN'], 'Muhen\nkan'],
    [0x90, 'KC_LNG1', 'かな', ['KC_LANGUAGE_1', 'KC_LANG1'], 'Kana'],
    [0x91, 'KC_LNG2', '英数', ['KC_LANGUAGE_2', 'KC_LANG2'], 'Eisu'],
  ].forEach(([c, n, l, a, en]) => add(c, n, l, 'jis', a, en));

  // メディア・システム
  [
    [0xa5, 'KC_PWR', 'Power', ['KC_SYSTEM_POWER']],
    [0xa6, 'KC_SLEP', 'Sleep', ['KC_SYSTEM_SLEEP']],
    [0xa7, 'KC_WAKE', 'Wake', ['KC_SYSTEM_WAKE']],
    [0xa8, 'KC_MUTE', 'Mute', ['KC_AUDIO_MUTE']],
    [0xa9, 'KC_VOLU', 'Vol +', ['KC_AUDIO_VOL_UP']],
    [0xaa, 'KC_VOLD', 'Vol -', ['KC_AUDIO_VOL_DOWN']],
    [0xab, 'KC_MNXT', 'Next', ['KC_MEDIA_NEXT_TRACK']],
    [0xac, 'KC_MPRV', 'Prev', ['KC_MEDIA_PREV_TRACK']],
    [0xad, 'KC_MSTP', 'Stop', ['KC_MEDIA_STOP']],
    [0xae, 'KC_MPLY', 'Play', ['KC_MEDIA_PLAY_PAUSE']],
    [0xb2, 'KC_CALC', 'Calc', ['KC_CALCULATOR']],
    [0xb4, 'KC_WSCH', 'W Srch'],
    [0xb6, 'KC_WBAK', 'W Back'],
    [0xb7, 'KC_WFWD', 'W Fwd'],
    [0xb9, 'KC_WREF', 'W Ref'],
    [0xbd, 'KC_BRIU', 'Bri +', ['KC_BRIGHTNESS_UP']],
    [0xbe, 'KC_BRID', 'Bri -', ['KC_BRIGHTNESS_DOWN']],
  ].forEach(([c, n, l, a]) => add(c, n, l, 'media', a));

  // マウス (MOUSEKEY_ENABLE が必要)
  [
    [0xcd, 'MS_UP', 'Ms ↑', ['KC_MS_U', 'KC_MS_UP']],
    [0xce, 'MS_DOWN', 'Ms ↓', ['KC_MS_D', 'KC_MS_DOWN']],
    [0xcf, 'MS_LEFT', 'Ms ←', ['KC_MS_L', 'KC_MS_LEFT']],
    [0xd0, 'MS_RGHT', 'Ms →', ['KC_MS_R', 'KC_MS_RIGHT']],
    [0xd1, 'MS_BTN1', 'Click\n1', ['KC_BTN1']],
    [0xd2, 'MS_BTN2', 'Click\n2', ['KC_BTN2']],
    [0xd3, 'MS_BTN3', 'Click\n3', ['KC_BTN3']],
    [0xd9, 'MS_WHLU', 'Wh ↑', ['KC_WH_U']],
    [0xda, 'MS_WHLD', 'Wh ↓', ['KC_WH_D']],
    [0xdb, 'MS_WHLL', 'Wh ←', ['KC_WH_L']],
    [0xdc, 'MS_WHLR', 'Wh →', ['KC_WH_R']],
  ].forEach(([c, n, l, a]) => add(c, n, l, 'mouse', a));

  // 修飾キー
  [
    [0xe0, 'KC_LCTL', 'L Ctrl', ['KC_LEFT_CTRL']],
    [0xe1, 'KC_LSFT', 'L Shift', ['KC_LEFT_SHIFT']],
    [0xe2, 'KC_LALT', 'L Alt', ['KC_LEFT_ALT', 'KC_LOPT']],
    [0xe3, 'KC_LGUI', 'L GUI', ['KC_LEFT_GUI', 'KC_LCMD', 'KC_LWIN']],
    [0xe4, 'KC_RCTL', 'R Ctrl', ['KC_RIGHT_CTRL']],
    [0xe5, 'KC_RSFT', 'R Shift', ['KC_RIGHT_SHIFT']],
    [0xe6, 'KC_RALT', 'R Alt', ['KC_RIGHT_ALT', 'KC_ROPT', 'KC_ALGR']],
    [0xe7, 'KC_RGUI', 'R GUI', ['KC_RIGHT_GUI', 'KC_RCMD', 'KC_RWIN']],
  ].forEach(([c, n, l, a]) => add(c, n, l, 'mod', a));

  // Shift 付き記号（US配列）: LSFT(kc) = 0x0200 | kc
  [
    ['KC_TILD', 0x35, '~'], ['KC_EXLM', 0x1e, '!'], ['KC_AT', 0x1f, '@'],
    ['KC_HASH', 0x20, '#'], ['KC_DLR', 0x21, '$'], ['KC_PERC', 0x22, '%'],
    ['KC_CIRC', 0x23, '^'], ['KC_AMPR', 0x24, '&'], ['KC_ASTR', 0x25, '*'],
    ['KC_LPRN', 0x26, '('], ['KC_RPRN', 0x27, ')'], ['KC_UNDS', 0x2d, '_'],
    ['KC_PLUS', 0x2e, '+'], ['KC_LCBR', 0x2f, '{'], ['KC_RCBR', 0x30, '}'],
    ['KC_PIPE', 0x31, '|'], ['KC_COLN', 0x33, ':'], ['KC_DQUO', 0x34, '"'],
    ['KC_LABK', 0x36, '<'], ['KC_RABK', 0x37, '>'], ['KC_QUES', 0x38, '?'],
  ].forEach(([n, base, l]) => add(0x0200 | base, n, l, 'shifted'));

  // 特殊
  [
    [0x7c00, 'QK_BOOT', 'Boot\nloader', ['QK_BOOTLOADER', 'RESET']],
    [0x7c01, 'QK_RBT', 'Reboot', ['QK_REBOOT']],
    [0x7c03, 'EE_CLR', 'EEPROM\nClear', ['QK_CLEAR_EEPROM']],
    [0x7c16, 'QK_GESC', 'Esc `', ['KC_GESC', 'QK_GRAVE_ESCAPE']],
    [0x7c1a, 'SC_LSPO', 'LSft (', ['KC_LSPO']],
    [0x7c1b, 'SC_RSPC', 'RSft )', ['KC_RSPC']],
    [0x7c73, 'CW_TOGG', 'Caps\nWord', ['QK_CAPS_WORD_TOGGLE']],
    [0x7c79, 'QK_REP', 'Repeat', ['QK_REPEAT_KEY']],
  ].forEach(([c, n, l, a]) => add(c, n, l, 'special', a));

  // ---- 修飾ビット (5bit: bit4 = 右側) ----
  const MODS = {
    MOD_LCTL: 0x01, MOD_LSFT: 0x02, MOD_LALT: 0x04, MOD_LGUI: 0x08,
    MOD_RCTL: 0x11, MOD_RSFT: 0x12, MOD_RALT: 0x14, MOD_RGUI: 0x18,
    MOD_MEH: 0x07, MOD_HYPR: 0x0f,
  };
  // Mod-Tap の別名: XXX_T(kc)
  const MT_ALIAS = {
    LCTL_T: 0x01, CTL_T: 0x01, LSFT_T: 0x02, SFT_T: 0x02,
    LALT_T: 0x04, ALT_T: 0x04, LOPT_T: 0x04, OPT_T: 0x04,
    LGUI_T: 0x08, GUI_T: 0x08, LCMD_T: 0x08, CMD_T: 0x08, LWIN_T: 0x08, WIN_T: 0x08,
    RCTL_T: 0x11, RSFT_T: 0x12, RALT_T: 0x14, ROPT_T: 0x14, ALGR_T: 0x14,
    RGUI_T: 0x18, RCMD_T: 0x18, RWIN_T: 0x18,
    C_S_T: 0x03, LCS_T: 0x03, LCA_T: 0x05, LSA_T: 0x06, MEH_T: 0x07,
    LSG_T: 0x0a, LAG_T: 0x0c, LCAG_T: 0x0d, HYPR_T: 0x0f, ALL_T: 0x0f,
  };
  const MT_NAME = { 0x01: 'LCTL_T', 0x02: 'LSFT_T', 0x04: 'LALT_T', 0x08: 'LGUI_T',
    0x11: 'RCTL_T', 0x12: 'RSFT_T', 0x14: 'RALT_T', 0x18: 'RGUI_T',
    0x03: 'C_S_T', 0x07: 'MEH_T', 0x0f: 'HYPR_T' };
  // 修飾+キー: LCTL(kc) など
  const WRAP = {
    LCTL: 0x01, C: 0x01, LSFT: 0x02, S: 0x02, LALT: 0x04, A: 0x04, LOPT: 0x04,
    LGUI: 0x08, G: 0x08, LCMD: 0x08, LWIN: 0x08,
    RCTL: 0x11, RSFT: 0x12, RALT: 0x14, ALGR: 0x14, ROPT: 0x14,
    RGUI: 0x18, RCMD: 0x18, RWIN: 0x18, MEH: 0x07, HYPR: 0x0f,
  };
  // レイヤー系 (QK_TO 0x5200 ...)
  const LAYER_FN = { TO: 0x5200, MO: 0x5220, DF: 0x5240, TG: 0x5260, OSL: 0x5280, TT: 0x52c0, PDF: 0x52e0 };
  const LAYER_FN_DESC = {
    MO: '押している間だけ', TG: '押すたびにON/OFF', TO: 'そのレイヤーへ移動',
    TT: 'ホールドでMO / 連打でTG', OSL: '次の1打だけ', DF: '基本レイヤーを変更',
  };

  const MOD_BITS = ['CTL', 'SFT', 'ALT', 'GUI'];
  const MOD_WORDS = ['Ctrl', 'Shift', 'Alt', 'GUI'];

  function modsExpr(m) {
    const side = m & 0x10 ? 'R' : 'L';
    const parts = MOD_BITS.filter((_, i) => m & (1 << i)).map(b => `MOD_${side}${b}`);
    return parts.length ? parts.join(' | ') : '0';
  }
  function modsLabel(m) {
    const bits = m & 0x0f;
    if (bits === 0x0f) return (m & 0x10 ? 'R ' : '') + 'Hyper';
    if (bits === 0x07) return (m & 0x10 ? 'R ' : '') + 'Meh';
    const words = MOD_WORDS.filter((_, i) => m & (1 << i));
    return (m & 0x10 ? 'R' : '') + words.join('+');
  }
  function modsShort(m) {
    const s = ['C', 'S', 'A', 'G'].filter((_, i) => m & (1 << i)).join('');
    return (m & 0x10 ? 'R' : '') + s;
  }
  function wrapExpr(m, inner) {
    const side = m & 0x10 ? 'R' : 'L';
    const names = { 1: 'CTL', 2: 'SFT', 4: 'ALT', 8: 'GUI' };
    let e = inner;
    for (const b of [8, 4, 2, 1]) if (m & b) e = `${side}${names[b]}(${e})`;
    return e;
  }

  const nameOf = k => (byCode.get(k) || {}).name || hex(k);
  const lbl = e => (lang === 'en' && e.labelEn ? e.labelEn : e.label);
  const labelOf = k => { const e = byCode.get(k); return e ? lbl(e) : hex(k); };
  const hex = n => '0x' + n.toString(16).toUpperCase().padStart(4, '0');

  /** 16bit キーコード → { expr, main, sub, kind } */
  function describe(code) {
    code &= 0xffff;
    const e = byCode.get(code);
    if (e) {
      const kind = code === 0 ? 'none' : code === 1 ? 'trns' : e.cat === 'mod' ? 'mod' : e.cat === 'special' ? 'special' : 'basic';
      return { expr: e.name, main: lbl(e), sub: '', kind };
    }
    const k = code & 0xff;
    if (code >= 0x0100 && code <= 0x1fff) {
      const m = (code >> 8) & 0x1f;
      return { expr: wrapExpr(m, nameOf(k)), main: labelOf(k), sub: modsShort(m) + ' +', kind: 'modded' };
    }
    if (code >= 0x2000 && code <= 0x3fff) {
      const m = (code >> 8) & 0x1f;
      const expr = MT_NAME[m] ? `${MT_NAME[m]}(${nameOf(k)})` : `MT(${modsExpr(m)}, ${nameOf(k)})`;
      return { expr, main: labelOf(k), sub: modsLabel(m), kind: 'modtap' };
    }
    if (code >= 0x4000 && code <= 0x4fff) {
      const l = (code >> 8) & 0x0f;
      return { expr: `LT(${l}, ${nameOf(k)})`, main: labelOf(k), sub: `L${l}`, kind: 'layertap' };
    }
    if (code >= 0x5000 && code <= 0x51ff) {
      const l = (code >> 5) & 0x0f, m = code & 0x1f;
      return { expr: `LM(${l}, ${modsExpr(m)})`, main: `LM ${l}`, sub: modsLabel(m), kind: 'layer' };
    }
    if (code >= 0x52a0 && code <= 0x52bf) {
      const m = code & 0x1f;
      return { expr: `OSM(${modsExpr(m)})`, main: 'OSM', sub: modsLabel(m), kind: 'mod' };
    }
    for (const [fn, base] of Object.entries(LAYER_FN)) {
      if (code >= base && code < base + 0x20) {
        const l = code - base;
        if (fn === 'MO') return { expr: `MO(${l})`, main: 'Fn', sub: `L${l}`, kind: 'layer' };
        return { expr: `${fn}(${l})`, main: `${fn} ${l}`, sub: '', kind: 'layer' };
      }
    }
    if (code >= 0x5700 && code <= 0x57ff) return { expr: `TD(${code & 0xff})`, main: `TD ${code & 0xff}`, sub: 'TapDance', kind: 'special' };
    if (code >= 0x7700 && code <= 0x777f) return { expr: `QK_MACRO_${code - 0x7700}`, main: `M${code - 0x7700}`, sub: 'Macro', kind: 'special' };
    if (code >= 0x7e00 && code <= 0x7e3f) return { expr: `QK_KB_${code - 0x7e00}`, main: `KB ${code - 0x7e00}`, sub: 'Custom', kind: 'special' };
    if (code >= 0x7e40 && code <= 0x7fff) return { expr: `QK_USER_${code - 0x7e40}`, main: `USER ${code - 0x7e40}`, sub: 'User', kind: 'special' };
    return { expr: hex(code), main: hex(code), sub: '', kind: 'unknown' };
  }

  /** QMK 表記 → 16bit キーコード（失敗時は Error を投げる） */
  function parse(str) {
    const src = String(str).trim();
    if (!src) throw new Error(tr('kc.empty', null, 'キーコードが空です'));
    const toks = [];
    const re = /\s*(0x[0-9a-fA-F]+|\d+|[A-Za-z_][A-Za-z0-9_]*|[(),|])/y;
    let pos = 0;
    while (pos < src.length) {
      re.lastIndex = pos;
      const m = re.exec(src);
      if (!m) {
        if (/^\s+$/.test(src.slice(pos))) break;
        throw new Error(tr('kc.badChar', { c: src.slice(pos).trim()[0] }, '解釈できない文字: "{c}"'));
      }
      toks.push(m[1]);
      pos = re.lastIndex;
    }
    let i = 0;
    const peek = () => toks[i];
    const next = () => toks[i++];
    const expect = tok => { if (next() !== tok) throw new Error(tr('kc.need', { t: tok }, '"{t}" が必要です')); };

    function value() {
      let v = atom();
      while (peek() === '|') { next(); v |= atom(); }
      return v;
    }
    function atom() {
      const t = next();
      if (t == null) throw new Error(tr('kc.eof', null, '式が途中で終わっています'));
      if (/^0x/i.test(t)) return parseInt(t, 16);
      if (/^\d+$/.test(t)) return parseInt(t, 10);
      const up = t.toUpperCase();
      if (peek() === '(') {
        next();
        const args = [];
        if (peek() !== ')') {
          args.push(value());
          while (peek() === ',') { next(); args.push(value()); }
        }
        expect(')');
        return call(up, args);
      }
      if (up in MODS) return MODS[up];
      if (byName.has(up)) return byName.get(up);
      if (byName.has('KC_' + up)) return byName.get('KC_' + up);
      let m;
      if ((m = /^QK_MACRO_(\d+)$/.exec(up))) return 0x7700 + Number(m[1]);
      if ((m = /^QK_KB_(\d+)$/.exec(up))) return 0x7e00 + Number(m[1]);
      if ((m = /^QK_USER_(\d+)$/.exec(up))) return 0x7e40 + Number(m[1]);
      throw new Error(tr('kc.unknown', { t }, '不明なキーコード: {t}'));
    }
    function argc(name, args, n) {
      if (args.length !== n) throw new Error(tr('kc.argc', { name, n }, '{name}() の引数は {n} 個です'));
    }
    function basic(name, kc) {
      if (kc > 0xff) throw new Error(tr('kc.basicOnly', { name }, '{name} のタップキーには基本キー（A〜Z、数字、Enter など）しか使えません'));
      return kc;
    }
    function call(name, args) {
      if (name in LAYER_FN) { argc(name, args, 1); return LAYER_FN[name] + (args[0] & 0x1f); }
      if (name === 'LT') { argc(name, args, 2); if (args[0] > 15) throw new Error(tr('kc.ltLayer', null, 'LT のレイヤーは 0〜15 です')); return 0x4000 | (args[0] << 8) | basic(name, args[1]); }
      if (name === 'MT') { argc(name, args, 2); return 0x2000 | ((args[0] & 0x1f) << 8) | basic(name, args[1]); }
      if (name in MT_ALIAS) { argc(name, args, 1); return 0x2000 | (MT_ALIAS[name] << 8) | basic(name, args[0]); }
      if (name in WRAP) {
        argc(name, args, 1);
        if (args[0] > 0x1fff) throw new Error(tr('kc.wrapBasic', { name }, '{name}() には基本キーを指定してください'));
        return args[0] | (WRAP[name] << 8);
      }
      if (name === 'OSM') { argc(name, args, 1); return 0x52a0 | (args[0] & 0x1f); }
      if (name === 'LM') { argc(name, args, 2); return 0x5000 | ((args[0] & 0x0f) << 5) | (args[1] & 0x1f); }
      if (name === 'TD') { argc(name, args, 1); return 0x5700 | (args[0] & 0xff); }
      if (name === 'MACRO') { argc(name, args, 1); return 0x7700 + (args[0] & 0x7f); }
      if (name === 'CUSTOM') { argc(name, args, 1); return 0x7e00 + (args[0] & 0x3f); }
      throw new Error(tr('kc.unknownFn', { name }, '不明な関数: {name}()'));
    }
    const v = value();
    if (i < toks.length) throw new Error(tr('kc.extra', { rest: toks.slice(i).join(' ') }, '余分な記述があります: {rest}'));
    if (v < 0 || v > 0xffff) throw new Error(tr('kc.range', null, 'キーコードの範囲外です'));
    return v;
  }

  function listByCat(cat) {
    return [...byCode.values()].filter(e => e.cat === cat);
  }

  return {
    describe, parse, listByCat, modsExpr, modsLabel, hex,
    setLang: l => { lang = l; },
    labelFor: e => lbl(e),
    LAYER_FN, LAYER_FN_DESC, MT_NAME, labelOf, nameOf,
    basicList: () => [...byCode.values()].filter(e => e.code <= 0xff && e.code > 1),
  };
})();

if (typeof module !== 'undefined') module.exports = KC;
