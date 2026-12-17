'use strict';

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const U = 56; // 1u のピクセル数
const hex4 = n => '0x' + n.toString(16).toUpperCase().padStart(4, '0');
const IS_DESKTOP = !!(window.desktop && window.desktop.isDesktop);
const devKey = (vid, pid) => `${hex4(vid)}:${hex4(pid)}`;

const state = {
  dev: null,          // ViaDevice | MockDevice
  proto: 0,
  def: null,          // 配列定義 (VIA JSON)
  keys: [],           // KLE 解析結果
  rows: 0, cols: 0, layers: 0,
  layer: 0,
  keymap: null,       // Uint16Array [layer][row][col]
  sel: null,          // { row, col }
  options: {},        // レイアウトオプション選択
  tester: false,
  pressed: new Set(),
  tested: new Set(),
  tab: 'basic',
  vial: null,         // Vial ファームウェアなら { protocol, uid }
  defSource: '',      // 配列定義の入手元: 'vial' | 'saved' | 'demo'
};

/** キーコードの表示情報（配列定義に customKeycodes があれば、その名前を使う） */
function describe(code) {
  const ck = state.def && Array.isArray(state.def.customKeycodes) ? state.def.customKeycodes : null;
  if (ck && code >= 0x7e00 && code < 0x7e00 + ck.length) {
    const c = ck[code - 0x7e00] || {};
    return { expr: `QK_KB_${code - 0x7e00}`, main: c.shortName || c.name || `KB ${code - 0x7e00}`, sub: 'Custom', kind: 'special', title: c.title || c.name };
  }
  return KC.describe(code);
}

const idx = (l, r, c) => (l * state.rows + r) * state.cols + c;
const codeAt = (r, c, l = state.layer) => state.keymap[idx(l, r, c)];

/* ================= 共通 UI ================= */
let toastTimer;
function toast(msg, isError = false) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.toggle('error', isError);
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), isError ? 5000 : 1800);
}
function progress(p, text) {
  const el = $('#progress');
  if (p == null) { el.hidden = true; return; }
  el.hidden = false;
  $('#progressBar').style.width = Math.round(p * 100) + '%';
  $('#progressText').textContent = text || '';
}
function setStatus() {
  const d = state.dev;
  $('#statusDot').className = 'dot' + (d ? (d.isMock ? ' demo' : ' on') : '');
  $('#deviceName').textContent = d ? (state.def && state.def.name) || d.name : '未接続';
  $('#deviceMeta').textContent = d
    ? `${devKey(d.vendorId, d.productId)} ・ ${state.vial ? `Vial v${state.vial.protocol}` : `VIA v${state.proto}`}${state.defSource === 'vial' ? '（配列はキーボード内蔵）' : ''} ・ ${state.layers} レイヤー ・ マトリクス ${state.rows}×${state.cols}`
    : '';
  $('#welcome').hidden = !!(d && state.def);
  $('#editor').hidden = !(d && state.def);
}

/* ================= 接続・認識 ================= */
async function requestDevice() {
  if (!('hid' in navigator)) { toast('このブラウザは WebHID に未対応です（Chrome / Edge を使ってください）', true); return; }
  try {
    const list = await navigator.hid.requestDevice({ filters: [{ usagePage: VIA.USAGE_PAGE, usage: VIA.USAGE }] });
    if (list.length) await connect(new ViaDevice(list[0]));
  } catch (e) {
    toast('接続できませんでした: ' + e.message, true);
  }
}

async function connect(dev) {
  await disconnect(true);
  try {
    await dev.open();
    state.dev = dev;
    state.proto = await dev.getProtocolVersion();
    state.vial = await dev.getVialInfo();
    if (state.vial ? state.vial.protocol < 6 : (state.proto < 12 && !dev.isMock)) {
      toast(`${state.vial ? `Vial プロトコル v${state.vial.protocol}` : `VIA プロトコル v${state.proto}`} です。古いファームウェアはキーコード体系が異なるため表示が崩れる可能性があります`, true);
    }
    let def = null;
    if (dev.isMock) { def = DEMO_DEFINITION; state.defSource = 'demo'; }
    // Vial: キーボード自身が持っている配列定義を読み出す（初めて挿した機種でもそのまま表示できる）
    if (!def && state.vial) {
      try {
        progress(0, 'キーボードから配列定義を読み込み中…');
        def = validateDefinition(await dev.readVialDefinition(p => progress(p, 'キーボードから配列定義を読み込み中…')));
        state.defSource = 'vial';
      } catch (e) {
        console.error(e);
        toast('キーボード内の配列定義を読み込めませんでした: ' + e.message, true);
      } finally { progress(null); }
    }
    if (!def) { def = await findDefinition(dev.vendorId, dev.productId); if (def) state.defSource = 'saved'; }
    if (!def) { def = await askDefinition(dev); if (def) state.defSource = 'saved'; }
    if (!def) { await disconnect(); return; }
    await loadDefinition(def);
  } catch (e) {
    console.error(e);
    toast('キーボードとの通信に失敗しました: ' + e.message, true);
    await disconnect();
  }
}

async function disconnect(silent) {
  stopTester();
  if (state.dev) { try { await state.dev.close(); } catch (_) {} }
  closeUnlock(false);
  Object.assign(state, { dev: null, def: null, keymap: null, sel: null, layer: 0, keys: [], vial: null, defSource: '' });
  state.tested.clear();
  setStatus();
  if (!silent) toast('切断しました');
}

/** 保存済み → definitions/ フォルダ の順に配列定義を探す */
async function findDefinition(vid, pid) {
  const key = devKey(vid, pid);
  const saved = localStorage.getItem('kmdef:' + key);
  if (saved) { try { return JSON.parse(saved); } catch (_) {} }
  try {
    const index = await (await fetch('definitions/index.json', { cache: 'no-store' })).json();
    const file = index[key] || index[key.toLowerCase()];
    if (file) return await (await fetch('definitions/' + file, { cache: 'no-store' })).json();
  } catch (_) { /* file:// で開いた場合など */ }
  return null;
}

function validateDefinition(def) {
  if (!def || !def.matrix || !def.layouts || !Array.isArray(def.layouts.keymap)) {
    throw new Error('VIA 形式の定義ではありません（matrix / layouts.keymap が必要）');
  }
  const keys = KLE.parse(def.layouts.keymap);
  if (!keys.length) throw new Error('配列にキーが見つかりません（各キーのラベルが "行,列" になっているか確認してください）');
  return def;
}

function saveDefinition(def) {
  const d = state.dev;
  if (d && !d.isMock) localStorage.setItem('kmdef:' + devKey(d.vendorId, d.productId), JSON.stringify(def));
}

/** 定義ファイルの読み込みダイアログ（Promise で定義 or null を返す） */
function askDefinition(dev) {
  const dlg = $('#defDialog');
  $('#defDevice').textContent = `${dev.name}（VID:PID = ${devKey(dev.vendorId, dev.productId)}）`;
  return new Promise(resolve => {
    let done = false;
    const finish = def => {
      if (done) return;
      done = true;
      cleanup();
      if (dlg.open) dlg.close();
      resolve(def);
    };
    const useText = text => {
      try {
        const def = validateDefinition(JSON.parse(text));
        const vid = parseInt(def.vendorId, 16), pid = parseInt(def.productId, 16);
        if (def.vendorId && (vid !== dev.vendorId || pid !== dev.productId)) {
          if (!confirm(`この定義は ${def.vendorId}:${def.productId} 用で、接続中のキーボードと ID が違います。使いますか？`)) return;
        }
        saveDefinition(def);
        finish(def);
      } catch (e) { toast('読み込めませんでした: ' + e.message, true); }
    };
    const onPick = () => pickFile().then(t => t && useText(t));
    const drop = $('#defDrop');
    const onOver = e => { e.preventDefault(); drop.classList.add('over'); };
    const onLeave = () => drop.classList.remove('over');
    const onDrop = async e => {
      e.preventDefault(); onLeave();
      const f = e.dataTransfer.files[0];
      if (f) useText(await f.text());
    };
    const onGrid = () => {
      const rows = +$('#gridRows').value, cols = +$('#gridCols').value;
      if (!(rows > 0 && cols > 0)) return;
      const def = {
        name: `${dev.name}（グリッド表示）`,
        vendorId: hex4(dev.vendorId), productId: hex4(dev.productId),
        matrix: { rows, cols }, layouts: { keymap: KLE.grid(rows, cols) },
      };
      saveDefinition(def);
      finish(def);
    };
    const onClose = () => finish(null);
    $('#defPick').addEventListener('click', onPick);
    drop.addEventListener('dragover', onOver);
    drop.addEventListener('dragleave', onLeave);
    drop.addEventListener('drop', onDrop);
    $('#gridMake').addEventListener('click', onGrid);
    dlg.addEventListener('close', onClose);
    function cleanup() {
      $('#defPick').removeEventListener('click', onPick);
      drop.removeEventListener('dragover', onOver);
      drop.removeEventListener('dragleave', onLeave);
      drop.removeEventListener('drop', onDrop);
      $('#gridMake').removeEventListener('click', onGrid);
      dlg.removeEventListener('close', onClose);
    }
    dlg.showModal();
  });
}

async function loadDefinition(def) {
  state.def = def;
  state.rows = def.matrix.rows;
  state.cols = def.matrix.cols;
  state.keys = KLE.parse(def.layouts.keymap);
  state.layers = await state.dev.getLayerCount();
  state.layer = Math.min(state.layer, state.layers - 1);
  const optKey = 'kmopt:' + devKey(state.dev.vendorId, state.dev.productId);
  state.options = JSON.parse(localStorage.getItem(optKey) || '{}');
  progress(0, 'キーマップを読み込み中…');
  try {
    state.keymap = await state.dev.readKeymap(state.layers, state.rows, state.cols, p => progress(p, 'キーマップを読み込み中…'));
  } finally { progress(null); }
  state.sel = null;
  setStatus();
  renderAll();
  toast(state.defSource === 'vial'
    ? `${def.name || state.dev.name} を認識しました（配列はキーボードから読み込み）`
    : `${def.name || state.dev.name} を認識しました`);
}

/* ================= 描画 ================= */
function renderAll() {
  renderLayerTabs();
  renderLayoutOptions();
  renderKeyboard();
  renderInspector();
  renderPalette();
}

function renderLayerTabs() {
  const el = $('#layerTabs');
  el.innerHTML = '';
  for (let l = 0; l < state.layers; l++) {
    const b = document.createElement('button');
    b.textContent = `Layer ${l}`;
    b.className = l === state.layer ? 'active' : '';
    b.onclick = () => { state.layer = l; renderLayerTabs(); renderKeyboard(); renderInspector(); };
    el.appendChild(b);
  }
}

function renderLayoutOptions() {
  const el = $('#layoutOptions');
  el.innerHTML = '';
  const labels = (state.def.layouts && state.def.layouts.labels) || [];
  labels.forEach((lab, g) => {
    const label = document.createElement('label');
    if (Array.isArray(lab)) {
      const [name, ...choices] = lab;
      label.append(name + ' ');
      const sel = document.createElement('select');
      choices.forEach((c, i) => sel.add(new Option(c, i)));
      sel.value = state.options[g] || 0;
      sel.onchange = () => setOption(g, +sel.value);
      label.append(sel);
    } else {
      const cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.checked = !!state.options[g];
      cb.onchange = () => setOption(g, cb.checked ? 1 : 0);
      label.append(cb, ' ' + lab);
    }
    el.appendChild(label);
  });
}
function setOption(g, v) {
  state.options[g] = v;
  localStorage.setItem('kmopt:' + devKey(state.dev.vendorId, state.dev.productId), JSON.stringify(state.options));
  renderKeyboard();
}

function visibleKeys() {
  return KLE.visibleKeys(state.keys, state.options)
    .filter(k => k.row < state.rows && k.col < state.cols);
}

function renderKeyboard() {
  const kb = $('#kb');
  kb.innerHTML = '';
  const keys = visibleKeys();
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const k of keys) for (const [x, y] of KLE.corners(k)) {
    minX = Math.min(minX, x); minY = Math.min(minY, y); maxX = Math.max(maxX, x); maxY = Math.max(maxY, y);
  }
  kb.style.width = (maxX - minX) * U + 'px';
  kb.style.height = (maxY - minY) * U + 'px';

  for (const k of keys) {
    const code = codeAt(k.row, k.col);
    const d = describe(code);
    const el = document.createElement('div');
    const pos = `${k.row},${k.col}`;
    el.className = `key k-${d.kind}`;
    if (state.sel && state.sel.row === k.row && state.sel.col === k.col) el.classList.add('selected');
    if (state.pressed.has(pos)) el.classList.add('pressed');
    if (state.tester && state.tested.has(pos)) el.classList.add('tested');
    el.dataset.pos = pos;
    Object.assign(el.style, {
      left: (k.x - minX) * U + 'px', top: (k.y - minY) * U + 'px',
      width: k.w * U + 'px', height: k.h * U + 'px',
    });
    if (k.r) {
      el.style.transformOrigin = `${(k.rx - k.x) * U}px ${(k.ry - k.y) * U}px`;
      el.style.transform = `rotate(${k.r}deg)`;
    }
    const cap = document.createElement('div');
    cap.className = 'cap';
    const main = document.createElement('div');
    main.className = 'main';
    const len = Math.max(...d.main.split('\n').map(s => s.length));
    if (len > 7 * k.w) main.classList.add('tiny');
    else if (len > 4 * k.w) main.classList.add('small');
    main.textContent = d.main;
    cap.appendChild(main);
    if (d.sub) {
      const sub = document.createElement('div');
      sub.className = 'sub';
      sub.textContent = d.sub;
      cap.appendChild(sub);
    }
    el.title = `${d.expr}\n行 ${k.row} / 列 ${k.col}`;
    el.appendChild(cap);

    el.addEventListener('click', () => select(k.row, k.col));
    el.draggable = true;
    el.addEventListener('dragstart', e => {
      e.dataTransfer.setData('text/x-key', pos);
      e.dataTransfer.effectAllowed = 'move';
    });
    el.addEventListener('dragover', e => { e.preventDefault(); el.classList.add('drop-over'); });
    el.addEventListener('dragleave', () => el.classList.remove('drop-over'));
    el.addEventListener('drop', e => {
      e.preventDefault();
      el.classList.remove('drop-over');
      const kc = e.dataTransfer.getData('text/x-kc');
      const from = e.dataTransfer.getData('text/x-key');
      if (kc !== '') { select(k.row, k.col); assign(k.row, k.col, +kc, { advance: false }); }
      else if (from && from !== pos) {
        const [fr, fc] = from.split(',').map(Number);
        swap(fr, fc, k.row, k.col);
      }
    });
    kb.appendChild(el);
  }
}

function select(row, col) {
  state.sel = row == null ? null : { row, col };
  $$('.key.selected').forEach(e => e.classList.remove('selected'));
  if (state.sel) { const el = $(`.key[data-pos="${row},${col}"]`); el && el.classList.add('selected'); }
  renderInspector();
  syncBuilderFromSelection();
}

function selectNext() {
  if (!state.sel) return;
  const keys = visibleKeys().slice().sort((a, b) => (a.line - b.line) || (a.x - b.x));
  const i = keys.findIndex(k => k.row === state.sel.row && k.col === state.sel.col);
  const n = keys[i + 1];
  if (n) select(n.row, n.col);
}

function renderInspector() {
  const has = !!state.sel;
  ['#inspExpr', '#inspApply', '#inspTrns', '#inspNone'].forEach(s => { $(s).disabled = !has; });
  const input = $('#inspExpr');
  input.classList.remove('error');
  $('#inspHint').classList.remove('error');
  $('#inspHint').textContent = 'キーを別のキーへドラッグすると入れ替えられます。Delete キーで無効化、Esc で選択解除。';
  if (!has) { $('#inspPos').textContent = 'キーをクリックして選択'; input.value = ''; return; }
  const code = codeAt(state.sel.row, state.sel.col);
  $('#inspPos').innerHTML = `Layer ${state.layer} ・ 行 ${state.sel.row} / 列 ${state.sel.col}<br><b>${escapeHtml(describe(code).main.replace('\n', ' ') || '(なし)')}</b> <span class="muted">${hex4(code)}</span>`;
  input.value = describe(code).expr;
}
const escapeHtml = s => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

/* ================= 書き込み ================= */
async function assign(row, col, code, { advance = true } = {}) {
  if (!state.dev) return;
  if (code === QK_BOOT && !(await ensureUnlocked('QK_BOOT（ブートローダー）キーを割り当てる'))) return;
  const i = idx(state.layer, row, col);
  const old = state.keymap[i];
  state.keymap[i] = code;
  renderKeyboard();
  renderInspector();
  try {
    await state.dev.setKeycode(state.layer, row, col, code);
  } catch (e) {
    state.keymap[i] = old;
    renderKeyboard(); renderInspector();
    toast('書き込みに失敗しました: ' + e.message, true);
    return;
  }
  if (advance) selectNext();
}

async function swap(r1, c1, r2, c2) {
  const a = codeAt(r1, c1), b = codeAt(r2, c2);
  await assign(r1, c1, b, { advance: false });
  await assign(r2, c2, a, { advance: false });
  select(r2, c2);
  toast('キーを入れ替えました');
}

function applyExpr() {
  if (!state.sel) return;
  const input = $('#inspExpr');
  try {
    const code = KC.parse(input.value);
    assign(state.sel.row, state.sel.col, code, { advance: false });
  } catch (e) {
    input.classList.add('error');
    $('#inspHint').textContent = e.message;
    $('#inspHint').classList.add('error');
  }
}

/* ================= パレット ================= */
const TABS = [
  ['basic', '基本'], ['shifted', '記号'], ['fn', 'F・移動'], ['mod', '修飾キー'],
  ['layer', 'レイヤー'], ['builder', 'Mod-Tap / Layer-Tap'], ['jis', '日本語'],
  ['numpad', 'テンキー'], ['media', 'メディア・マウス'], ['special', '特殊'],
];

function paletteButton(code, opts = {}) {
  const d = describe(code);
  const b = document.createElement('button');
  b.className = 'pk k-' + d.kind;
  b.textContent = opts.label || d.main || '✕';
  if (opts.small || d.sub) { const s = document.createElement('small'); s.textContent = opts.small || d.sub; b.appendChild(s); }
  b.title = (opts.title || d.title ? (opts.title || d.title) + '\n' : '') + d.expr;
  b.draggable = true;
  b.addEventListener('dragstart', e => { e.dataTransfer.setData('text/x-kc', String(code)); e.dataTransfer.effectAllowed = 'copy'; });
  b.addEventListener('click', () => {
    if (!state.sel) { toast('先に画面上のキーをクリックして選択してください'); return; }
    assign(state.sel.row, state.sel.col, code);
  });
  return b;
}

function group(title, codes, opts) {
  const g = document.createElement('div');
  g.className = 'pal-group';
  if (title) { const h = document.createElement('h4'); h.textContent = title; g.appendChild(h); }
  const box = document.createElement('div');
  box.className = 'pal-keys';
  for (const c of codes) box.appendChild(typeof c === 'object' ? paletteButton(c.code, c) : paletteButton(c, opts));
  g.appendChild(box);
  return g;
}
const codesOf = cat => KC.listByCat(cat).map(e => e.code);

function renderPalette() {
  const tabs = $('#paletteTabs');
  tabs.innerHTML = '';
  for (const [id, name] of TABS) {
    const b = document.createElement('button');
    b.textContent = name;
    b.className = id === state.tab ? 'active' : '';
    b.onclick = () => { state.tab = id; renderPalette(); };
    tabs.appendChild(b);
  }
  const body = $('#paletteBody');
  body.innerHTML = '';
  const add = el => body.appendChild(el);
  switch (state.tab) {
    case 'basic': {
      const all = codesOf('basic');
      add(group('文字', all.filter(c => c >= 0x04 && c <= 0x1d)));
      add(group('数字', all.filter(c => c >= 0x1e && c <= 0x27)));
      add(group('記号・編集', all.filter(c => c >= 0x28)));
      add(group('特別', [{ code: 0x01, small: '透過' }, { code: 0x00, label: '✕', small: '無効' }]));
      break;
    }
    case 'shifted': add(group('Shift 付き記号（US 配列基準）', codesOf('shifted'))); break;
    case 'fn': {
      const fn = codesOf('fn');
      add(group('ファンクション', fn.filter(c => (c >= 0x3a && c <= 0x45) || (c >= 0x68 && c <= 0x73))));
      add(group('移動・編集', fn.filter(c => !((c >= 0x3a && c <= 0x45) || (c >= 0x68 && c <= 0x73)))));
      break;
    }
    case 'mod': {
      add(group('修飾キー', codesOf('mod')));
      add(group('ワンショット修飾（次の1打だけ有効）', [0x01, 0x02, 0x04, 0x08, 0x11, 0x12, 0x14, 0x18].map(m => 0x52a0 | m)));
      add(group('よく使う組み合わせ', ['LCTL(KC_C)', 'LCTL(KC_V)', 'LCTL(KC_X)', 'LCTL(KC_Z)', 'LCTL(KC_Y)', 'LGUI(KC_C)', 'LGUI(KC_V)', 'LALT(KC_TAB)', 'LCTL(LSFT(KC_TAB))', 'LCTL(KC_TAB)'].map(KC.parse)));
      break;
    }
    case 'layer': {
      for (const fn of ['MO', 'TG', 'TO', 'TT', 'OSL', 'DF']) {
        const codes = [];
        for (let l = 0; l < state.layers; l++) codes.push(KC.LAYER_FN[fn] + l);
        add(group(`${fn} — ${KC.LAYER_FN_DESC[fn]}`, codes));
      }
      const p = document.createElement('p');
      p.className = 'muted';
      p.textContent = '「長押しでレイヤー、タップで文字」にしたいときは「Mod-Tap / Layer-Tap」タブの Layer-Tap を使います。';
      add(p);
      break;
    }
    case 'builder': renderBuilder(body); break;
    case 'jis': add(group('日本語入力・JIS 配列', codesOf('jis'))); break;
    case 'numpad': add(group('テンキー', codesOf('numpad'))); break;
    case 'media': {
      add(group('メディア・システム', codesOf('media')));
      add(group('マウス（ファームウェアで MOUSEKEY_ENABLE が必要）', codesOf('mouse')));
      break;
    }
    case 'special': {
      add(group('特殊キー', codesOf('special')));
      add(group('VIA マクロ', Array.from({ length: 16 }, (_, i) => 0x7700 + i)));
      const ck = state.def && Array.isArray(state.def.customKeycodes) ? state.def.customKeycodes.length : 0;
      add(group(ck ? 'このキーボード独自のキー' : 'キーボード独自キー (QK_KB_n)', Array.from({ length: ck || 8 }, (_, i) => 0x7e00 + i)));
      break;
    }
  }
}

/* ---- Mod-Tap / Layer-Tap ビルダー ---- */
const builder = { mods: { ctl: false, sft: true, alt: false, gui: false }, right: false, tap: 0x04, layer: 1, wrapTap: 0x06 };

function buildMods() {
  const m = builder.mods;
  const bits = (m.ctl ? 1 : 0) | (m.sft ? 2 : 0) | (m.alt ? 4 : 0) | (m.gui ? 8 : 0);
  return bits ? bits | (builder.right ? 0x10 : 0) : 0;
}

function keySelect(value, onChange) {
  const sel = document.createElement('select');
  const groups = { basic: '基本', fn: 'F・移動', jis: '日本語', mod: '修飾', numpad: 'テンキー', media: 'メディア', mouse: 'マウス' };
  for (const [cat, name] of Object.entries(groups)) {
    const og = document.createElement('optgroup');
    og.label = name;
    for (const e of KC.listByCat(cat)) {
      if (e.code <= 1 || e.code > 0xff) continue;
      og.appendChild(new Option(`${e.label.replace('\n', ' ')}  (${e.name})`, e.code));
    }
    sel.appendChild(og);
  }
  sel.value = value;
  sel.onchange = () => onChange(+sel.value);
  return sel;
}

function renderBuilder(body) {
  const wrap = document.createElement('div');
  wrap.className = 'builder';
  const modRow = () => {
    const row = document.createElement('div');
    row.className = 'row';
    row.innerHTML = '<span>修飾</span>';
    for (const [k, name] of [['ctl', 'Ctrl'], ['sft', 'Shift'], ['alt', 'Alt'], ['gui', 'GUI / ⌘']]) {
      const l = document.createElement('label');
      l.className = 'chip';
      l.innerHTML = `<input type="checkbox" ${builder.mods[k] ? 'checked' : ''}><span>${name}</span>`;
      l.querySelector('input').onchange = e => { builder.mods[k] = e.target.checked; refresh(); };
      row.appendChild(l);
    }
    const side = document.createElement('label');
    side.className = 'chip';
    side.innerHTML = `<input type="checkbox" ${builder.right ? 'checked' : ''}><span>右側の修飾</span>`;
    side.querySelector('input').onchange = e => { builder.right = e.target.checked; refresh(); };
    row.appendChild(side);
    return row;
  };
  const tapRow = (label, key) => {
    const row = document.createElement('div');
    row.className = 'row';
    row.innerHTML = `<span>${label}</span>`;
    row.appendChild(keySelect(builder[key], v => { builder[key] = v; refresh(); }));
    row.querySelector('select').dataset.role = key;
    return row;
  };
  const applyRow = (getCode, previewId) => {
    const row = document.createElement('div');
    row.className = 'row';
    const btn = document.createElement('button');
    btn.className = 'primary';
    btn.textContent = '選択中のキーに適用';
    btn.onclick = () => {
      if (!state.sel) { toast('先に画面上のキーをクリックして選択してください'); return; }
      const c = getCode();
      if (c == null) { toast('修飾キーを1つ以上選んでください', true); return; }
      assign(state.sel.row, state.sel.col, c, { advance: false });
    };
    const pv = document.createElement('span');
    pv.className = 'preview';
    pv.id = previewId;
    row.append(btn, pv);
    // プレビューをドラッグしてキーにドロップすることもできる
    pv.draggable = true;
    pv.addEventListener('dragstart', e => { const c = getCode(); if (c != null) e.dataTransfer.setData('text/x-kc', String(c)); });
    return row;
  };

  const mtCode = () => { const m = buildMods(); return m ? 0x2000 | (m << 8) | builder.tap : null; };
  const ltCode = () => 0x4000 | (builder.layer << 8) | builder.tap;
  const wrapCode = () => { const m = buildMods(); return m ? (m << 8) | builder.wrapTap : null; };
  const osmCode = () => { const m = buildMods(); return m ? 0x52a0 | m : null; };

  // Mod-Tap
  const fsMt = document.createElement('fieldset');
  fsMt.innerHTML = '<legend>Mod-Tap <small>長押し＝修飾キー ／ タップ＝通常キー</small></legend>';
  fsMt.append(modRow(), tapRow('タップ', 'tap'), applyRow(mtCode, 'pvMt'));

  // Layer-Tap
  const fsLt = document.createElement('fieldset');
  fsLt.innerHTML = '<legend>Layer-Tap <small>長押し＝レイヤー切替 ／ タップ＝通常キー</small></legend>';
  const lrow = document.createElement('div');
  lrow.className = 'row';
  lrow.innerHTML = '<span>レイヤー</span>';
  const lsel = document.createElement('select');
  for (let l = 0; l < Math.min(16, state.layers); l++) lsel.add(new Option(`Layer ${l}`, l));
  lsel.value = Math.min(builder.layer, state.layers - 1);
  lsel.onchange = () => { builder.layer = +lsel.value; refresh(); };
  lrow.appendChild(lsel);
  fsLt.append(lrow, tapRow('タップ', 'tap'), applyRow(ltCode, 'pvLt'));

  // 修飾 + キー
  const fsWrap = document.createElement('fieldset');
  fsWrap.innerHTML = '<legend>修飾 + キー <small>1打で Ctrl+C などを送信（修飾は Mod-Tap 欄と共通）</small></legend>';
  fsWrap.append(tapRow('キー', 'wrapTap'), applyRow(wrapCode, 'pvWrap'));

  // One-Shot
  const fsOsm = document.createElement('fieldset');
  fsOsm.innerHTML = '<legend>One-Shot 修飾 <small>押して離すと次の1打だけ修飾（修飾は Mod-Tap 欄と共通）</small></legend>';
  fsOsm.append(applyRow(osmCode, 'pvOsm'));

  wrap.append(fsMt, fsLt, fsWrap, fsOsm);
  body.appendChild(wrap);
  const tip = document.createElement('p');
  tip.className = 'muted';
  tip.innerHTML = 'ヒント: キーを選択すると、そのキーの文字がタップキーに自動で入ります。長押し判定の時間はファームウェアの <code>TAPPING_TERM</code>（config.h）で決まります。';
  body.appendChild(tip);

  function refresh() {
    const show = (id, c) => { const el = document.getElementById(id); if (el) el.textContent = c == null ? '（修飾キーを選択）' : describe(c).expr; };
    show('pvMt', mtCode()); show('pvLt', ltCode()); show('pvWrap', wrapCode()); show('pvOsm', osmCode());
    $$('select[data-role="tap"]', body).forEach(s => { s.value = builder.tap; });
  }
  refresh();
}

/** 選択したキーの「元の文字」をビルダーのタップキーへ反映 */
function syncBuilderFromSelection() {
  if (!state.sel) return;
  const c = codeAt(state.sel.row, state.sel.col);
  let base = null;
  if (c >= 0x04 && c <= 0xff) base = c;
  else if (c >= 0x0100 && c <= 0x4fff) base = c & 0xff;
  if (base == null || base < 0x04) return;
  builder.tap = base;
  builder.wrapTap = base;
  if (state.tab === 'builder') renderPalette();
}

/* ================= Vial のロック解除 ================= */
/*
 * Vial は安全のため、QK_BOOT の割り当てとキーテスト（押したキーの読み取り）をロックしている。
 * 解除には、ファームウェアで決めたキー（VIAL_UNLOCK_COMBO）を数秒間押し続ける必要がある。
 */
const QK_BOOT = 0x7c00;
let unlockSession = null;

async function ensureUnlocked(why) {
  if (!state.vial || !state.dev) return true;
  let st;
  try { st = await state.dev.getUnlockStatus(); } catch (_) { return true; }
  if (st.unlocked) return true;
  return runUnlock(st.keys, why);
}

function runUnlock(keys, why) {
  if (unlockSession) return unlockSession.promise;
  const dlg = $('#unlockDialog');
  $('#unlockWhy').textContent = `${why}には、キーボードのロック解除が必要です。`;
  const names = keys.map(k => {
    const d = describe(codeAt(k.row, k.col, 0));
    return `${(d.main || '').replace('\n', ' ') || '(無)'}（行${k.row}/列${k.col}）`;
  });
  $('#unlockKeys').textContent = names.length ? names.join(' ＋ ') : '（ファームウェアで指定されたキー）';
  $('#unlockBar').style.width = '0%';
  $('#unlockState').textContent = '光っているキーを同時に押し続けてください…';
  for (const k of keys) { const el = $(`.key[data-pos="${k.row},${k.col}"]`); el && el.classList.add('unlock-key'); }
  if (state.layer !== 0 && keys.length) toast('ロック解除のキーは Layer 0 の位置で表示しています');

  let resolve;
  const promise = new Promise(r => { resolve = r; });
  unlockSession = { promise, resolve, active: true };
  dlg.show();
  (async () => {
    const s = unlockSession;
    try {
      await state.dev.unlockStart();
      let max = 0;
      while (s.active) {
        const st = await state.dev.unlockPoll();
        if (st.unlocked) { closeUnlock(true); toast('ロックを解除しました'); return; }
        max = Math.max(max, st.counter);
        if (max) $('#unlockBar').style.width = Math.round((1 - st.counter / max) * 100) + '%';
        if (max && st.counter < max) $('#unlockState').textContent = 'そのまま押し続けてください…';
        await sleep(100);
      }
    } catch (e) {
      if (s.active) { toast('ロック解除に失敗しました: ' + e.message, true); closeUnlock(false); }
    }
  })();
  return promise;
}

function closeUnlock(ok) {
  const s = unlockSession;
  if (!s) return;
  s.active = false;
  unlockSession = null;
  $$('.key.unlock-key').forEach(el => el.classList.remove('unlock-key'));
  const dlg = $('#unlockDialog');
  if (dlg.open) dlg.close();
  s.resolve(ok);
}

/* ================= キーテスト ================= */
let testerRunning = false;
async function startTester() {
  if (!state.dev || testerRunning) return;
  state.tester = true;
  testerRunning = true;
  if (state.dev.isMock) toast('デモでは PC のキーボードを押すと対応するキーが光ります');
  let failures = 0;
  while (state.tester && state.dev) {
    try {
      const list = await state.dev.getMatrixState(state.rows, state.cols);
      updatePressed(new Set(list));
      failures = 0;
    } catch (e) {
      if (++failures > 3) { toast('キーテストに対応していないファームウェアのようです: ' + e.message, true); break; }
    }
    await sleep(35);
  }
  testerRunning = false;
  state.tester = false;
  $('#chkTester').checked = false;
  updatePressed(new Set());
  renderKeyboard();
}
function stopTester() { state.tester = false; }
function updatePressed(set) {
  const changed = [...set].some(p => !state.pressed.has(p)) || [...state.pressed].some(p => !set.has(p));
  if (!changed) return;
  state.pressed = set;
  for (const p of set) state.tested.add(p);
  $$('.key').forEach(el => {
    el.classList.toggle('pressed', set.has(el.dataset.pos));
    el.classList.toggle('tested', state.tester && state.tested.has(el.dataset.pos));
  });
}

// デモ用: PC キーボードの押下を仮想マトリクスに反映
const DOM_TO_HID = (() => {
  const m = {};
  for (let i = 0; i < 26; i++) m['Key' + String.fromCharCode(65 + i)] = 0x04 + i;
  '1234567890'.split('').forEach((d, i) => { m['Digit' + d] = 0x1e + i; });
  Object.assign(m, {
    Enter: 0x28, Escape: 0x29, Backspace: 0x2a, Tab: 0x2b, Space: 0x2c, Minus: 0x2d, Equal: 0x2e,
    BracketLeft: 0x2f, BracketRight: 0x30, Backslash: 0x31, Semicolon: 0x33, Quote: 0x34, Backquote: 0x35,
    Comma: 0x36, Period: 0x37, Slash: 0x38, Delete: 0x4c, ArrowRight: 0x4f, ArrowLeft: 0x50, ArrowDown: 0x51, ArrowUp: 0x52,
    ControlLeft: 0xe0, ShiftLeft: 0xe1, AltLeft: 0xe2, MetaLeft: 0xe3, ControlRight: 0xe4, ShiftRight: 0xe5, AltRight: 0xe6, MetaRight: 0xe7,
    Lang1: 0x90, Lang2: 0x91, Convert: 0x8a, NonConvert: 0x8b, IntlRo: 0x87, IntlYen: 0x89,
  });
  return m;
})();
function demoKey(e, down) {
  const d = state.dev;
  if (!d || !d.isMock || !state.tester) return;
  const ae = document.activeElement;
  if (ae && (ae.tagName === 'SELECT' || ae.tagName === 'TEXTAREA' || (ae.tagName === 'INPUT' && ae.type !== 'checkbox'))) return;
  const hid = DOM_TO_HID[e.code];
  if (hid == null) return;
  e.preventDefault();
  for (const k of visibleKeys()) {
    const c = codeAt(k.row, k.col, 0);
    const base = c <= 0xff ? c : (c >= 0x2000 && c <= 0x4fff ? c & 0xff : -1);
    if (base === hid) { const p = `${k.row},${k.col}`; down ? d.held.add(p) : d.held.delete(p); }
  }
}

/* ================= 書き出し・読み込み ================= */
function pickFile() {
  return new Promise(resolve => {
    const fi = $('#fileInput');
    fi.value = '';
    fi.onchange = async () => resolve(fi.files[0] ? await fi.files[0].text() : null);
    fi.click();
  });
}
function download(name, text) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

function exportKeymap() {
  const layers = [];
  for (let l = 0; l < state.layers; l++) {
    const rows = [];
    for (let r = 0; r < state.rows; r++) {
      const row = [];
      for (let c = 0; c < state.cols; c++) row.push(describe(codeAt(r, c, l)).expr);
      rows.push(row);
    }
    layers.push(rows);
  }
  const data = {
    format: 'keymap-editor/1',
    name: state.def.name || state.dev.name,
    vendorId: hex4(state.dev.vendorId), productId: hex4(state.dev.productId),
    matrix: { rows: state.rows, cols: state.cols },
    layers,
  };
  const safe = (data.name || 'keymap').replace(/[^\w\-]+/g, '_');
  download(`${safe}-keymap.json`, JSON.stringify(data, null, 2));
}

async function importKeymap() {
  const text = await pickFile();
  if (!text) return;
  try {
    const data = JSON.parse(text);
    if (!Array.isArray(data.layers)) throw new Error('layers がありません');
    const codes = state.keymap.slice();
    data.layers.slice(0, state.layers).forEach((rows, l) => rows.slice(0, state.rows).forEach((row, r) => row.slice(0, state.cols).forEach((e, c) => {
      codes[idx(l, r, c)] = typeof e === 'number' ? e : KC.parse(e);
    })));
    if (!confirm('読み込んだキーマップをキーボードへ書き込みます。よろしいですか？')) return;
    if (codes.some((c, i) => c === QK_BOOT && state.keymap[i] !== QK_BOOT) && !(await ensureUnlocked('QK_BOOT を含むキーマップを書き込む'))) return;
    progress(0, '書き込み中…');
    await state.dev.writeKeymap(codes, p => progress(p, '書き込み中…'));
    state.keymap = codes;
    renderKeyboard(); renderInspector();
    toast('キーマップを書き込みました');
  } catch (e) {
    toast('読み込みに失敗しました: ' + e.message, true);
  } finally { progress(null); }
}

/** QMK の keymap.c 用テキスト（KLE のキー順 = 多くの場合 LAYOUT マクロの引数順） */
function exportKeymapC() {
  const keys = visibleKeys().slice().sort((a, b) => (a.line - b.line) || (a.x - b.x));
  const lines = [];
  lines.push('const uint16_t PROGMEM keymaps[][MATRIX_ROWS][MATRIX_COLS] = {');
  for (let l = 0; l < state.layers; l++) {
    lines.push(`    [${l}] = LAYOUT(`);
    let cur = null, buf = [];
    const flush = () => { if (buf.length) lines.push('        ' + buf.join(', ') + ','); buf = []; };
    for (const k of keys) {
      if (cur !== null && k.line !== cur) flush();
      cur = k.line;
      buf.push(describe(codeAt(k.row, k.col, l)).expr.replace(/^KC_TRNS$/, '_______').replace(/^KC_NO$/, 'XXXXXXX'));
    }
    flush();
    lines[lines.length - 1] = lines[lines.length - 1].replace(/,$/, '');
    lines.push(l === state.layers - 1 ? '    )' : '    ),');
  }
  lines.push('};');
  const text = lines.join('\n');
  navigator.clipboard.writeText(text).then(
    () => toast('keymap.c 形式でクリップボードにコピーしました'),
    () => { console.log(text); toast('コピーできませんでした（コンソールに出力しました）', true); },
  );
}

async function resetKeymap() {
  if (!confirm('キーマップをファームウェアの初期状態に戻します。よろしいですか？')) return;
  try {
    await state.dev.resetKeymap();
    state.keymap = await state.dev.readKeymap(state.layers, state.rows, state.cols);
    renderKeyboard(); renderInspector();
    toast('初期状態に戻しました');
  } catch (e) { toast('失敗しました: ' + e.message, true); }
}

/* ================= イベント ================= */
function bindUI() {
  $('#btnConnect').onclick = requestDevice;
  $('#btnDemo').onclick = $('#btnDemo2').onclick = () => connect(new MockDevice());
  $('#btnMenu').onclick = e => { e.stopPropagation(); $('#menuList').hidden = !$('#menuList').hidden; };
  document.addEventListener('click', () => { $('#menuList').hidden = true; });
  $('#menuList').addEventListener('click', async e => {
    const a = e.target.dataset.action;
    if (!a) return;
    $('#menuList').hidden = true;
    const needDev = ['export', 'import', 'exportC', 'reset', 'forgetDef', 'loadDef', 'disconnect'];
    if (needDev.includes(a) && !(state.dev && state.def)) { toast('キーボードが接続されていません'); return; }
    if (a === 'export') exportKeymap();
    if (a === 'import') importKeymap();
    if (a === 'exportC') exportKeymapC();
    if (a === 'reset') resetKeymap();
    if (a === 'disconnect') disconnect();
    if (a === 'forgetDef') {
      localStorage.removeItem('kmdef:' + devKey(state.dev.vendorId, state.dev.productId));
      toast('保存済みの配列定義を削除しました（次回接続時に再度読み込みます）');
    }
    if (a === 'loadDef') {
      const t = await pickFile();
      if (!t) return;
      try { const def = validateDefinition(JSON.parse(t)); saveDefinition(def); await loadDefinition(def); }
      catch (err) { toast('読み込めませんでした: ' + err.message, true); }
    }
  });

  $('#inspApply').onclick = applyExpr;
  $('#unlockCancel').onclick = () => closeUnlock(false);
  $('#inspExpr').addEventListener('keydown', e => { if (e.key === 'Enter') applyExpr(); e.stopPropagation(); });
  $('#inspTrns').onclick = () => state.sel && assign(state.sel.row, state.sel.col, 0x01, { advance: false });
  $('#inspNone').onclick = () => state.sel && assign(state.sel.row, state.sel.col, 0x00, { advance: false });

  $('#chkTester').onchange = async e => {
    if (e.target.checked) {
      if (!(await ensureUnlocked('キーテストを使う'))) { e.target.checked = false; return; }
      state.tested.clear(); startTester();
    }
    else stopTester();
  };

  document.addEventListener('keydown', e => {
    demoKey(e, true);
    if (state.tester) return;
    if (/INPUT|SELECT|TEXTAREA/.test(e.target.tagName)) return;
    if (e.key === 'Escape') select(null);
    if ((e.key === 'Delete' || e.key === 'Backspace') && state.sel) { e.preventDefault(); assign(state.sel.row, state.sel.col, 0x00, { advance: false }); }
  });
  document.addEventListener('keyup', e => demoKey(e, false));

  // 自動認識: 一度許可したキーボードは、挿すだけで接続
  if ('hid' in navigator) {
    navigator.hid.addEventListener('connect', e => {
      if (VIA.isViaDevice(e.device) && (!state.dev || state.dev.isMock)) {
        toast(`${e.device.productName} が接続されました`);
        connect(new ViaDevice(e.device));
      }
    });
    navigator.hid.addEventListener('disconnect', e => {
      if (state.dev && !state.dev.isMock && state.dev.hid === e.device) {
        disconnect(true);
        toast(`${e.device.productName} が取り外されました`);
      }
    });
    $('#hidSupport').textContent = IS_DESKTOP
      ? '※ キーボードを挿すと自動で認識します。認識しないときは「キーボードを接続」を押してください。'
      : '※ 初回だけブラウザの許可が必要です。許可したキーボードは次回から挿すだけで自動認識されます。';
    if (IS_DESKTOP) $('#stepConnect').innerHTML = 'キーボードを挿すと自動で認識されます（複数あるときは「キーボードを接続」から選択）';
  } else {
    $('#hidSupport').innerHTML = '⚠ このブラウザは WebHID に対応していません。<b>Chrome / Edge（PC版）</b>で開いてください。デモは利用できます。';
    $('#btnConnect').disabled = true;
  }
}

async function autoConnect() {
  if (!('hid' in navigator)) return;
  const devices = (await navigator.hid.getDevices()).filter(VIA.isViaDevice);
  if (devices.length) await connect(new ViaDevice(devices[0]));
}

bindUI();
setStatus();
autoConnect();
