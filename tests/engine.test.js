/* 共通計算エンジンの試験（指示書 20.1〜20.6）: node tests/engine.test.js */
const assert = require('assert');
const E = require('../js/engine.js');
const F = require('../js/format.js');
let n = 0;
function t(name, fn) { fn(); n++; console.log('PASS', name); }
const near = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) <= eps * Math.max(1, Math.abs(b)), `${a} ≠ ${b}`);
const S = () => E.defaultState();
const texts = items => Object.fromEntries(items.map(i => [i.label, i.text]));

t('20.1 Basic ROI', () => {
  const s = S(); const r = E.m01(s.modules.m01, s.settings);
  near(r.annualHoursCreated, 3000); near(r.softSavingsYen, 15e6); near(r.detail.netYen, 14e6);
  const v = texts(F.viewM01(r).cards);
  assert.deepStrictEqual([v['年間削減工数'], v['年間人件費換算効果'], v['保守費控除後の年間効果'], v['単純投資回収期間'], v['創出FTE']],
    ['3,000', '1,500', '1,400', '0.36', '1.67']);
});
t('20.2 Meeting Cost', () => {
  const s = S(); const r = E.m02(s.modules.m02, s.settings);
  near(r.detail.perMeetingCost, 78125); near(r.detail.meetings, 192); near(r.annualHoursConsumed, 2400);
  near(r.detail.annualCost, 15e6); near(r.annualHoursCreated, 720); near(r.softSavingsYen, 4.5e6);
  const v = texts(F.viewM02(r).cards);
  assert.deepStrictEqual([v['会議1回あたりのコスト'], v['年間会議回数'], v['年間消費工数'], v['年間会議コスト'], v['年間削減工数'], v['年間人件費換算効果'], v['創出FTE']],
    ['78,125', '192', '2,400', '1,500', '720', '450', '0.40']);
});
t('20.3 Organizational Productivity', () => {
  const s = S(); const r = E.m03(s.modules.m03, s.settings);
  near(r.detail.totalHours, 48000); near(r.detail.totalCost, 240e6); near(r.annualHoursCreated, 21000); near(r.softSavingsYen, 105e6);
  const v = texts(F.viewM03(r).cards);
  assert.deepStrictEqual([v['対象業務の年間総工数'], v['対象業務の年間総コスト'], v['年間創出工数'], v['年間改善効果'], v['創出FTE']],
    ['48,000', '24,000', '21,000', '10,500', '11.67']);
  assert.deepStrictEqual(F.viewM03(r).ranking.map(x => x.label).slice(0, 2), ['資料・報告書作成', 'データ入力・転記']);
});
t('20.4 Cost of Poor Quality', () => {
  const s = S(); const r = E.m04(s.modules.m04, s.settings);
  const d = r.detail;
  near(d.lossPerError, 10500); near(d.lossBefore, 12.6e6); near(d.lossAfter, 2.52e6); near(d.errorsReduced, 960);
  near(r.annualHoursCreated, 1440); near(r.softSavingsYen, 7.2e6); near(r.directSavingsYen, 2.88e6); near(r.totalEconomicYen, 10.08e6);
  const v = texts(F.viewM04(r).cards);
  assert.deepStrictEqual([v['ミス1件あたりの総損失'], v['改善前年間品質損失'], v['改善後年間品質損失'], v['年間ミス削減件数'], v['年間創出工数'], v['年間人件費換算効果'], v['年間直接損失削減効果']],
    ['10,500', '1,260', '252', '960', '1,440', '720', '288']);
});
t('20.5 Investment（理論効果 1,000 万円・実現率 60%）', () => {
  const i = E.investment(1e7, { initialCostYen: 5e6, annualCostYen: 1e6, realization: 0.6 });
  near(i.realizedYen, 6e6); near(i.netYen, 5e6); near(i.firstYearNetYen, 0); near(i.payback.months, 12); near(i.roi.pct, 0);
  near(i.cum3, 1e7); near(i.cum5, 2e7);
  const v = texts(F.viewInvest(i));
  assert.deepStrictEqual([v['年間実現見込み効果'], v['年間純効果'], v['初年度純効果'], v['単純投資回収期間'], v['初年度ROI（総費用基準）'], v['3年間累積純効果'], v['5年間累積純効果']],
    ['600', '500', '0', '12.0', '0.0', '1,000', '2,000']);
  assert.deepStrictEqual(i.series.map(y => y / 1e4), [-500, 0, 500, 1000, 1500, 2000]);
});
t('20.5 手動試算モードの evaluate も同じ結果', () => {
  const s = S(); s.modules.m05.mode = 'manual';
  const ev = E.evaluate(s);
  assert.strictEqual(ev.noSelection, false); near(ev.invest.netYen, 5e6); assert.strictEqual(ev.hoursCreated, null);
});
t('シナリオ比較（30 / 60 / 90%）', () => {
  const sc = E.scenarios(1e7, { initialCostYen: 5e6, annualCostYen: 1e6 }, { low: 0.3, mid: 0.6, high: 0.9 });
  assert.deepStrictEqual(sc.map(x => x.netYen / 1e4), [200, 500, 800]);
  assert.deepStrictEqual(F.viewScenarios(sc).map(x => x.payback.text), ['30.0', '12.0', '7.5']);
});
t('モジュール集計（M04 は直接費用を分けて持つ・null は 0 と区別）', () => {
  const s = S(); s.selection = { m01: false, m02: true, m03: false, m04: true };
  const ev = E.evaluate(s);
  near(ev.aggregate.softSavingsYen, 4.5e6 + 7.2e6); near(ev.aggregate.directSavingsYen, 2.88e6); near(ev.aggregate.theoreticalYen, 4.5e6 + 10.08e6);
  near(ev.hoursCreated, 720 + 1440); near(ev.realizedHours, (720 + 1440) * 0.6); near(ev.fte, (720 + 1440) * 0.6 / 1800);
  s.selection = { m01: true, m02: false, m03: false, m04: false };
  assert.strictEqual(E.evaluate(s).aggregate.directSavingsYen, null);
  near(E.evaluate(s).invest.initialYen, 5e6);   // M01 の費用ではなく M05 の費用（二重計上しない）
});
t('全モジュール未選択 → 投資効果を出さない', () => {
  const ev = E.evaluate(S());
  assert.strictEqual(ev.noSelection, true); assert.strictEqual(ev.invest, null);
});
t('二重計上の警告', () => {
  const s = S();
  const w = sel => E.overlapWarnings(Object.assign({ m01: false, m02: false, m03: false, m04: false }, sel), s.modules.m03);
  assert.ok(w({ m03: true, m04: true }).some(x => x.level === 'strong'));
  s.modules.m03.reworkEnabled = false;
  assert.ok(!w({ m03: true, m04: true }).some(x => x.level === 'strong'));
  assert.ok(w({ m01: true, m03: true }).some(x => x.text.includes('Basic ROI と組織生産性')));
  assert.ok(w({ m02: true, m03: true }).some(x => x.text.includes('会議コストと組織生産性')));
  assert.ok(w({ m01: true }).every(x => x.level === 'info'));
  assert.deepStrictEqual(w({}), []);
});
t('異常系: 全入力 0', () => {
  const s = S();
  ['m01', 'm02', 'm03', 'm04', 'm05'].forEach(id => E.FIELDS[id].forEach(f => { s.modules[id][f.key] = 0; }));
  s.selection = { m01: true, m02: true, m03: true, m04: true };
  const ev = E.evaluate(s);
  const all = JSON.stringify([F.viewM01(ev.results.m01), F.viewM02(ev.results.m02), F.viewM03(ev.results.m03), F.viewM04(ev.results.m04), F.viewDashboard(ev)]);
  assert.ok(!/NaN|Infinity|undefined/.test(all), all);
  assert.strictEqual(F.viewInvest(ev.invest).find(x => x.label === '単純投資回収期間').text, '回収不可');
  assert.strictEqual(F.viewInvest(ev.invest).find(x => x.label.startsWith('初年度ROI')).text, '算出対象外');
});
t('異常系: 純効果 0 / 負 / 初期投資 0 / 維持費 0 / 実現率 0% と 100%', () => {
  const inv = (th, i, a, r) => F.viewInvest(E.investment(th, { initialCostYen: i, annualCostYen: a, realization: r }));
  const get = (items, k) => items.find(x => x.label.startsWith(k)).text;
  assert.strictEqual(get(inv(1e7, 5e6, 6e6, 0.6), '単純投資回収期間'), '回収不可');     // 純効果 0
  assert.strictEqual(get(inv(1e7, 5e6, 9e6, 0.6), '年間純効果'), '-300');
  assert.strictEqual(get(inv(1e7, 5e6, 9e6, 0.6), '単純投資回収期間'), '回収不可');     // 純効果 負
  assert.strictEqual(get(inv(1e7, 0, 1e6, 0.6), '単純投資回収期間'), '初期投資なし');
  assert.strictEqual(get(inv(1e7, 5e6, 0, 0.6), '単純投資回収期間'), '10.0');
  assert.strictEqual(get(inv(1e7, 5e6, 1e6, 0), '単純投資回収期間'), '回収不可');
  assert.strictEqual(get(inv(1e7, 5e6, 1e6, 1), '年間純効果'), '900');
  assert.strictEqual(get(inv(1e7, 0, 0, 1), '初年度ROI'), '算出対象外');
});
t('異常系: 削減率 0% / 100%・改善後ミス率が高い', () => {
  const s = S(); s.modules.m02.reduction = 0; near(E.m02(s.modules.m02, s.settings).softSavingsYen, 0);
  s.modules.m02.reduction = 1; near(E.m02(s.modules.m02, s.settings).softSavingsYen, 15e6);
  s.modules.m04.errorAfter = 0.08;
  const r = E.m04(s.modules.m04, s.settings);
  assert.ok(r.totalEconomicYen < 0 && r.warnings.length === 1);
  assert.strictEqual(F.viewM04(r).cards.find(x => x.label === '年間品質損失削減効果').tone, 'neg');
});
t('異常系: 極端に大きい値・FTE 時間 0', () => {
  const s = S();
  ['m01', 'm02', 'm03', 'm04'].forEach(id => E.FIELDS[id].forEach(f => { s.modules[id][f.key] = f.pct ? 1 : 1e12; }));
  s.settings.fteHours = 0;
  const ev = E.evaluate(Object.assign(s, { selection: { m01: true, m02: true, m03: true, m04: true } }));
  const all = JSON.stringify([F.viewM01(ev.results.m01), F.viewM04(ev.results.m04), F.viewDashboard(ev)]);
  assert.ok(!/NaN|Infinity|undefined/.test(all));
  assert.strictEqual(F.viewM01(ev.results.m01).cards.find(x => x.label === '創出FTE').text, '—');
});
t('異常系: 不正な入力文字・負数・% の上限', () => {
  assert.strictEqual(E.sanitizeText('-5'), '5'); assert.strictEqual(E.sanitizeText('abc'), ''); assert.strictEqual(E.sanitizeText('１２３'), '123');
  const pctField = E.FIELDS.m02.find(f => f.key === 'reduction');
  assert.strictEqual(E.isValidFor(pctField, 1.01), false); assert.strictEqual(E.isValidFor(pctField, 1), true);
  assert.strictEqual(E.isValidFor(E.SETTINGS_FIELDS.find(f => f.key === 'fteHours'), 0), false);
});
t('保存データ破損 → 安全に初期化・不正な項目だけ戻す・共通設定参照（null）は保つ', () => {
  assert.deepStrictEqual(E.sanitizeState('壊れた'), E.defaultState());
  const st = E.sanitizeState({ settings: { avgRate: -1, company: 'A社', fteHours: 0 }, modules: { m01: { casesPerMonth: 'x', hourlyRate: null, minutesSaved: 20 }, m02: { reduction: 5 } },
    selection: { m01: 'yes', m02: true }, lastRoute: 'javascript:alert(1)' });
  assert.strictEqual(st.settings.avgRate, 5000); assert.strictEqual(st.settings.company, 'A社'); assert.strictEqual(st.settings.fteHours, 1800);
  assert.strictEqual(st.modules.m01.casesPerMonth, 1500); assert.strictEqual(st.modules.m01.minutesSaved, 20); assert.strictEqual(st.modules.m01.hourlyRate, null);
  assert.strictEqual(st.modules.m02.reduction, 0.3); assert.strictEqual(st.selection.m01, false); assert.strictEqual(st.selection.m02, true);
  assert.strictEqual(st.lastRoute, 'home');
});
t('共通設定の参照と個別上書き', () => {
  const s = S(); s.settings.avgRate = 6000;
  near(E.m01(s.modules.m01, s.settings).softSavingsYen, 3000 * 6000);
  s.modules.m01.hourlyRate = 4000;
  near(E.m01(s.modules.m01, s.settings).softSavingsYen, 3000 * 4000);
});
t('コピー文に画面と同じ値が入る（ダッシュボード）', () => {
  const s = S(); s.selection.m04 = true; s.settings.company = '例示株式会社';
  const ev = E.evaluate(s);
  const txt = F.reportDashboard(s, ev, new Date(2026, 10, 30, 9, 5));
  F.viewDashboard(ev).head.forEach(it => assert.ok(txt.includes(`・${it.label}：${it.text}`), it.label));
  ['企業名：例示株式会社', '部門名：（未入力）', '試算日時：2026年11月30日 09:05', '使用したモジュール：Cost of Poor Quality（品質損失）'].forEach(x => assert.ok(txt.includes(x), x));
  assert.ok(!/NaN|Infinity|undefined/.test(txt));
  ['m01', 'm02', 'm03', 'm04'].forEach(id => assert.ok(!/NaN|Infinity|undefined/.test(F.reportModule(id, s, ev))));
  assert.ok(F.reportInvestment(s, ev).includes('【シナリオ比較】'));
});
t('版の番号が app.js と sw.js でそろっている・事前キャッシュのファイルが全部ある', () => {
  const fs = require('fs'), path = require('path');
  const root = path.join(__dirname, '..');
  const app = fs.readFileSync(path.join(root, 'js/app.js'), 'utf8').match(/APP_VERSION = '([^']+)'/)[1];
  const sw = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');
  assert.strictEqual(sw.match(/const VERSION = '([^']+)'/)[1], app);
  sw.match(/const ASSETS = \[([\s\S]*?)\];/)[1].match(/'\.\/([^']*)'/g).map(x => x.slice(3, -1)).filter(Boolean)
    .forEach(a => assert.ok(fs.existsSync(path.join(root, a)), a));
});
console.log(`\n${n} 件すべて PASS`);
