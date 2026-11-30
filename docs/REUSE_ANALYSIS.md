# 既存部品の再利用分析（ROI Simulator → Executive Impact）

## 調査した既存アプリ

- 場所：`Desktop\roi-simulator\`（GitHub `akaitaka0126/roi-simulator`・公開中 v1.0.1）
- 構成：`index.html`・`css/app.css`・`js/calc.js`（計算）・`js/format.js`（整形・コピー文）・`js/app.js`（画面）・`sw.js`・`manifest.webmanifest`・`tools/serve.py`・`tests/`
- 調査時点で未コミットの変更なし。**今回、既存アプリのファイルは 1 つも変更していない**（読むだけ）。

## 方針

既存アプリを変えずに済むよう、**共通ライブラリ化はせず、必要な部分を新しいアプリへ写して使う**ことにした。
両方を 1 つのライブラリに寄せると既存アプリの改修と再試験が要るため、今回は見送った（指示書 2.2「既存アプリを大規模にリファクタリングしない」）。

## 分類

分類：1 そのまま再利用／2 一部修正して再利用／3 共通部品化が望ましい／4 新規実装／5 再利用が不適切

| 部品 | 既存の場所 | 分類 | 新アプリでの扱い |
|---|---|---|---|
| スライドバー | `app.js` の入力部品・`app.css` | 2・3 | `ui.js` の `numberField()` に一般化（万円・%・共通設定の参照に対応） |
| 数値の直接入力 | `app.js` `onText` | 2・3 | 同上。% の 0〜100 制限と「0 より大きい」制限を追加 |
| スライダーと数値欄の同期 | `app.js` `setRange` `sliderMax` | 1・3 | そのまま写した（上限の自動拡張・刻み幅に丸めない） |
| 入力値の検証 | `calc.js` `sanitizeText` `parseNumber` `isValidValue` | 1・3 | `engine.js` にそのまま写した。項目ごとの決まりは `isValidFor()` を新規 |
| 数値・通貨の表示 | `format.js` `int` `man` `input` | 1・3 | `format.js` に写した。FTE・%・月・ROI・期待値の件数は新規 |
| 工数計算 | `calc.js` `compute` | 2 | `engine.js` の `m01()` と共通関数（`annualize` `minutesToHours`）に分解 |
| 人件費換算 | `calc.js` `compute` | 2・3 | `laborCost()` として共通関数化 |
| ROI 計算 | なし（既存は回収期間のみ） | 4 | `roiFirstYear()`（総費用基準・分母 0 は算出対象外）を新規 |
| 投資回収期間 | `calc.js` の判定 | 1・3 | `payback()` に写した（回収不可・初期投資なしの判定は同じ）。月表示を追加 |
| グラフ描画（横棒） | `app.js` `buildChart`・`format.js` `bars` | 2 | `ui.js` の `hbars()` に一般化（負の値を 0 の線から左へ描く） |
| グラフ（累積の縦棒） | なし | 4 | `ui.js` の `columns()` を新規（負の値は 0 の線より下） |
| クリップボード出力 | `app.js` `copyText` | 1・3 | `ui.js` にそのまま写した（成功時だけ完了表示） |
| コピー文 | `format.js` `report` | 2 | 画面と同じ整形関数から作る方式はそのまま。中身（企業名・試算日時・モジュール・内訳・注意事項）は新規 |
| LocalStorage | `app.js` `Store` | 2 | 方式（スキーマ版・壊れたら初期化）を写し、キーを `executive-impact.state` に変更。項目単位の検査は `sanitizeState()` を新規 |
| PWA 構成（manifest） | `manifest.webmanifest` | 2 | 名前・ID・アイコン・色を変更（start_url / scope は相対のまま＝公開先のフォルダで分かれる） |
| Service Worker | `sw.js` | 2 | 方式はそのまま。キャッシュ名の頭を `executive-impact-` に変更（自分の古い版だけ消す仕組みは既存と同じ） |
| 素の localhost で SW を登録しない仕組み | `app.js` `registerServiceWorker` | 1 | そのまま写した |
| スマートフォン向けレスポンシブ UI | `app.css` | 2 | パネル・カード（文字幅に応じた文字サイズ）を写し、色を明るい色調に変更。ホームのタイル・上のバー・表・警告は新規 |
| 手元サーバー | `tools/serve.py` | 2 | 番号（8967）と名前（executive-impact.localhost）だけ変えて写した |
| 実ブラウザ試験の仕組み | `tests/e2e.test.js` | 2 | Chrome の操作部分を写し、2 つのアプリを同じ住所に並べて試す形に拡張 |
| 背景・アイコン | `img/` `icons/` | 5 | 別製品として見分けられるよう、新しい背景（夕日の海）とアイコン（夕焼け色）にした |
| 画面全体（1 画面構成） | `index.html` `app.js` | 5 | 6 モジュール＋ダッシュボード＋設定の画面遷移が要るため、作り直した |

## 将来、他のアプリへ再利用できる資産

| 資産 | 場所 | 再利用の仕方 |
|---|---|---|
| Common Impact Engine | `js/engine.js` | 工数・人件費・FTE・回収期間・ROI・累積・シナリオ・集計の関数は、画面に依存せず Node でも動く |
| 数値欄＋スライダー部品 | `js/ui.js` `numberField()` | 項目の定義（単位・範囲・刻み・万円・%・共通設定の参照）を渡すだけで使える |
| 正負対応の横棒・縦棒グラフ | `js/ui.js` `hbars()` `columns()` | 外部ライブラリなしで負の値・0 を正しく描く |
| 画面とコピーを一致させる整形 | `js/format.js` | 画面のカードとコピー文を同じ関数から作る方式 |
| 二重計上の警告と確認欄 | `engine.js` `overlapWarnings()` `overlapSignature()` | 選択の組み合わせごとに確認を保存する方式 |
| 非干渉の PWA 構成 | `sw.js`・`manifest.webmanifest`・`tools/serve.py` | 同じドメインに複数のアプリを置いても干渉しない形 |
| 2 アプリ同時の実ブラウザ試験 | `tests/e2e.test.js` | 既存アプリと並べて、範囲・保存・キャッシュの非干渉を確かめる |

ROI Simulator 側も同じ部品へ寄せる（共通ライブラリ化）場合は、別の作業として、既存アプリの改修と再試験を行ってください。
