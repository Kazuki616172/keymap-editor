'use strict';
/*
 * Keyboard Layout Editor (KLE) 形式の配列データを解析する。
 * VIA 定義 JSON の layouts.keymap はこの形式で、各キーの左上ラベルが "行,列"（マトリクス位置）、
 * 右下ラベルが "オプション番号,選択肢"（レイアウトオプション）を表す。
 */
const KLE = (() => {
  // kle-serial と同じラベル位置の対応表（alignment ごと）
  const LABEL_MAP = [
    [0, 6, 2, 8, 9, 11, 3, 5, 1, 4, 7, 10],
    [1, 7, -1, -1, 9, 11, 4, -1, -1, -1, -1, 10],
    [3, -1, 5, -1, 9, 11, -1, -1, 4, -1, -1, 10],
    [4, -1, -1, -1, 9, 11, -1, -1, -1, -1, -1, 10],
    [0, 6, 2, 8, 10, -1, 3, 5, 1, 4, 7, -1],
    [1, 7, -1, -1, 10, -1, 4, -1, -1, -1, -1, -1],
    [3, -1, 5, -1, 10, -1, -1, -1, 4, -1, -1, -1],
    [4, -1, -1, -1, 10, -1, -1, -1, -1, -1, -1, -1],
  ];

  function parse(rows) {
    const keys = [];
    const cur = { x: 0, y: 0, w: 1, h: 1, r: 0, rx: 0, ry: 0, a: 4, decal: false };
    const cluster = { x: 0, y: 0 };
    let rowIndex = 0;

    for (const row of rows) {
      if (!Array.isArray(row)) continue; // 先頭のメタデータ
      for (const item of row) {
        if (typeof item === 'object' && item !== null) {
          if (item.r != null) cur.r = item.r;
          if (item.rx != null) { cur.rx = cluster.x = item.rx; cur.x = cluster.x; cur.y = cluster.y; }
          if (item.ry != null) { cur.ry = cluster.y = item.ry; cur.x = cluster.x; cur.y = cluster.y; }
          if (item.a != null) cur.a = item.a;
          if (item.x) cur.x += item.x;
          if (item.y) cur.y += item.y;
          if (item.w) cur.w = item.w;
          if (item.h) cur.h = item.h;
          if (item.d) cur.decal = true;
          continue;
        }
        // キー本体
        const raw = String(item).split('\n');
        const labels = new Array(12).fill('');
        raw.forEach((t, i) => {
          const p = (LABEL_MAP[cur.a] || LABEL_MAP[4])[i];
          if (p != null && p >= 0) labels[p] = t;
        });
        if (!cur.decal) {
          const mm = /^\s*(\d+)\s*,\s*(\d+)\s*$/.exec(labels[0]);
          const om = /^\s*(\d+)\s*,\s*(\d+)\s*$/.exec(labels[8]);
          if (mm) {
            keys.push({
              row: +mm[1], col: +mm[2],
              x: cur.x, y: cur.y, w: cur.w, h: cur.h,
              r: cur.r, rx: cur.rx, ry: cur.ry,
              option: om ? { g: +om[1], c: +om[2] } : null,
              line: rowIndex,
            });
          }
        }
        cur.x += cur.w;
        cur.w = 1; cur.h = 1; cur.decal = false;
      }
      cur.y += 1;
      cur.x = cur.rx;
      rowIndex++;
    }
    return keys;
  }

  /** レイアウトオプションの選択状態に応じて表示するキーを返す（選択肢の位置を既定位置に揃える） */
  function visibleKeys(keys, choices) {
    const origin = (g, c) => {
      const ks = keys.filter(k => k.option && k.option.g === g && k.option.c === c);
      if (!ks.length) return null;
      return { x: Math.min(...ks.map(k => k.x)), y: Math.min(...ks.map(k => k.y)) };
    };
    const shift = {};
    const out = [];
    for (const k of keys) {
      if (!k.option) { out.push(k); continue; }
      const want = choices[k.option.g] || 0;
      if (k.option.c !== want) continue;
      if (want === 0) { out.push(k); continue; }
      const id = k.option.g + ':' + want;
      if (!(id in shift)) {
        const a = origin(k.option.g, 0), b = origin(k.option.g, want);
        shift[id] = a && b && k.r === 0 ? { dx: a.x - b.x, dy: a.y - b.y } : { dx: 0, dy: 0 };
      }
      const s = shift[id];
      out.push({ ...k, x: k.x + s.dx, y: k.y + s.dy, rx: k.rx + s.dx, ry: k.ry + s.dy });
    }
    return out;
  }

  /** 回転を考慮した四隅の座標（単位: u） */
  function corners(k) {
    const pts = [[k.x, k.y], [k.x + k.w, k.y], [k.x, k.y + k.h], [k.x + k.w, k.y + k.h]];
    if (!k.r) return pts;
    const t = (k.r * Math.PI) / 180, c = Math.cos(t), s = Math.sin(t);
    return pts.map(([x, y]) => {
      const dx = x - k.rx, dy = y - k.ry;
      return [k.rx + dx * c - dy * s, k.ry + dx * s + dy * c];
    });
  }

  /** マトリクス行×列だけから仮のグリッド配列を作る（定義ファイルが無いとき用） */
  function grid(rows, cols) {
    const out = [];
    for (let r = 0; r < rows; r++) {
      const line = [];
      for (let c = 0; c < cols; c++) line.push(`${r},${c}`);
      out.push(line);
    }
    return out;
  }

  return { parse, visibleKeys, corners, grid };
})();

if (typeof module !== 'undefined') module.exports = KLE;
