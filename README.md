# Arise-One Executive Impact Simulator（経営資源最適化シミュレーター）

経営者・管理職・事業責任者向けに、会議・定型業務・品質損失などに使われている経営資源を見える化し、業務改善やシステム導入の効果と投資効果を試算する PWA（ホーム画面に追加して使える Web アプリ）です。

- 製品名：Arise-One Executive Impact Simulator／短縮名：Executive Impact／Edition：Executive／内部の版番号 1.1.0（V1.0 に起動画面と Copyright 表記を追加・2026-12-01）
- 計算はすべて端末の中で行います。ログイン・外部 API・AI API・外部データベース・解析やトラッキングは使いません。入力内容は外部へ送りません。
- 一度開けば、オフラインでも使えます。対応端末は iPhone / Android / iPad / PC で、スマートフォンの縦画面を優先しています。
- 既存の **ROI Simulator（Standard Edition）とは別の独立した製品**です。既存アプリのファイルは一切変更していません。
- **公開 URL: https://akaitaka0126.github.io/executive-impact/** （GitHub `akaitaka0126/executive-impact`・2026-11-30 公開）

| 文書 | 内容 |
|---|---|
| この README | 概要・システム構成・起動・配備・ホーム画面への追加・更新 |
| [docs/CALC_SPEC.md](docs/CALC_SPEC.md) | 計算仕様書・共通計算エンジン（Common Impact Engine）の仕様・保存形式 |
| [docs/REUSE_ANALYSIS.md](docs/REUSE_ANALYSIS.md) | 既存 ROI Simulator の部品の再利用分析 |
| [docs/TEST_RESULTS.md](docs/TEST_RESULTS.md) | 試験仕様と実施結果・未確認事項・残存課題 |

---

## 1. 既存の ROI Simulator との関係（非干渉）

| 項目 | ROI Simulator（既存・Standard） | Executive Impact（新規・Executive） |
|---|---|---|
| 置き場所 | `Desktop\roi-simulator\` | `Desktop\executive-impact\` |
| 公開先（GitHub Pages の例） | `…github.io/roi-simulator/` | `…github.io/executive-impact/` |
| PWA の ID・start_url・scope | `/roi-simulator/` | `/executive-impact/` |
| Service Worker の適用範囲 | `/roi-simulator/` | `/executive-impact/` |
| キャッシュ名 | `roi-simulator-<版>` | `executive-impact-<版>` |
| 古いキャッシュの削除 | 自分の名前のものだけ | 自分の名前のものだけ |
| 端末内の保存（localStorage） | `roi-simulator.state` | `executive-impact.state` |
| アプリ名・アイコン | ROI Simulator・海の色のアイコン | Executive Impact・夕焼け色のアイコン |
| 手元で動かす番号 | 8957 | 8967（使用中なら止まる） |

同じ住所の下に 2 つを並べ、同じブラウザに両方を入れても互いに影響しないことを、実際の Chrome で確かめています（docs/TEST_RESULTS.md）。

## 2. 画面と機能

| ID | 画面 | 内容 |
|---|---|---|
| HOME | ホーム | 6 モジュールの入口（各モジュールの現在の年間効果つき）と設定の入口 |
| M01 | Basic ROI | 既存の投資対効果計算＋創出 FTE |
| M02 | Meeting Cost | 会議コストと削減効果（役職別の人数・単価） |
| M03 | Organizational Productivity | 6 種の定型業務の消費時間と削減目標（カテゴリーごとに有効・無効） |
| M04 | Cost of Poor Quality | ミス・手戻りの品質損失（人件費と直接損失を分けて算出） |
| M05 | Investment & Realistic ROI | 投資条件・効果実現率・シナリオ比較（手動試算とモジュール集計を切り替え） |
| M06 | Executive Dashboard | 選んだモジュールの統合結果・経済効果の内訳・5 年累積・シナリオ比較・二重計上の警告 |
| SET | Settings | 企業名・部門名・プロジェクト名・稼働日数・週数・年間実働時間・役職別単価・平均人件費・通貨 |

各画面の上のバーから、ホームとダッシュボード（ダッシュボードでは設定）へいつでも移れます。どの画面でも計算ボタンは無く、入力と同時に結果とグラフが変わります。

- **起動画面**：アプリを起動すると、紹介画像（`img/splash.webp`）を約 2 秒全画面で見せてから、フェードアウトしてトップ画面になります。縦横比は保ち、余白はダークネイビー（`#081b39`）です。画面内の移動や、同じセッション内の読み直し（裏からの復帰・版の更新）では出しません（印は `sessionStorage` の `executive-impact.splash`）。画面の組み立ては表示中に裏で済ませます。
- **Copyright**：全画面の最上段に `© 2026 Arise-One Inc. All Rights Reserved.`。`index.html` の 1 か所だけで管理しています（各画面には書かない）。

## 3. システム構成

```
index.html … 骨組み（起動画面・Copyright。画面の中身は js/app.js が組み立てる）
  ├ js/engine.js … Common Impact Engine（計算だけ。画面に依存しない・Node でも動く）
  ├ js/format.js … 表示の丸めと整形・コピー文（画面とコピーが同じ関数を使う）
  ├ js/ui.js     … 画面部品（数値欄＋スライダー・カード・横棒・縦棒・表・コピー）
  └ js/app.js    … 画面の組み立て・画面遷移（#/m01 など）・保存・Service Worker の登録
css/app.css … 見た目（明るい色調・夕日の海の背景・白いパネル・ネイビーの文字）
sw.js … Service Worker（版ごとのキャッシュ・キャッシュ優先）
manifest.webmanifest … アプリ名・アイコン・全画面表示
img/sunset-sea.webp … 背景（Koji 提供の夕日の海の写真）
img/splash.webp … 起動画面（Koji 提供の Executive Impact 紹介画像・加工なし）
icons/ … アプリアイコン（192 / 512 / maskable 512 / iOS 180 / favicon 32）
tools/serve.py … 手元で動かす確認用サーバー（Python 標準ライブラリのみ）
tools/make_assets.py … 背景とアイコンを作り直すスクリプト（Pillow）
tests/engine.test.js … 計算の試験（検収値・異常系）
tests/e2e.test.js … 実ブラウザ（Chrome）の試験（全画面・PWA・既存アプリとの非干渉）
docs/ … 計算仕様・再利用分析・試験結果・画面写真
```

データの流れ：入力 → `state`（内部値：金額は円、割合は 0〜1）→ `engine.evaluate()` → `format.view*()` → 画面のカードとグラフ／コピー文。

公開に必要なのは `index.html` `manifest.webmanifest` `sw.js` `css/` `js/` `img/` `icons/` だけです。

## 4. 使用技術・依存関係

| 区分 | 内容 |
|---|---|
| アプリ本体 | HTML / CSS / JavaScript・Web App Manifest・Service Worker・localStorage |
| 外部ライブラリ・フレームワーク | **なし**（CDN・Web フォント・グラフライブラリも使わない。グラフは HTML と CSS で描く） |
| 文字 | 端末の標準フォント |
| 開発時だけ使うもの | Node.js 22 以上（試験）・Google Chrome（実ブラウザ試験）・Python 3（手元サーバー）・Pillow（背景・アイコンを作り直すときだけ） |

---

## 5. 手元の PC で動かす

```powershell
python tools/serve.py
```

表示された http://executive-impact.localhost:8967/ を **Chrome か Edge** で開きます。

- 番号が使用中なら「別のソフトが使っています」と出て止まります。`python tools/serve.py 8970` のように番号を変えてください。
- `http://127.0.0.1:8967/` でも開けますが、その場合はオフライン機能が働きません（他のアプリと混ざらないための仕様）。

## 6. HTTPS 環境へ配備する（GitHub Pages の例）

> 2026-11-30 に Koji の承認を得て公開済み。以下は手順の記録です。

1. GitHub で新しいリポジトリ `executive-impact` を **Public** で作る（ROI Simulator とは別のリポジトリ）
2. このフォルダを push する
   ```powershell
   git remote add origin https://github.com/akaitaka0126/executive-impact.git
   ```
   ```powershell
   git push -u origin main
   ```
3. **Settings → Pages** で Source を **Deploy from a branch**、Branch を **main / (root)** にして **Save**
4. 1〜2 分後に `https://akaitaka0126.github.io/executive-impact/` で開けます（HTTPS は自動）

ROI Simulator（`/roi-simulator/`）と同じ `akaitaka0126.github.io` の下に並びますが、上の 1 章のとおり範囲と名前を分けているので干渉しません。

## 7. スマートフォンのホーム画面に追加する

**iPhone / iPad（Safari）**：公開 URL を開く → 下の共有ボタン（四角から矢印）→ **ホーム画面に追加** → **追加**

**Android（Chrome）**：公開 URL を開く → 右上の **⋮** → **ホーム画面に追加**（または **アプリをインストール**）→ **インストール**

**PC（Chrome / Edge）**：アドレス欄の右のインストールのアイコン → **インストール**

追加したら一度オンラインで開いてください。その後は機内モードでも使えます。ROI Simulator を入れている端末にも、別のアプリとして並んで入ります。

## 8. 更新するとき

1. `js/app.js` の `APP_VERSION` と `sw.js` の `VERSION` を**同じ値で**上げる（そろっていないと計算試験が失敗します）
2. 試験を流す（下の 9）
3. 公開先へ反映する
4. 利用者側：アプリを開くと裏で新しい版を取り込み、**自動で 1 回読み直して新しい版になります**。入力値は保持され、古い版のキャッシュは自動で消えます（ROI Simulator のキャッシュには触れません）。

## 9. 試験を流す

```powershell
node tests/engine.test.js
```

```powershell
node tests/e2e.test.js
```

- `e2e.test.js` は Chrome を画面なしで起動し、`ei-test.localhost:8968` の下に **このアプリと既存の ROI Simulator を並べて**操作します。既存アプリのフォルダは読むだけで変更しません（場所は環境変数 `ROI_DIR` で変えられます）。
- 結果は `docs/e2e-result.json`、画面写真とコピー文の実物は `docs/screenshots/` に出ます。
- 試験用のブラウザ設定が `.test-profile/` に残ります（git の対象外）。不要なら消してかまいません。

## 10. 注意点

- データは端末の中だけにあり、ブラウザのサイトデータ削除や機種変更で消えます。複数案件の保存・切り替えは初期リリースの対象外です。
- 初期値はすべて試算用の仮定値で、特定企業の実績値ではありません。
- 背景の写真は Koji から提供されたものです。公開前に、Web での利用・再配布ができる写真か確認してください。
- 起動画面の画像（Koji 提供）には人物が写っています。公開前に、画像の利用条件と、写っている人物の肖像の扱い（掲載の了承）を確認してください。
