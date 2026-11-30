/* 実ブラウザでの機能試験（Chrome をヘッドレスで起動し、DevTools Protocol で操作する）
 * 実行: node tests/e2e.test.js
 * 必要: Node 22 以上・Google Chrome。外部ライブラリは使わない。
 * GitHub Pages と同じ形にするため、1 つの住所の下に 2 つのアプリを並べて配信する:
 *   http://ei-test.localhost:8968/executive-impact/  … このアプリ
 *   http://ei-test.localhost:8968/roi-simulator/     … 既存の ROI Simulator（読むだけ・変更しない）
 * 既存アプリのフォルダは ROI_DIR（既定: ../roi-simulator）。無ければ非干渉の試験は飛ばす。
 */
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const { spawn, spawnSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const ROI_DIR = process.env.ROI_DIR || path.resolve(ROOT, '..', 'roi-simulator');
const PORT = 8968;
const DEBUG_PORT = 9351;
const ORIGIN = `http://ei-test.localhost:${PORT}`;
const APP = `${ORIGIN}/executive-impact/`;
const ROI = `${ORIGIN}/roi-simulator/`;
const BARE = `http://127.0.0.1:${PORT}/executive-impact/`;
const PROFILE = path.join(ROOT, '.test-profile');
const SHOTS = path.join(ROOT, 'docs', 'screenshots');
const CHROME = [process.env.CHROME_PATH, 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome'].filter(Boolean).find(p => fs.existsSync(p));
const VER = fs.readFileSync(path.join(ROOT, 'js', 'app.js'), 'utf8').match(/APP_VERSION = '([^']+)'/)[1];
const HAS_ROI = fs.existsSync(path.join(ROI_DIR, 'sw.js'));
const sleep = ms => new Promise(r => setTimeout(r, ms));

// ---------- 配信 ----------
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.webmanifest': 'application/manifest+json' };
let nextVersion = null;
let server = null;
function startServer() {
  return new Promise((resolve, reject) => {
    server = http.createServer((req, res) => {
      const p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
      const m = p.match(/^\/(executive-impact|roi-simulator)(\/.*)?$/);
      if (!m) { res.writeHead(404); return res.end(); }
      const base = m[1] === 'executive-impact' ? ROOT : ROI_DIR;
      let rel = m[2] || '/';
      if (rel.endsWith('/')) rel += 'index.html';
      const file = path.join(base, rel);
      if (!file.startsWith(base) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); return res.end(); }
      let body = fs.readFileSync(file);
      if (nextVersion && base === ROOT && (rel === '/sw.js' || rel === '/js/app.js')) body = Buffer.from(body.toString().split(`'${VER}'`).join(`'${nextVersion}'`));
      res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
      res.end(body);
    });
    server.once('error', reject);
    server.listen(PORT, '127.0.0.1', resolve);
  });
}
const stopServer = () => new Promise(r => { server.closeAllConnections && server.closeAllConnections(); server.close(() => r()); });

// ---------- Chrome ----------
let chrome = null;
async function startChrome() {
  fs.mkdirSync(PROFILE, { recursive: true });
  chrome = spawn(CHROME, ['--headless=new', `--remote-debugging-port=${DEBUG_PORT}`, `--user-data-dir=${PROFILE}`,
    '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--window-size=390,844', 'about:blank'], { stdio: 'ignore' });
  for (let i = 0; i < 60; i++) { try { await (await fetch(`http://127.0.0.1:${DEBUG_PORT}/json/version`)).json(); return; } catch (e) { await sleep(250); } }
  throw new Error('Chrome が起動しない');
}
function stopChrome() {
  if (!chrome) return;
  if (process.platform === 'win32') spawnSync('taskkill', ['/PID', String(chrome.pid), '/T', '/F'], { stdio: 'ignore' });
  else chrome.kill('SIGKILL');
  chrome = null;
}
class Cdp {
  constructor(url) { this.url = url; this.id = 0; this.wait = new Map(); this.handlers = []; }
  open() {
    return new Promise((resolve, reject) => {
      this.ws = new WebSocket(this.url);
      this.ws.onopen = () => resolve();
      this.ws.onerror = e => reject(e);
      this.ws.onmessage = m => {
        const msg = JSON.parse(m.data);
        if (msg.id && this.wait.has(msg.id)) { const { res, rej } = this.wait.get(msg.id); this.wait.delete(msg.id); msg.error ? rej(new Error(msg.error.message)) : res(msg.result); }
        else if (msg.method) this.handlers.forEach(h => h(msg));
      };
    });
  }
  send(method, params = {}) { const id = ++this.id; this.ws.send(JSON.stringify({ id, method, params })); return new Promise((res, rej) => this.wait.set(id, { res, rej })); }
  on(fn) { this.handlers.push(fn); }
  once(method, timeout = 15000) {
    return new Promise((res, rej) => {
      const t = setTimeout(() => rej(new Error('待ちきれない: ' + method)), timeout);
      const h = msg => { if (msg.method === method) { clearTimeout(t); this.handlers = this.handlers.filter(x => x !== h); res(msg.params); } };
      this.on(h);
    });
  }
  close() { try { this.ws.close(); } catch (e) { /* 何もしない */ } }
}
let cdp = null;
const pageErrors = [];
let dialogAccept = true;
async function connect() {
  const list = await (await fetch(`http://127.0.0.1:${DEBUG_PORT}/json/list`)).json();
  cdp = new Cdp(list.find(t => t.type === 'page').webSocketDebuggerUrl);
  await cdp.open();
  cdp.on(msg => {
    if (msg.method === 'Runtime.exceptionThrown') pageErrors.push(msg.params.exceptionDetails.exception?.description || msg.params.exceptionDetails.text);
    if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') pageErrors.push(msg.params.args.map(a => a.value || a.description).join(' '));
    if (msg.method === 'Page.javascriptDialogOpening') cdp.send('Page.handleJavaScriptDialog', { accept: dialogAccept });
  });
  await cdp.send('Page.enable'); await cdp.send('Runtime.enable'); await cdp.send('Network.enable');
  await cdp.send('Emulation.setFocusEmulationEnabled', { enabled: true });
  await phone();
}
const phone = () => cdp.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
async function ev(expression) {
  const r = await cdp.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) throw new Error('ページ内エラー: ' + (r.exceptionDetails.exception?.description || r.exceptionDetails.text));
  return r.result.value;
}
async function go(url) {
  // 同じページでハッシュだけ違う移動は読み込みが起きないので、ハッシュを変えてから読み直す
  const cur = await ev('location.href').catch(() => '');
  if (cur && cur.split('#')[0] === url.split('#')[0]) { await ev(`history.replaceState(null, '', ${JSON.stringify(url)})`); return reload(); }
  const l = cdp.once('Page.loadEventFired'); await cdp.send('Page.navigate', { url }); await l; await sleep(200);
}
async function reload() { const l = cdp.once('Page.loadEventFired'); await cdp.send('Page.reload', {}); await l; await sleep(200); }
/** 画面内の移動（ハッシュの変更） */
async function route(r) { await ev(`location.hash = '#/${r}'`); await sleep(120); }
/** data-key の数値欄に打ち込む（全選択して置き換え） */
async function typeKey(key, text, nth = 0) {
  await ev(`document.querySelectorAll('input[type=text][data-key="${key}"]')[${nth}].focus()`);
  await sleep(30);
  await ev(`document.querySelectorAll('input[type=text][data-key="${key}"]')[${nth}].select()`);
  await cdp.send('Input.insertText', { text });
  await sleep(30);
}
const blur = async () => { await ev('document.activeElement && document.activeElement.blur()'); await sleep(30); };
const cards = () => ev(`Object.fromEntries([...document.querySelectorAll('.card')].map(c => [c.querySelector('.card-label').textContent,
  { text: c.querySelector('.card-num').textContent, unit: (c.querySelector('.card-unit') || {}).textContent || '', tone: c.dataset.tone || '' }]))`);
const pick = (c, labels) => labels.map(l => (c[l] ? c[l].text : `（${l} が無い）`));
const field = key => ev(`(() => { const f = document.querySelector('.field[data-key="${key}"]'); const r = f.querySelector('.range');
  return { text: f.querySelector('input[type=text]').value, range: r.value, max: r.max, err: f.querySelector('.field-error').hidden ? '' : f.querySelector('.field-error').textContent,
    badge: (f.querySelector('.badge') || {}).textContent || '' }; })()`);
const click = sel => ev(`document.querySelector(${JSON.stringify(sel)}).click()`);
const bodyText = () => ev('document.body.innerText');
const noBad = async () => { const t = await bodyText(); if (/NaN|Infinity|undefined/.test(t)) throw new Error('画面に NaN / Infinity / undefined'); };
const clearAll = () => ev(`localStorage.removeItem('executive-impact.state')`);
const COPYRIGHT = '© 2026 Arise-One Inc. All Rights Reserved.';
/** 起動画面の今の様子（無ければ null） */
const splashState = () => ev(`(() => { const s = document.getElementById('splash'); if (!s) return null; const cs = getComputedStyle(s);
  return { shown: cs.display !== 'none', hiding: s.classList.contains('is-hiding'), opacity: Number(cs.opacity) }; })()`);
/** 起動画面が消えるまで待つ */
async function splashGone() { for (let i = 0; i < 100; i++) { if (!(await splashState())) return; await sleep(50); } throw new Error('起動画面が消えない'); }
/** 「起動」の状態にする（同じセッションで出した印を消す） */
const freshLaunch = () => ev(`sessionStorage.removeItem('executive-impact.splash')`);

// ---------- 記録 ----------
const results = [];
async function test(name, fn) {
  const before = pageErrors.length;
  try {
    const detail = await fn();
    if (pageErrors.length > before) throw new Error('ページでエラー: ' + pageErrors.slice(before).join(' / '));
    results.push({ name, ok: true, detail: detail || '' }); console.log('PASS', name, detail ? '— ' + detail : '');
  } catch (e) { results.push({ name, ok: false, detail: e.message }); console.log('FAIL', name, '—', e.message); }
}
function eq(a, b, what) { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${what}: 期待 ${JSON.stringify(b)} / 実際 ${JSON.stringify(a)}`); }
function ok(c, what) { if (!c) throw new Error(what); }
async function shot(name, width, height, mobile, scrollSel) {
  await cdp.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: mobile ? 2 : 1, mobile });
  await ev(scrollSel ? `document.querySelector(${JSON.stringify(scrollSel)}).scrollIntoView({ block: 'start' })` : 'window.scrollTo(0, 0)');
  await sleep(300);
  const { data } = await cdp.send('Page.captureScreenshot', { format: 'png' });
  fs.mkdirSync(SHOTS, { recursive: true });
  fs.writeFileSync(path.join(SHOTS, name + '.png'), Buffer.from(data, 'base64'));
  return ev('({ sw: document.documentElement.scrollWidth, iw: window.innerWidth })');
}

(async () => {
  if (!CHROME) { console.log('Chrome が見つかりません（CHROME_PATH で指定できます）'); process.exit(2); }
  await startServer(); await startChrome(); await connect();
  for (const o of [ORIGIN, `http://127.0.0.1:${PORT}`]) await cdp.send('Storage.clearDataForOrigin', { origin: o, storageTypes: 'all' });

  if (HAS_ROI) {
    await test('（準備）既存 ROI Simulator を同じ住所に入れる', async () => {
      await go(ROI);
      await ev('navigator.serviceWorker.ready.then(() => true)');
      await reload();
      await ev(`(() => { const i = document.getElementById('in-casesPerMonth'); i.focus(); i.value = '2000'; i.dispatchEvent(new Event('input', { bubbles: true })); i.blur(); })()`);
      const r = await ev(`(async () => ({ scope: (await navigator.serviceWorker.getRegistration()).scope, keys: await caches.keys(),
        saved: localStorage.getItem('roi-simulator.state'), hours: document.querySelector('.card[data-key=hours] .card-num').textContent }))()`);
      ok(r.scope.endsWith('/roi-simulator/'), 'ROI の適用範囲: ' + r.scope);
      eq(r.hours, '4,000', 'ROI の計算');
      return `ROI の適用範囲 ${new URL(r.scope).pathname}・キャッシュ ${r.keys.join(', ')}`;
    });
  }

  await test('起動画面（約 2 秒・裏で画面を組み立て・縦横比を保つ・フェードアウト・再表示しない）', async () => {
    await go(APP);
    const a = await ev(`(() => { const s = document.getElementById('splash'); if (!s) return null; const i = s.querySelector('img'); const b = i.getBoundingClientRect(); const cs = getComputedStyle(s);
      return { shown: cs.display !== 'none' && Number(cs.opacity) === 1, top: document.elementFromPoint(innerWidth / 2, innerHeight / 2) === i, bg: cs.backgroundColor,
        fit: getComputedStyle(i).objectFit, nw: i.naturalWidth, nh: i.naturalHeight, bw: b.width, bh: b.height, vw: innerWidth, vh: innerHeight,
        behind: document.querySelectorAll('.tile').length, flag: sessionStorage.getItem('executive-impact.splash') }; })()`);
    ok(a, '起動画面が無い');
    eq([a.shown, a.top, a.bg, a.fit, a.nw, a.nh], [true, true, 'rgb(8, 27, 57)', 'contain', 1086, 1448], '表示・最前面・余白の色・縦横比を保つ・画像');
    ok(a.bw <= a.vw && a.bh <= a.vh, `画像の枠が画面からはみ出す ${a.bw}x${a.bh} > ${a.vw}x${a.vh}`);
    const sc = Math.min(a.bw / a.nw, a.bh / a.nh);
    eq(a.behind, 6, '起動画面の裏でホームが組み上がっている');
    // 消える時刻を測る（開いた時点＝performance の 0 から）
    let hideAt = null, goneAt = null, minOpacity = 1;
    for (let i = 0; i < 120 && goneAt == null; i++) {
      const s = await ev(`(() => { const s = document.getElementById('splash'); return { t: performance.now(), hiding: !!s && s.classList.contains('is-hiding'), gone: !s, op: s ? Number(getComputedStyle(s).opacity) : 0 }; })()`);
      if (s.hiding && hideAt == null) hideAt = s.t;
      if (s.hiding) minOpacity = Math.min(minOpacity, s.op);
      if (s.gone) goneAt = s.t;
      await sleep(40);
    }
    ok(hideAt != null && goneAt != null, 'フェードアウトしない');
    ok(hideAt >= 1900 && hideAt <= 3000, `フェード開始 ${Math.round(hideAt)} ms`);
    ok(goneAt - hideAt >= 300 && goneAt - hideAt <= 1200, `フェードの長さ ${Math.round(goneAt - hideAt)} ms`);
    ok(minOpacity > 0 && minOpacity < 1, 'だんだん薄くなっていない（不透明度 ' + minOpacity + '）');
    await route('m01'); await route('home');
    eq(await splashState(), null, '画面内の移動で再表示');
    await reload();
    eq(await splashState(), null, '同じセッションの読み直し（更新・復帰）で再表示');
    return `表示 ${Math.round(hideAt)} ms → フェード ${Math.round(goneAt - hideAt)} ms・画像 ${a.nw}×${a.nh} を ${Math.round(a.nw * sc)}×${Math.round(a.nh * sc)} で全体表示（余白 #081b39）`;
  });

  await test('Copyright（全画面の最上段・1 か所だけ・操作の妨げにならない）', async () => {
    const out = [];
    for (const r of ['home', 'm01', 'm02', 'm03', 'm04', 'm05', 'm06', 'settings']) {
      await route(r);
      const m = await ev(`(() => { const c = document.querySelectorAll('.copyright'); const b = c[0].getBoundingClientRect(); const t = document.querySelector('.topbar, .hero').getBoundingClientRect();
        const s = getComputedStyle(c[0].querySelector('small'));
        return { n: c.length, inApp: !!document.querySelector('#app .copyright'), text: c[0].textContent.trim(), top: Math.round(b.top), below: t.top >= b.bottom - 0.5, size: parseFloat(s.fontSize), lines: Math.round(b.height / parseFloat(s.lineHeight || 15)) }; })()`);
      eq([m.n, m.inApp, m.text, m.top, m.below], [1, false, COPYRIGHT, 0, true], `${r}: 表記・位置`);
      ok(m.size >= 10 && m.size <= 12, `${r}: 文字の大きさ ${m.size}px`);
      out.push(r);
    }
    // 下へ送ったとき、上のバーは今までどおり画面の上に張り付く（Copyright は一緒に流れる）
    await route('m02'); await ev('window.scrollTo(0, 600)'); await sleep(80);
    const st = await ev(`({ bar: Math.round(document.querySelector('.topbar').getBoundingClientRect().top), cr: Math.round(document.querySelector('.copyright').getBoundingClientRect().bottom) })`);
    eq([st.bar, st.cr <= 0], [0, true], '下へ送ったとき');
    await route('home');                                   // 次の試験はホームから（最終使用画面から再開する仕様のため）
    return `${out.length} 画面で最上段・上のバーの上・${COPYRIGHT}`;
  });

  await test('ホーム画面（6 モジュール＋設定）', async () => {
    await go(APP);
    const r = await ev(`({ tiles: [...document.querySelectorAll('.tile')].map(t => t.dataset.route), settings: !!document.querySelector('.row-link[data-route=settings]'),
      title: document.querySelector('.hero h1').textContent })`);
    eq(r.tiles, ['m01', 'm02', 'm03', 'm04', 'm05', 'm06'], 'モジュールの入口'); ok(r.settings, '設定の入口が無い');
    await noBad();
    return r.title;
  });

  await test('オフライン準備（Service Worker の適用範囲とキャッシュ）', async () => {
    await ev('navigator.serviceWorker.ready.then(() => true)');
    await reload();
    const r = await ev(`(async () => ({ controlled: !!navigator.serviceWorker.controller, scope: (await navigator.serviceWorker.getRegistration()).scope,
      n: (await (await caches.open('executive-impact-${VER}')).keys()).length, keys: await caches.keys() }))()`);
    ok(r.controlled, '画面を制御していない'); ok(r.scope.endsWith('/executive-impact/'), '適用範囲: ' + r.scope);
    eq(r.n, 15, 'キャッシュしたファイル数（起動画面の画像を含む）');
    return `適用範囲 /executive-impact/・${r.n} ファイル`;
  });

  await test('M01 Basic ROI（20.1）', async () => {
    await route('m01');
    const c = await cards();
    eq(pick(c, ['年間削減工数', '年間人件費換算効果', '保守費控除後の年間効果', '単純投資回収期間', '創出FTE']), ['3,000', '1,500', '1,400', '0.36', '1.67'], '結果');
    eq(c['保守費控除後の年間効果'].tone, 'pos', '色');
    return '3,000 時間 / 1,500 万円 / 1,400 万円 / 0.36 年 / 1.67 FTE';
  });

  await test('スライダー ⇄ 数値欄の同期・上限超えの入力・丸めない', async () => {
    const r = await ev(`(() => { const s = document.querySelector('.range[data-key=casesPerMonth]'); s.scrollIntoView({ block: 'center' });
      const b = s.getBoundingClientRect(); return { x: b.left, y: b.top + b.height / 2, w: b.width }; })()`);
    const x0 = r.x + 14 + (r.w - 28) * 0.15, x1 = r.x + 14 + (r.w - 28) * 0.3;
    await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: x0, y: r.y, button: 'left', clickCount: 1 });
    await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: x1, y: r.y, button: 'left', buttons: 1 });
    await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: x1, y: r.y, button: 'left', clickCount: 1 });
    await sleep(60);
    let f = await field('casesPerMonth');
    const v = Number(f.range);
    ok(v > 2000 && v < 4000, 'つまみの位置: ' + v);
    eq(f.text, v.toLocaleString('ja-JP'), 'つまみ → 欄');
    eq((await cards())['年間削減工数'].text, (v * 2).toLocaleString('ja-JP'), 'つまみ → 結果');
    await typeKey('casesPerMonth', '12345'); await blur();
    f = await field('casesPerMonth');
    eq([f.text, f.range, f.max], ['12,345', '12350', '15000'], '欄 → つまみ（上限 10,000 → 15,000 に拡張・つまみは刻み 10 に寄るが欄は丸めない）');
    eq((await cards())['年間削減工数'].text, '24,690', '丸めずに計算');
    await typeKey('casesPerMonth', '1500'); await blur();
    eq((await field('casesPerMonth')).max, '10000', '戻すと上限も戻る');
    return `つまみ ${v} 件 → 欄・結果に反映／12,345 件を直接入力 → 上限 15,000`;
  });

  await test('不正入力・負数・% の上限', async () => {
    const seen = [];
    for (const [inp, exp] of [['-5', '5'], ['abc', ''], ['１２０', '120'], ['1e3', '13']]) {
      await typeKey('minutesSaved', inp);
      eq((await field('minutesSaved')).text, exp, `「${inp}」`); seen.push(`${inp}→${exp || '空'}`);
    }
    await typeKey('minutesSaved', '10'); await blur();
    await route('m02');
    await typeKey('reduction', '30'); await typeKey('reduction', '150');
    const f = await field('reduction');
    eq(f.text, '30', '150% は受け付けない'); ok(f.err.includes('0〜100%'), 'メッセージ');
    await blur(); await noBad();
    return seen.join('、') + '、150%→拒否';
  });

  await test('M02 Meeting Cost（20.2）', async () => {
    await route('m02');
    const c = await cards();
    eq(pick(c, ['会議1回あたりのコスト', '年間会議回数', '年間会議コスト', '年間消費工数', '年間削減工数', '年間人件費換算効果', '創出FTE']),
      ['78,125', '192', '1,500', '2,400', '720', '450', '0.40'], '結果');
    const bars = await ev(`[...document.querySelectorAll('.hbar .v')].map(x => x.textContent)`);
    eq(bars, ['1,500', '1,050'], '改善前後のグラフ');
    return '78,125 円 / 192 回 / 1,500 万円 / 2,400 時間 / 720 時間 / 450 万円 / 0.40 FTE';
  });

  await test('M03 Organizational Productivity（20.3）・カテゴリーの無効化', async () => {
    await route('m03');
    let c = await cards();
    eq(pick(c, ['対象業務の年間総工数', '対象業務の年間総コスト', '年間創出工数', '年間改善効果', '創出FTE']), ['48,000', '24,000', '21,000', '10,500', '11.67'], '結果');
    const rank = await ev(`[...document.querySelectorAll('.rank li span')].map(x => x.textContent)`);
    eq(rank[0], '資料・報告書作成', 'ランキング 1 位');
    await ev(`document.querySelector('input[type=checkbox][data-cat=docs]').click()`); await sleep(60);
    c = await cards();
    eq(pick(c, ['対象業務の年間総工数', '年間創出工数']), ['36,000', '15,000'], '「資料・報告書作成」を無効にした結果');
    await ev(`document.querySelector('input[type=checkbox][data-cat=docs]').click()`); await sleep(60);
    return '48,000 / 24,000 万円 / 21,000 / 10,500 万円 / 11.67 FTE・無効化で 15,000 時間';
  });

  await test('M04 Cost of Poor Quality（20.4）・改善後の方が高い場合', async () => {
    await route('m04');
    let c = await cards();
    eq(pick(c, ['ミス1件あたりの総損失', '改善前年間品質損失', '改善後年間品質損失', '年間ミス削減件数', '年間品質損失削減効果', '年間人件費換算効果', '年間直接損失削減効果', '年間創出工数', '創出FTE']),
      ['10,500', '1,260', '252', '960', '1,008', '720', '288', '1,440', '0.80'], '結果');
    await typeKey('errorAfter', '8'); await blur();
    c = await cards();
    eq([c['年間品質損失削減効果'].text, c['年間品質損失削減効果'].tone], ['-756', 'neg'], 'マイナスの改善効果');
    ok((await bodyText()).includes('改善後のミス発生率が改善前より高い'), '警告が出ない');
    await typeKey('errorAfter', '1'); await blur();
    return '10,500 円 / 1,260 / 252 / 960 件 / 1,008 万円・逆転時は -756 万円（赤）';
  });

  await test('共通設定の参照・個別上書き・共通に戻す', async () => {
    await route('settings');
    await typeKey('avgRate', '6000'); await blur();
    await route('m01');
    const dbg = await ev(`JSON.stringify(window.ImpactApp.state.modules.m01) + ' / avgRate=' + window.ImpactApp.state.settings.avgRate`);
    eq([(await field('hourlyRate')).badge, (await cards())['年間人件費換算効果'].text], ['共通設定', '1,800'], '共通設定を参照 ' + dbg);
    await typeKey('hourlyRate', '4000'); await blur();
    eq([(await field('hourlyRate')).badge, (await cards())['年間人件費換算効果'].text], ['個別設定', '1,200'], '個別上書き');
    await click('.field[data-key=hourlyRate] .link-btn'); await sleep(60);
    eq([(await field('hourlyRate')).badge, (await field('hourlyRate')).text], ['共通設定', '6,000'], '共通に戻す');
    await route('settings'); await typeKey('avgRate', '5000'); await typeKey('fteHours', '0');
    ok((await field('fteHours')).err.includes('0 より大きい'), '年間実働時間 0 を受け付けた');
    await typeKey('fteHours', '1800'); await blur();
    return '共通設定 → 個別設定 → 共通に戻す・年間実働時間 0 は拒否';
  });

  await test('M05 未選択 → 投資効果を出さない／手動試算（20.5）・シナリオ', async () => {
    await route('m05');
    ok(await ev(`!!document.querySelector('[data-state=no-selection]')`), '未選択の表示が無い');
    await click('.seg button[data-mode=manual]'); await sleep(120);
    const c = await cards();
    eq(pick(c, ['年間実現見込み効果', '年間純効果', '初年度純効果', '単純投資回収期間', '初年度ROI（総費用基準）', '3年間累積純効果', '5年間累積純効果']),
      ['600', '500', '0', '12.0', '0.0', '1,000', '2,000'], '結果');
    const cols = await ev(`[...document.querySelectorAll('.col-val')].map(x => x.textContent)`);
    eq(cols, ['-500', '0', '500', '1,000', '1,500', '2,000'], '累積グラフ');
    const sc = await ev(`Object.fromEntries([...document.querySelectorAll('table.grid.scenario tbody tr')].map(r => [r.cells[0].textContent, [...r.cells].slice(1).map(c => c.textContent)]))`);
    eq([sc['年間純効果（万円）'], sc['単純投資回収期間（ヶ月）']], [['200', '500', '800'], ['30.0', '12.0', '7.5']], 'シナリオ（保守的・標準・楽観的）');
    await typeKey('annualCostYen', '600'); await blur();
    eq(pick(await cards(), ['年間純効果', '単純投資回収期間']), ['0', '回収不可'], '純効果 0');
    await typeKey('initialCostYen', '0'); await typeKey('annualCostYen', '0'); await blur();
    eq(pick(await cards(), ['単純投資回収期間']), ['初期投資なし'], '初期投資 0');
    await typeKey('realization', '0'); await blur();
    eq(pick(await cards(), ['初年度ROI（総費用基準）']), ['算出対象外'], 'ROI の分母 0');
    await click('[data-action=reset]'); await sleep(150);
    return '600 / 500 / 0 万円 / 12.0 ヶ月 / 0.0% / 1,000 / 2,000 万円・回収不可・初期投資なし・算出対象外';
  });

  await test('M06 ダッシュボード: 未選択 → 選択・二重計上の警告と確認', async () => {
    await route('m06');
    ok(await ev(`!!document.querySelector('[data-state=no-selection]')`), '未選択の表示が無い');
    await click('input[data-select=m03]'); await click('input[data-select=m04]'); await sleep(100);
    let r = await ev(`({ strong: [...document.querySelectorAll('.notice.strong')].length, confirm: !!document.querySelector('input[data-overlap=confirm]'),
      unconfirmed: document.body.innerText.includes('二重計上の確認が済んでいません') })`);
    eq([r.strong, r.confirm, r.unconfirmed], [1, true, true], 'M03 手戻り＋M04 の強い警告と確認欄');
    await click('input[data-overlap=confirm]'); await sleep(80);
    eq(await ev(`document.body.innerText.includes('二重計上の確認が済んでいません')`), false, '確認後');
    const c = await cards();
    eq(pick(c, ['理論上の年間改善効果', '年間実現見込み効果', '年間創出工数', '実現率適用後の年間創出工数', '創出FTE（実現率適用後）', '年間純効果']),
      ['11,508', '6,905', '22,440', '13,464', '7.48', '6,805'], '主要指標（M03＋M04・実現率 60%）');
    eq(pick(c, ['A. 人件費換算効果（Soft Savings）', 'B. 直接費用削減見込み', 'C. 総合経済効果（A＋B）']), ['11,220', '288', '11,508'], '内訳');
    eq(await ev(`document.querySelectorAll('.col').length`), 6, '累積グラフ');
    await ev(`document.querySelector('input[type=checkbox][data-select=m02]').click()`); await sleep(80);
    eq(await ev(`document.querySelector('input[data-overlap=confirm]').checked`), false, '選び直すと確認し直し');
    await click('input[data-select=m02]'); await sleep(80);
    return '理論 11,508 万円 → 実現 6,905 万円・強い警告・確認欄が働く';
  });

  await test('コピー（ダッシュボード）と画面の一致', async () => {
    await cdp.send('Browser.grantPermissions', { origin: ORIGIN, permissions: ['clipboardReadWrite', 'clipboardSanitizedWrite'] });
    await route('settings');
    await ev(`(() => { const i = document.getElementById('set-company'); i.value = '例示株式会社'; i.dispatchEvent(new Event('input')); })()`);
    await route('m06');
    await click('[data-action=copy]'); await sleep(300);
    eq(await ev(`(() => { const t = document.getElementById('toast'); return t.hidden ? '' : t.textContent; })()`), '試算結果をコピーしました', '完了メッセージ');
    const clip = await ev('navigator.clipboard.readText()');
    const c = await cards();
    const miss = Object.entries(c).filter(([l, v]) => !clip.includes(`・${l}：${v.text}`)).map(([l]) => l);
    eq(miss, [], 'コピーに無いカード');
    ['企業名：例示株式会社', '使用したモジュール：Organizational Productivity（組織生産性）、Cost of Poor Quality（品質損失）', '【二重計上の確認】重複がないことを確認済み', '【シナリオ比較】']
      .forEach(x => ok(clip.includes(x), 'コピーに無い: ' + x));
    fs.mkdirSync(SHOTS, { recursive: true }); fs.writeFileSync(path.join(SHOTS, 'copied-dashboard.txt'), clip, 'utf8');
    await route('m04'); await click('[data-action=copy]'); await sleep(300);
    const clip4 = await ev('navigator.clipboard.readText()');
    const c4 = await cards();
    eq(Object.entries(c4).filter(([l, v]) => !clip4.includes(`・${l}：${v.text}`)).map(([l]) => l), [], 'M04 のコピーに無いカード');
    return `ダッシュボード ${Object.keys(c).length} 項目・M04 ${Object.keys(c4).length} 項目が一致`;
  });

  await test('画面遷移後・再起動後も入力を保持（最終使用画面から再開）', async () => {
    await route('m02'); await typeKey('perWeek', '5'); await blur();
    await route('home'); await route('m02');
    eq((await field('perWeek')).text, '5', '画面遷移後');
    const exited = new Promise(r => chrome.once('exit', r));
    await cdp.send('Browser.close').catch(() => {}); await Promise.race([exited, sleep(8000)]); cdp.close(); stopChrome();
    await startChrome(); await connect();
    await go(APP);
    const sp = await splashState();
    ok(sp && sp.shown, 'ブラウザを起動し直したのに起動画面が出ない');
    await splashGone();
    const r = await ev(`({ hash: location.hash, sel: window.ImpactApp.state.selection, company: window.ImpactApp.state.settings.company })`);
    eq(r.hash, '#/m02', '最終使用画面');
    eq((await field('perWeek')).text, '5', '再起動後の入力');
    eq([r.sel.m03, r.sel.m04, r.company], [true, true, '例示株式会社'], '集計対象・企業名');
    await typeKey('perWeek', '4'); await blur();
    return '画面遷移・ブラウザ再起動の後も保持・#/m02 から再開（再起動時は起動画面が出る）';
  });

  await test('保存データ破損 → 安全に初期状態', async () => {
    await ev(`localStorage.setItem('executive-impact.state', '{壊れた')`);
    await go(APP + '#/m01');
    eq(pick(await cards(), ['年間削減工数']), ['3,000'], '初期値で起動');
    await ev(`localStorage.setItem('executive-impact.state', JSON.stringify({ v: 1, data: { modules: { m01: { casesPerMonth: -1, minutesSaved: 20 } }, selection: { m01: 'x' } } }))`);
    await reload();
    eq(pick(await cards(), ['年間削減工数']), ['6,000'], '不正な項目だけ初期値（20 分は保持）');
    await noBad();
    return '壊れた JSON・不正な値とも安全に復帰';
  });

  await test('極端に大きい値・320px 幅で横スクロールなし（全画面）', async () => {
    await route('m01');
    for (const k of ['casesPerMonth', 'minutesSaved', 'hourlyRate']) await typeKey(k, '999999999999');
    await blur();
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: 320, height: 640, deviceScaleFactor: 2, mobile: true });
    const out = [];
    for (const r of ['home', 'm01', 'm02', 'm03', 'm04', 'm05', 'm06', 'settings']) {
      await route(r); await sleep(80);
      const m = await ev(`({ sw: document.documentElement.scrollWidth, iw: window.innerWidth,
        over: [...document.querySelectorAll('.copyright, .card, .hbar, .field, .panel, .tile, .col')].filter(e => e.scrollWidth > e.clientWidth + 1).map(e => e.className + ':' + e.scrollWidth + '>' + e.clientWidth) })`);
      ok(m.sw <= m.iw, `${r}: 横スクロール ${m.sw} > ${m.iw}`); eq(m.over, [], `${r}: はみ出し`);
      await noBad(); out.push(r);
    }
    await route('m01'); await shot('phone-320-max-digits', 320, 640, true, '.cards');
    await clearAll(); await go(APP + '#/home');
    return out.length + ' 画面すべて 320px に収まる';
  });

  await test('オフラインで計算できる（配信サーバーを止めて開き直す）', async () => {
    await stopServer();
    await cdp.send('Network.emulateNetworkConditions', { offline: true, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
    await go(APP + '#/m02'); await freshLaunch(); await reload();
    const sp = await ev(`(() => { const s = document.getElementById('splash'); const i = s && s.querySelector('img'); return s ? { shown: getComputedStyle(s).display !== 'none', w: i.naturalWidth } : null; })()`);
    eq(sp, { shown: true, w: 1086 }, 'オフラインの起動画面（画像が出る）');
    eq(await ev(`document.querySelector('.copyright').textContent.trim()`), COPYRIGHT, 'オフラインの Copyright');
    await splashGone();
    eq(pick(await cards(), ['年間会議コスト']), ['1,500'], 'オフラインの M02');
    await typeKey('perWeek', '8'); await blur();
    eq(pick(await cards(), ['年間会議コスト']), ['3,000'], 'オフラインで再計算');
    const bg = await ev(`new Promise(r => { const i = new Image(); i.onload = () => r(true); i.onerror = () => r(false); i.src = './img/sunset-sea.webp?x=1'; })`);
    ok(bg, '背景がオフラインで出ない');
    await typeKey('perWeek', '4'); await blur();
    await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
    await startServer();
    return 'サーバー停止・通信遮断でも起動画面・Copyright・表示・計算・背景とも正常';
  });

  await test('アプリ更新後に新しい版になる（古いキャッシュは自分の分だけ消える）', async () => {
    nextVersion = VER + '-next';
    await go(APP + '#/home');
    let v = '';
    for (let i = 0; i < 40; i++) { await sleep(250); try { v = await ev(`window.ImpactApp && window.ImpactApp.APP_VERSION`); if (v === nextVersion) break; } catch (e) { /* 読み直し中 */ } }
    eq(v, nextVersion, '表示中の版');
    eq(await splashState(), null, '版の更新で自動に読み直したとき、起動画面は出ない');
    const keys = (await ev('caches.keys()')).sort();
    ok(keys.includes(`executive-impact-${nextVersion}`) && !keys.includes(`executive-impact-${VER}`), 'キャッシュ: ' + keys.join(', '));
    if (HAS_ROI) ok(keys.some(k => k.startsWith('roi-simulator-')), 'ROI Simulator のキャッシュまで消えた');
    nextVersion = null;
    await reload();
    for (let i = 0; i < 40; i++) { await sleep(250); try { v = await ev(`window.ImpactApp && window.ImpactApp.APP_VERSION`); if (v === VER) break; } catch (e) { /* 読み直し中 */ } }
    eq(v, VER, '元の版に戻す');
    return `v${VER} → v${VER}-next（→ v${VER}）・ROI のキャッシュは残る`;
  });

  if (HAS_ROI) {
    await test('既存 ROI Simulator に影響しない（同じ住所・同じブラウザ）', async () => {
      const regs = await ev(`navigator.serviceWorker.getRegistrations().then(rs => rs.map(r => new URL(r.scope).pathname).sort())`);
      eq(regs, ['/executive-impact/', '/roi-simulator/'], 'Service Worker が 2 つ・範囲が別');
      await go(ROI);
      const r = await ev(`(async () => ({ controller: navigator.serviceWorker.controller && new URL(navigator.serviceWorker.controller.scriptURL).pathname,
        saved: JSON.parse(localStorage.getItem('roi-simulator.state') || 'null'), hours: document.querySelector('.card[data-key=hours] .card-num').textContent,
        ver: window.RoiApp && window.RoiApp.APP_VERSION, keys: await caches.keys() }))()`);
      eq(r.controller, '/roi-simulator/sw.js', 'ROI を制御しているのは ROI の Service Worker');
      eq([r.saved && r.saved.inputs.casesPerMonth, r.hours], [2000, '4,000'], 'ROI の保存データと計算');
      ok(r.keys.some(k => k.startsWith('roi-simulator-')), 'ROI のキャッシュが無い');
      const manifests = await ev(`Promise.all(['${ROI}manifest.webmanifest', '${APP}manifest.webmanifest'].map(u => fetch(u).then(x => x.json()).then(j => [j.name, new URL(j.start_url, u).pathname, new URL(j.scope, u).pathname])))`);
      ok(manifests[0][1] !== manifests[1][1] && manifests[0][2] !== manifests[1][2], 'manifest の start_url / scope が重なる');
      return `適用範囲 ${regs.join(' と ')}・ROI の入力（2,000 件）と計算（4,000 時間）はそのまま`;
    });
  }

  await test('素の 127.0.0.1 では Service Worker を登録しない', async () => {
    await go(BARE + '#/home'); await sleep(1200);
    const r = await ev(`(async () => ({ regs: (await navigator.serviceWorker.getRegistrations()).length, tiles: document.querySelectorAll('.tile').length }))()`);
    eq([r.regs, r.tiles], [0, 6], '登録 0・画面は動く');
    return '登録 0（画面は動く）';
  });

  await test('画面写真（スマホ縦・iPad・PC）', async () => {
    await go(APP + '#/settings');
    await ev(`(() => { for (const [k, v] of [['company', '例示株式会社'], ['department', '経営企画部'], ['project', 'AI 業務改善']]) { const i = document.getElementById('set-' + k); i.value = v; i.dispatchEvent(new Event('input')); } })()`);
    await route('m06');
    for (const id of ['m02', 'm03', 'm04']) await click(`input[data-select=${id}]`);
    await sleep(100);
    const out = [];
    for (const [name, r, w, hgt, mobile, sel] of [
      ['phone-home', 'home', 390, 844, true], ['phone-m01-top', 'm01', 390, 844, true], ['phone-m02', 'm02', 390, 844, true, '#app .panel:nth-of-type(3)'], ['phone-m03-results', 'm03', 390, 844, true, '.cards'],
      ['phone-m06', 'm06', 390, 844, true], ['phone-m06-metrics', 'm06', 390, 844, true, '.cards.cols3'], ['phone-m06-charts', 'm06', 390, 844, true, '.cols'],
      ['phone-m05', 'm05', 390, 844, true, '.cards'], ['tablet-home', 'home', 820, 1180, true], ['pc-m06', 'm06', 1280, 800, false, '.cards.cols3']]) {
      await route(r);
      const m = await shot(name, w, hgt, mobile, sel);
      ok(m.sw <= m.iw, `${name} で横スクロール`); out.push(name);
    }
    // 起動画面（スマホ縦・PC 横）
    await phone(); await freshLaunch(); await reload();
    for (const [name, w, hgt, mobile] of [['phone-splash', 390, 844, true], ['pc-splash', 1280, 800, false]]) {
      await cdp.send('Emulation.setDeviceMetricsOverride', { width: w, height: hgt, deviceScaleFactor: mobile ? 2 : 1, mobile });
      const { data } = await cdp.send('Page.captureScreenshot', { format: 'png' });
      fs.writeFileSync(path.join(SHOTS, name + '.png'), Buffer.from(data, 'base64')); out.push(name);
    }
    await phone(); await splashGone();
    return out.length + ' 枚';
  });

  cdp.close(); stopChrome(); await stopServer();
  const failed = results.filter(r => !r.ok).length;
  fs.mkdirSync(path.join(ROOT, 'docs'), { recursive: true });
  fs.writeFileSync(path.join(ROOT, 'docs', 'e2e-result.json'), JSON.stringify({ date: new Date().toISOString(), version: VER, roiIncluded: HAS_ROI, results }, null, 2));
  console.log(`\n${results.length - failed} / ${results.length} PASS`);
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error('試験が止まりました:', e); try { stopChrome(); } catch (_) { /* 何もしない */ } process.exit(1); });
