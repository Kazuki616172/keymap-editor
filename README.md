# Keymap Editor

Pro Micro（ATmega32U4）などで作った QMK キーボードのキーマップを、画面上でマウス操作で書き換えるツールです。
**デスクトップアプリ版**（Windows / macOS / Linux）と、**ブラウザ版**（Chrome / Edge）の両方で動きます。中身のコードは共通です。

![画面](screenshot.png)

```
 ┌──────────── PC ────────────┐          ┌──── キーボード (Pro Micro) ────┐
 │  Keymap Editor (ブラウザ)   │  USB HID  │  QMK ファームウェア             │
 │   WebHID ── VIA プロトコル ─┼──────────┼─ Raw HID (0xFF60/0x61)         │
 │   配列定義 JSON で描画      │          │  キーマップは EEPROM に保存     │
 └────────────────────────────┘          └────────────────────────────────┘
```

## できること

| 機能 | 内容 |
|---|---|
| 自動認識 | USB に挿すだけで接続（デスクトップ版は許可操作も不要、ブラウザ版は初回のみ許可）。<br>**Vial** のキーボードは配列データをキーボード自身から読み込むので、初めて挿す機種でもすぐ表示。VIA のキーボードは VID/PID で機種を判別し、保存済みの配列を表示 |
| 配列表示 | VIA 形式の配列定義（KLE 形式）を描画。分割・回転した親指キー、レイアウトオプションにも対応 |
| マウスで編集 | ① キーをクリック → ② パレットのキーをクリック（選択はそのキーのまま。設定で「次のキーへ移す」も選べます）<br>パレットからキーへドラッグ＆ドロップ／キー同士をドラッグで入れ替え<br>選択中のキーは色・光・「選択中」ラベルで強調表示 |
| 長押し・タップ | 「長押し・タップ」タブで、**長押し**（なし／Ctrl・Shift などの修飾キー／Fn レイヤー）と**タップ**（すべての基本キー）を一覧ポップアップから選ぶだけで Mod-Tap（`LCTL_T(KC_A)`）・Layer-Tap（`LT(1, KC_SPC)`）を作成。検索もできます。修飾＋キー（`LCTL(KC_C)`）、One-Shot も同様 |
| Fn キー | 「基本」タブと「レイヤー・Fn」タブから Fn キー（`MO(n)`）を選択可能。ほかに TG/TO/TT/OSL/DF |
| 直接入力 | `LT(2, KC_ENT)` や `MT(MOD_LCTL | MOD_LSFT, KC_ESC)` のような QMK 表記で入力可能 |
| キーテスト | 押したキーが画面で光る（配線やマトリクスの確認用） |
| 保存 | キーマップの JSON 書き出し／読み込み、QMK `keymap.c` 形式でコピー |
| デモ | 実機なしで仮想キーボードを使って操作を試せる |
| 言語 | 日本語 / English（⚙ 設定から切り替え） |
| 背景 | 標準・かわいい・歯車・メカの 4 種類と、好きな画像（16:9 / 1920×1080 推奨。自動で切り抜き）から選択。画面の配色も背景に合わせて変わります |

変更はその場でキーボードの EEPROM に書き込まれ、抜き差ししても保持されます（書き込みボタンは不要）。

## デスクトップアプリ版（Electron）

### 使う

**ダウンロード**：[Releases ページ](https://github.com/Kazuki616172/keymap-editor/releases/latest) から、使う OS のファイルを取ってください（期限なしで置いてあります）。

| OS | ファイル | 使い方 |
|---|---|---|
| Windows | `Keymap Editor-Setup-x.y.z.exe` | インストーラー。スタートメニューに登録されます |
| Windows | `Keymap Editor-Portable-x.y.z.exe` | インストール不要。ダブルクリックで起動 |
| macOS | `Keymap Editor-x.y.z-arm64.dmg`（Apple シリコン）／ `...x.y.z.dmg`（Intel） | 開いてアプリケーションフォルダへドラッグ |
| Linux | `Keymap Editor-x.y.z.AppImage` | 実行権限を付けて起動（「ブラウザ版の起動方法」にある udev 設定も必要） |

- コード署名をしていないため、初回起動時に警告が出ます。
  - Windows：「Windows によって PC が保護されました」→「詳細情報」→「実行」
  - macOS：アプリを右クリック →「開く」（または「システム設定 → プライバシーとセキュリティ」で許可）
- ブラウザ版と違い、**キーボードを挿すだけで自動認識**します（許可ダイアログなし）。複数つないでいるときは「キーボードを接続」から選べます。

### 開発時に起動する

```bash
npm install
```

```bash
npm start
```

### 配布ファイルを作る

その OS 向けのファイルは、その OS 上で作るのが確実です。

```bash
npm run dist
```

`dist/` フォルダに出力されます。OS を指定するときは `npm run dist:win` / `dist:mac` / `dist:linux` を使います。

- Windows のインストーラー（Setup.exe）を Mac / Linux で作るには Wine が必要です（Portable.exe は不要）。
- macOS 版（.dmg）は Mac 上でしか作れません。

**3 OS 分をまとめて作る（GitHub Actions）**：`.github/workflows/build.yml` により、push するたびに Windows・macOS・Linux 版が自動でビルドされ、
実行結果ページの「Artifacts」からダウンロードできます（こちらは 90 日で消えます）。

**新しいバージョンを公開する**：`package.json` の `version` を上げて `main` に取り込んだあと、GitHub の「Releases」→「Draft a new release」で
`v1.2.0` のようなタグを付けて公開（Publish release）します。自動でビルドが走り、3 OS 分のファイルがその Release に添付されます（期限なし）。
Mac 版がビルド用マシンの混雑で止まったときは、Actions の実行結果から「Re-run failed jobs」でやり直すと、添付も行われます。

## ブラウザ版の起動方法

WebHID はセキュアな環境（`localhost` か `https`）でしか動かないため、ローカルサーバーで開きます。

```bash
cd keymap-editor
```

```bash
python3 -m http.server 8000
```

Chrome / Edge で `http://localhost:8000` を開き、「キーボードを接続」を押します。

- Firefox / Safari は WebHID 非対応です（デモは動きます）。
- **Linux** の場合は hidraw の権限が必要です。`/etc/udev/rules.d/99-keyboard.rules` に次の 1 行を書いてから再接続してください。

  ```
  KERNEL=="hidraw*", SUBSYSTEM=="hidraw", MODE="0660", TAG+="uaccess"
  ```

## キーボード側（ファームウェア）の準備

画面から書き換えるには、次のどちらかのファームウェアが必要です。

| | VIA（QMK 本家） | Vial（QMK の派生版） |
|---|---|---|
| キーマップの読み書き | ○ | ○ |
| 初めて挿す機種の配列表示 | 配列定義 JSON を一度読み込む必要あり | **キーボードから自動で読み込み（JSON 不要）** |
| QK_BOOT の割り当て・キーテスト | そのまま使える | ロック解除が必要（下記） |

どちらも、キーマップは EEPROM に置かれ、USB 経由で読み書きできるようになります。

### VIA の場合：既存のキーボード（Corne、Lily58 など）

多くの機種には `via` キーマップが用意されています。

```bash
qmk flash -kb crkbd/rev1 -km via
```

書き込み時は Pro Micro の RST を GND に 2 回素早く短絡してブートローダーに入れます。

### VIA の場合：自作（手配線など）のキーボード

1. `qmk new-keyboard` でキーボードを作成し、`keyboard.json` に `matrix_pins` や `layouts` を設定します。
2. `usb.vid` / `usb.pid` を機種ごとに固有の値にします（このツールはこの値で機種を見分けます）。
3. `keymaps/via/` を作り、次のファイルを置きます。

   `keymaps/via/rules.mk`
   ```make
   VIA_ENABLE = yes
   LTO_ENABLE = yes        # ATmega32U4 は容量が厳しいので最適化を有効に
   ```

   `keymaps/via/config.h`（任意）
   ```c
   #pragma once
   #define DYNAMIC_KEYMAP_LAYER_COUNT 4   // 画面で編集できるレイヤー数
   #define TAPPING_TERM 200               // Mod-Tap / Layer-Tap の長押し判定 (ms)
   ```

4. `qmk flash -kb <キーボード名> -km via` で書き込みます。

**ATmega32U4 の制約**: フラッシュ 32KB（Caterina ブートローダー使用時は実質 28KB）、EEPROM 1KB です。
容量が足りないときは `rules.mk` で `CONSOLE_ENABLE = no`、`COMMAND_ENABLE = no`、`MOUSEKEY_ENABLE = no`（マウスキー不要なら）などを指定してください。
EEPROM はキーマップに `レイヤー数 × 行 × 列 × 2` バイト使うので、レイヤー数を増やしすぎないよう注意します。

### Vial にする場合（おすすめ：配列が自動で表示される）

Vial は QMK の派生版で、配列定義 JSON を **圧縮してマイコンの中（プログラム領域）に入れておけます**。
このツールは接続時にまず Vial かどうかを確かめ、Vial ならその JSON を USB 経由で読み出して展開・表示します。

1. Vial 版の QMK を取得します。

   ```bash
   git clone https://github.com/vial-kb/vial-qmk
   ```

   ```bash
   cd vial-qmk && make git-submodule
   ```

2. Corne・Lily58 など多くの既存機種には `vial` キーマップがあるので、そのまま書き込めます。

   ```bash
   make crkbd/rev1:vial:flash
   ```

3. 自作キーボードの場合は `keyboards/<キーボード名>/keymaps/vial/` を作り、次のファイルを置きます。
   - `keymap.c`：初期キーマップ（`via` キーマップと同じ内容で可）
   - `vial.json`：配列定義（下の「配列定義について」と同じ形式。これがキーボードに内蔵されます）
   - `rules.mk`

     ```make
     VIA_ENABLE = yes
     VIAL_ENABLE = yes
     LTO_ENABLE = yes
     # ATmega32U4 に収めるため、使わない Vial 機能を切る
     QMK_SETTINGS = no
     TAP_DANCE_ENABLE = no
     COMBO_ENABLE = no
     KEY_OVERRIDE_ENABLE = no
     ```

   - `config.h`

     ```c
     #pragma once
     // 機種ごとに固有の ID（python3 util/vial_generate_keyboard_uid.py で生成した値を貼る）
     #define VIAL_KEYBOARD_UID {0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00}
     // ロック解除に使うキー（この例は 行0/列0 と 行0/列11 の同時押し）
     #define VIAL_UNLOCK_COMBO_ROWS { 0, 0 }
     #define VIAL_UNLOCK_COMBO_COLS { 0, 11 }
     ```

   - `make <キーボード名>:vial:flash` で書き込みます。

**ロック解除について**：Vial は安全のため、`QK_BOOT`（ブートローダー）キーの割り当てとキーテストをロックしています。
このツールでそれらを使おうとすると案内が出るので、画面でオレンジ色に光るキーを数秒間同時に押し続けてください。
ロックが不要なら `rules.mk` に `VIAL_INSECURE = yes` と書くと、最初から解除された状態になります。

**容量**：配列定義は xz 圧縮されて数百バイト〜1KB 程度になります（EEPROM ではなくフラッシュに入ります）。
それでも足りないときは、VIA の場合と同じく不要な機能（`MOUSEKEY_ENABLE` など）を切ってください。

## 配列定義（キーの並び）について

VIA のキーボードの場合、USB からわかるのは VID/PID とマトリクス上のキーコードだけで、**キーの物理的な並びはキーボードから取得できません**。
そこで VIA と同じ「配列定義 JSON」を使います。初めて接続した機種では読み込みダイアログが出ます。
（Vial のキーボードはこの JSON を内蔵しているので、この手順は不要です）

- VIA 対応の既存キーボード → 公開されている VIA 用 JSON（`the-via/keyboards` リポジトリなど）をそのまま読み込めます。
- 自作キーボード → [Keyboard Layout Editor](http://www.keyboard-layout-editor.com/) で配列を作り、各キーの左上ラベルに `行,列` を書いて Raw data を `layouts.keymap` に入れます。

```json
{
  "name": "My Keyboard",
  "vendorId": "0xFEED",
  "productId": "0x0001",
  "matrix": { "rows": 4, "cols": 12 },
  "layouts": {
    "keymap": [
      ["0,0", "0,1", "0,2", {"x": 1}, "0,3"],
      [{"w": 1.5}, "1,0", "1,1", "1,2"]
    ]
  }
}
```

一度読み込んだ定義はブラウザに保存され、次回からはキーボードを挿すだけで同じ配列が表示されます。
定義ファイルがまだ無い場合は「行×列のグリッドで仮表示」でとりあえず編集できます。
`definitions/` フォルダに置いて `index.json` に登録しておく方法もあります（`definitions/README.md` 参照）。

## ファイル構成

```
electron/main.js    デスクトップ版の本体（ウィンドウ作成、HID の許可、機器選択ダイアログ）
electron/preload.js デスクトップ版であることと、言語設定を本体に伝える
build/icon.png      アプリアイコン（build/icon.svg から作成）
package.json        Electron / electron-builder の設定
.github/workflows/  3 OS 分のビルド設定（GitHub Actions）
index.html          画面
css/style.css       見た目
js/i18n.js          画面の文言（日本語 / English）
js/keycodes.js      QMK キーコード表、QMK表記 ⇔ 16bit値 の変換（Mod-Tap 等のビット構造）
js/kle.js           KLE 形式の配列データ解析（回転・レイアウトオプション対応）
js/via.js           WebHID + VIA / Vial プロトコル通信、デモ用の仮想キーボード
js/vendor/          同梱ライブラリ（Vial の配列定義を展開する xz-decompress）
js/app.js           画面の描画と操作
definitions/        配列定義 JSON の置き場（任意）
assets/wallpapers/  背景画像（かわいい・歯車・メカ。1920×1080 の SVG）
```

### キーコードのビット構造（QMK 0.19 以降）

| 種類 | 範囲 | 構造 |
|---|---|---|
| 基本キー | `0x0000–0x00FF` | HID キーコード |
| 修飾＋キー `LCTL(kc)` | `0x0100–0x1FFF` | `mods(5bit) << 8 | kc` |
| Mod-Tap `MT(mods, kc)` | `0x2000–0x3FFF` | `0x2000 | mods << 8 | kc` |
| Layer-Tap `LT(l, kc)` | `0x4000–0x4FFF` | `0x4000 | layer << 8 | kc` |
| `TO / MO / DF / TG / OSL / OSM / TT` | `0x5200–0x52DF` | 各 32 個ずつ |

`mods` は下位 4bit が Ctrl / Shift / Alt / GUI、bit4 が「右側」です。

## 今後の拡張案

- タップダンス・コンボ・マクロ編集（VIA のマクロバッファ／Vial の拡張コマンド）
- Vial の QMK 設定（`TAPPING_TERM` など）を画面から変更
- 自動アップデート（electron-updater + GitHub Releases）
