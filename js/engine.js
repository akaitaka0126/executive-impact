/* Executive Impact — Common Impact Engine（共通計算エンジン）
 * 画面に依存しない純粋な計算だけを置く。ブラウザでは window.ImpactEngine、Node では require('./engine.js')。
 * 決まり:
 *  - 金額の内部単位は「円」。万円への換算は表示側（format.js）。
 *  - 割合の内部表現は 0〜1。画面の 0〜100% との換算は画面側。
 *  - 途中計算では丸めない（年間ミス件数などの期待値も小数のまま）。
 *  - 該当しない値は null（0 と混同しない）。
 * 入力検証（sanitizeText / parseNumber）は ROI Simulator の js/calc.js から写して使っている（既存ファイルは変更していない）。
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ImpactEngine = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const YEN_PER_MAN = 10000;
  const MAX_INPUT = 1e12;

  // ===== 1. 入力項目の定義 =====
  // def … 内部値の初期値（null は「共通設定を参照」）。min/max/step … 画面（UI 単位）のスライダー範囲。
  // factor … 内部値 = 画面の値 × factor（万円は 10000、% は 0.01）。pct … 0〜100% に制限。link … 参照する共通設定。
  const SETTINGS_FIELDS = [
    { key: 'workDays',    label: '年間稼働日数',            unit: '日',   def: 240,   min: 0, max: 365,   step: 1 },
    { key: 'workWeeks',   label: '年間稼働週数',            unit: '週',   def: 48,    min: 0, max: 52,    step: 1 },
    { key: 'fteHours',    label: '年間実働時間（1 FTE）',   unit: '時間', def: 1800,  min: 0, max: 3000,  step: 10, positive: true },
    { key: 'rateGeneral', label: '一般社員の時間単価',      unit: '円/h', def: 4500,  min: 0, max: 30000, step: 100 },
    { key: 'rateManager', label: 'Manager・課長の時間単価', unit: '円/h', def: 8000,  min: 0, max: 30000, step: 100 },
    { key: 'rateExec',    label: '経営層・部長の時間単価',  unit: '円/h', def: 15000, min: 0, max: 50000, step: 100 },
    { key: 'avgRate',     label: '平均人件費',              unit: '円/h', def: 5000,  min: 0, max: 30000, step: 100 },
  ];
  const SETTINGS_TEXT = [
    { key: 'company',    label: '企業名' },
    { key: 'department', label: '部門名' },
    { key: 'project',    label: 'プロジェクト名' },
  ];

  const M03_CATEGORIES = [
    { key: 'mail',   label: 'メール・Teams対応',   minutes: 30, reduction: 0.2 },
    { key: 'search', label: 'ファイル・情報探索',  minutes: 15, reduction: 0.6 },
    { key: 'entry',  label: 'データ入力・転記',    minutes: 20, reduction: 0.7 },
    { key: 'docs',   label: '資料・報告書作成',    minutes: 30, reduction: 0.5 },
    { key: 'coord',  label: '確認・調整作業',      minutes: 15, reduction: 0.3 },
    { key: 'rework', label: 'ミス修正・手戻り',    minutes: 10, reduction: 0.4 },
  ];

  const FIELDS = {
    m01: [
      { key: 'casesPerMonth',  label: '月間対象件数',          unit: '件',   def: 1500, min: 0, max: 10000, step: 10 },
      { key: 'minutesSaved',   label: '1件あたりの純削減時間', unit: '分',   def: 10,   min: 0, max: 120,   step: 1 },
      { key: 'hourlyRate',     label: '時間あたり人件費',      unit: '円/h', def: null, min: 0, max: 30000, step: 100, link: 'avgRate' },
      { key: 'initialCostYen', label: '初期開発・導入費',      unit: '万円', def: 5e6,  min: 0, max: 10000, step: 10, factor: YEN_PER_MAN },
      { key: 'annualCostYen',  label: '年間運用・保守費',      unit: '万円', def: 1e6,  min: 0, max: 3000,  step: 1,  factor: YEN_PER_MAN },
    ],
    m02: [
      { key: 'execCount',      label: '経営層・部長の参加人数',  unit: '人',   def: 1,    min: 0, max: 30,    step: 1, group: 'roles' },
      { key: 'execRate',       label: '経営層・部長の時間単価',  unit: '円/h', def: null, min: 0, max: 50000, step: 100, link: 'rateExec', group: 'roles' },
      { key: 'mgrCount',       label: 'Manager・課長の参加人数', unit: '人',   def: 2,    min: 0, max: 30,    step: 1, group: 'roles' },
      { key: 'mgrRate',        label: 'Manager・課長の時間単価', unit: '円/h', def: null, min: 0, max: 30000, step: 100, link: 'rateManager', group: 'roles' },
      { key: 'staffCount',     label: '一般社員の参加人数',      unit: '人',   def: 7,    min: 0, max: 100,   step: 1, group: 'roles' },
      { key: 'staffRate',      label: '一般社員の時間単価',      unit: '円/h', def: null, min: 0, max: 30000, step: 100, link: 'rateGeneral', group: 'roles' },
      { key: 'perWeek',        label: '週あたりの会議回数',      unit: '回',   def: 4,    min: 0, max: 40,    step: 1 },
      { key: 'meetingMinutes', label: '1回の会議時間',           unit: '分',   def: 60,   min: 0, max: 180,   step: 5 },
      { key: 'prepMinutes',    label: '1人あたり準備・事後処理時間', unit: '分', def: 15, min: 0, max: 120,   step: 5 },
      { key: 'workWeeks',      label: '年間稼働週数',            unit: '週',   def: null, min: 0, max: 52,    step: 1, link: 'workWeeks' },
      { key: 'reduction',      label: '会議工数削減目標',        unit: '%',    def: 0.3,  min: 0, max: 100,   step: 1, factor: 0.01, pct: true },
    ],
    m03: [
      { key: 'employees', label: '対象社員数',   unit: '人',   def: 100,  min: 0, max: 1000,  step: 1 },
      { key: 'workDays',  label: '年間稼働日数', unit: '日',   def: null, min: 0, max: 365,   step: 1, link: 'workDays' },
      { key: 'avgRate',   label: '平均人件費',   unit: '円/h', def: null, min: 0, max: 30000, step: 100, link: 'avgRate' },
    ].concat(...M03_CATEGORIES.map(c => [
      { key: c.key + 'Minutes',   label: c.label + '（1人1日）', unit: '分', def: c.minutes,   min: 0, max: 180, step: 1, group: c.key },
      { key: c.key + 'Reduction', label: c.label + 'の削減目標', unit: '%',  def: c.reduction, min: 0, max: 100, step: 1, factor: 0.01, pct: true, group: c.key },
    ])),
    m04: [
      { key: 'monthlyCases',  label: '月間処理件数',             unit: '件',   def: 2000, min: 0, max: 10000,  step: 10 },
      { key: 'errorBefore',   label: '改善前ミス発生率',         unit: '%',    def: 0.05, min: 0, max: 100,    step: 0.5, factor: 0.01, pct: true },
      { key: 'errorAfter',    label: '改善後ミス発生率',         unit: '%',    def: 0.01, min: 0, max: 100,    step: 0.5, factor: 0.01, pct: true },
      { key: 'reworkMinutes', label: '1件あたりの再処理時間',    unit: '分',   def: 45,   min: 0, max: 240,    step: 1 },
      { key: 'people',        label: '再処理に関与する人数',     unit: '人',   def: 2,    min: 0, max: 30,     step: 1 },
      { key: 'avgRate',       label: '平均人件費',               unit: '円/h', def: null, min: 0, max: 30000,  step: 100, link: 'avgRate' },
      { key: 'directLossYen', label: 'ミス1件あたりの直接損失',  unit: '円',   def: 3000, min: 0, max: 100000, step: 100 },
    ],
    m05: [
      { key: 'manualEffectYen', label: '理論上の年間改善効果（手動）', unit: '万円', def: 1e7, min: 0, max: 100000, step: 10, factor: YEN_PER_MAN },
      { key: 'initialCostYen',  label: '初期開発・導入費',   unit: '万円', def: 5e6, min: 0, max: 10000, step: 10, factor: YEN_PER_MAN },
      { key: 'annualCostYen',   label: '年間運用・保守費',   unit: '万円', def: 1e6, min: 0, max: 3000,  step: 1,  factor: YEN_PER_MAN },
      { key: 'realization',     label: '効果実現率',         unit: '%',    def: 0.6, min: 0, max: 100,   step: 1,  factor: 0.01, pct: true },
      { key: 'scenarioLow',     label: '保守的シナリオの実現率', unit: '%', def: 0.3, min: 0, max: 100,  step: 1,  factor: 0.01, pct: true, group: 'scenario' },
      { key: 'scenarioMid',     label: '標準シナリオの実現率',   unit: '%', def: 0.6, min: 0, max: 100,  step: 1,  factor: 0.01, pct: true, group: 'scenario' },
      { key: 'scenarioHigh',    label: '楽観的シナリオの実現率', unit: '%', def: 0.9, min: 0, max: 100,  step: 1,  factor: 0.01, pct: true, group: 'scenario' },
    ],
  };
  const MODULE_IDS = ['m01', 'm02', 'm03', 'm04'];
  const MODULE_NAMES = {
    m01: 'Basic ROI（基本投資対効果）', m02: 'Meeting Cost（会議コスト）', m03: 'Organizational Productivity（組織生産性）',
    m04: 'Cost of Poor Quality（品質損失）', m05: 'Investment & Realistic ROI（投資条件・実現率）', m06: 'Executive Dashboard（経営統合分析）',
  };

  // ===== 2. 入力検証（ROI Simulator から再利用） =====
  function isValidValue(v) { return typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= MAX_INPUT; }
  function sanitizeText(text) {
    let s = String(text == null ? '' : text)
      .replace(/[０-９]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xFEE0))
      .replace(/[．。]/g, '.')
      .replace(/[^0-9.]/g, '');
    const i = s.indexOf('.');
    if (i >= 0) s = s.slice(0, i + 1) + s.slice(i + 1).replace(/\./g, '');
    return s;
  }
  function parseNumber(text) {
    const s = sanitizeText(text);
    if (s === '' || s === '.') return { ok: false, empty: true, value: null, reason: 'empty' };
    const v = Number(s);
    if (!Number.isFinite(v)) return { ok: false, empty: false, value: null, reason: 'invalid' };
    if (v > MAX_INPUT) return { ok: false, empty: false, value: null, reason: 'tooLarge' };
    return { ok: true, empty: false, value: v, reason: null };
  }
  /** 項目の決まり（% は 0〜1、正の値が必要な項目）に合うか（内部値で判定） */
  function isValidFor(field, v) {
    if (!isValidValue(v)) return false;
    if (field.pct && v > 1) return false;
    if (field.positive && !(v > 0)) return false;
    return true;
  }

  // ===== 3. 既定値・保存データの検査 =====
  function defaultSettings() {
    const s = {};
    SETTINGS_TEXT.forEach(f => { s[f.key] = ''; });
    SETTINGS_FIELDS.forEach(f => { s[f.key] = f.def; });
    s.currency = 'JPY';
    return s;
  }
  function defaultModule(id) {
    const m = {};
    FIELDS[id].forEach(f => { m[f.key] = f.def; });
    if (id === 'm03') M03_CATEGORIES.forEach(c => { m[c.key + 'Enabled'] = true; });
    if (id === 'm05') m.mode = 'modules';
    return m;
  }
  function defaultState() {
    return {
      settings: defaultSettings(),
      modules: { m01: defaultModule('m01'), m02: defaultModule('m02'), m03: defaultModule('m03'), m04: defaultModule('m04'), m05: defaultModule('m05') },
      selection: { m01: false, m02: false, m03: false, m04: false },   // 初期状態はすべて未選択（二重計上防止）
      overlapCheck: { signature: '', confirmed: false },
      lastRoute: 'home',
    };
  }
  /** 外から来たデータを検査し、不正な項目だけ初期値に戻す（null＝共通設定参照は正当な値） */
  function sanitizeState(raw) {
    const d = defaultState();
    if (!raw || typeof raw !== 'object') return d;
    const rs = raw.settings || {};
    SETTINGS_TEXT.forEach(f => { if (typeof rs[f.key] === 'string') d.settings[f.key] = rs[f.key].slice(0, 80); });
    SETTINGS_FIELDS.forEach(f => { if (isValidFor(f, rs[f.key])) d.settings[f.key] = rs[f.key]; });
    const rm = raw.modules || {};
    Object.keys(FIELDS).forEach(id => {
      const src = rm[id] || {};
      FIELDS[id].forEach(f => {
        const v = src[f.key];
        if (v === null && f.link) d.modules[id][f.key] = null;
        else if (isValidFor(f, v)) d.modules[id][f.key] = v;
      });
    });
    M03_CATEGORIES.forEach(c => { const v = (rm.m03 || {})[c.key + 'Enabled']; if (typeof v === 'boolean') d.modules.m03[c.key + 'Enabled'] = v; });
    if (rm.m05 && (rm.m05.mode === 'manual' || rm.m05.mode === 'modules')) d.modules.m05.mode = rm.m05.mode;
    const sel = raw.selection || {};
    MODULE_IDS.forEach(id => { if (typeof sel[id] === 'boolean') d.selection[id] = sel[id]; });
    if (raw.overlapCheck && typeof raw.overlapCheck.signature === 'string' && typeof raw.overlapCheck.confirmed === 'boolean') d.overlapCheck = raw.overlapCheck;
    if (typeof raw.lastRoute === 'string' && /^(home|m0[1-6]|settings)$/.test(raw.lastRoute)) d.lastRoute = raw.lastRoute;
    return d;
  }

  /** 実際に使う値（個別上書き値、なければ共通設定、なければ初期値） */
  function effective(id, mod, settings) {
    const out = {};
    FIELDS[id].forEach(f => {
      const v = mod[f.key];
      out[f.key] = v != null ? v : (f.link ? settings[f.link] : f.def);
    });
    return out;
  }

  // ===== 4. 共通の計算部品 =====
  const annualize = monthly => monthly * 12;
  const minutesToHours = min => min / 60;
  const laborCost = (hours, rate) => hours * rate;
  const applyRate = (value, rate) => value * rate;
  /** FTE 換算。年間実働時間が 0 以下なら算出しない（null） */
  const toFte = (hours, fteHours) => (hours == null || !(fteHours > 0)) ? null : hours / fteHours;
  const netAnnual = (annualEffect, annualCost) => annualEffect - annualCost;
  /** 単純投資回収期間 */
  function payback(initialYen, netYen) {
    if (!(netYen > 0)) return { status: 'unrecoverable', years: null, months: null };
    if (initialYen === 0) return { status: 'noInvestment', years: 0, months: 0 };
    const years = initialYen / netYen;
    return { status: 'ok', years, months: years * 12 };
  }
  /** 初年度 ROI（総費用基準）。分母が 0 なら算出対象外 */
  function roiFirstYear(firstYearNetYen, initialYen, annualCostYen) {
    const denom = initialYen + annualCostYen;
    if (!(denom > 0)) return { status: 'na', pct: null };
    return { status: 'ok', pct: firstYearNetYen / denom * 100 };
  }
  const cumulative = (netYen, initialYen, years) => netYen * years - initialYen;
  const sumNullable = vals => { const xs = vals.filter(v => v != null); return xs.length ? xs.reduce((a, b) => a + b, 0) : null; };

  function result(moduleId, o) {
    return Object.assign({
      moduleId, annualHoursConsumed: null, annualHoursCreated: null, softSavingsYen: null,
      directSavingsYen: null, totalEconomicYen: null, inputs: {}, warnings: [], detail: {},
    }, o);
  }

  // ===== 5. 各モジュール =====
  function m01(mod, s) {
    const x = effective('m01', mod, s);
    const hours = annualize(x.casesPerMonth) * x.minutesSaved / 60;
    const soft = laborCost(hours, x.hourlyRate);
    const net = netAnnual(soft, x.annualCostYen);
    return result('m01', {
      annualHoursCreated: hours, softSavingsYen: soft, totalEconomicYen: soft, inputs: x,
      detail: { netYen: net, initialYen: x.initialCostYen, annualCostYen: x.annualCostYen, payback: payback(x.initialCostYen, net), fte: toFte(hours, s.fteHours) },
    });
  }

  function m02(mod, s) {
    const x = effective('m02', mod, s);
    const people = x.execCount + x.mgrCount + x.staffCount;
    const ratePerHour = x.execCount * x.execRate + x.mgrCount * x.mgrRate + x.staffCount * x.staffRate;
    const perMeetingHours = people * minutesToHours(x.meetingMinutes + x.prepMinutes);
    const perMeetingCost = ratePerHour * minutesToHours(x.meetingMinutes + x.prepMinutes);
    const meetings = x.perWeek * x.workWeeks;
    const annualHours = perMeetingHours * meetings;
    const annualCost = perMeetingCost * meetings;
    const savedHours = applyRate(annualHours, x.reduction);
    const soft = applyRate(annualCost, x.reduction);
    const warnings = [];
    if (people === 0) warnings.push('参加者が 0 人のため、会議コストは 0 です。');
    return result('m02', {
      annualHoursConsumed: annualHours, annualHoursCreated: savedHours, softSavingsYen: soft, totalEconomicYen: soft, inputs: x, warnings,
      detail: { people, ratePerHour, perMeetingHours, perMeetingCost, meetings, annualCost, afterCost: annualCost - soft, fte: toFte(savedHours, s.fteHours) },
    });
  }

  function m03(mod, s) {
    const x = effective('m03', mod, s);
    const cats = M03_CATEGORIES.map(c => {
      const enabled = mod[c.key + 'Enabled'] !== false;
      const minutes = x[c.key + 'Minutes'], reduction = x[c.key + 'Reduction'];
      const hours = x.employees * x.workDays * minutes / 60;
      const cost = laborCost(hours, x.avgRate);
      const saved = applyRate(hours, reduction);
      return { key: c.key, label: c.label, enabled, minutes, reduction, hours, cost, savedHours: saved, soft: laborCost(saved, x.avgRate) };
    });
    const on = cats.filter(c => c.enabled);
    const totalHours = on.reduce((a, c) => a + c.hours, 0);
    const totalCost = on.reduce((a, c) => a + c.cost, 0);
    const saved = on.reduce((a, c) => a + c.savedHours, 0);
    const soft = on.reduce((a, c) => a + c.soft, 0);
    const warnings = [];
    if (!on.length) warnings.push('有効な業務カテゴリーがありません。');
    const ranking = on.slice().sort((a, b) => b.soft - a.soft);
    return result('m03', {
      annualHoursConsumed: totalHours, annualHoursCreated: saved, softSavingsYen: soft, totalEconomicYen: soft, inputs: x, warnings,
      detail: { categories: cats, ranking, totalHours, totalCost, fte: toFte(saved, s.fteHours) },
    });
  }

  function m04(mod, s) {
    const x = effective('m04', mod, s);
    const annualCases = annualize(x.monthlyCases);
    const errorsBefore = annualCases * x.errorBefore;
    const errorsAfter = annualCases * x.errorAfter;
    const errorsReduced = errorsBefore - errorsAfter;
    const reworkHoursPerError = minutesToHours(x.reworkMinutes) * x.people;
    const laborPerError = reworkHoursPerError * x.avgRate;
    const lossPerError = laborPerError + x.directLossYen;
    const lossBefore = errorsBefore * lossPerError;
    const lossAfter = errorsAfter * lossPerError;
    const hoursCreated = errorsReduced * reworkHoursPerError;
    const direct = errorsReduced * x.directLossYen;
    const soft = laborCost(hoursCreated, x.avgRate);
    const warnings = [];
    if (x.errorAfter > x.errorBefore) warnings.push('改善後のミス発生率が改善前より高いため、改善効果はマイナスです。');
    return result('m04', {
      annualHoursConsumed: errorsBefore * reworkHoursPerError, annualHoursCreated: hoursCreated,
      softSavingsYen: soft, directSavingsYen: direct, totalEconomicYen: soft + direct, inputs: x, warnings,
      detail: { annualCases, errorsBefore, errorsAfter, errorsReduced, laborPerError, lossPerError, lossBefore, lossAfter,
                lossReduction: lossBefore - lossAfter, fte: toFte(hoursCreated, s.fteHours) },
    });
  }

  // ===== 6. 投資条件・実現率（M05） =====
  function investment(theoreticalYen, inv) {
    const realized = applyRate(theoreticalYen, inv.realization);
    const net = netAnnual(realized, inv.annualCostYen);
    const firstYearNet = net - inv.initialCostYen;
    return {
      theoreticalYen, realization: inv.realization, realizedYen: realized,
      initialYen: inv.initialCostYen, annualCostYen: inv.annualCostYen, netYen: net, firstYearNetYen: firstYearNet,
      payback: payback(inv.initialCostYen, net), roi: roiFirstYear(firstYearNet, inv.initialCostYen, inv.annualCostYen),
      cum3: cumulative(net, inv.initialCostYen, 3), cum5: cumulative(net, inv.initialCostYen, 5),
      series: [0, 1, 2, 3, 4, 5].map(y => cumulative(net, inv.initialCostYen, y)),
    };
  }
  function scenarios(theoreticalYen, inv, rates) {
    return [['low', '保守的', rates.low], ['mid', '標準', rates.mid], ['high', '楽観的', rates.high]].map(([key, label, r]) =>
      Object.assign({ key, label }, investment(theoreticalYen, Object.assign({}, inv, { realization: r }))));
  }

  // ===== 7. 集計・二重計上の警告 =====
  function aggregate(results) {
    return {
      modules: results.map(r => r.moduleId),
      theoreticalYen: results.reduce((a, r) => a + (r.totalEconomicYen || 0), 0),
      softSavingsYen: sumNullable(results.map(r => r.softSavingsYen)),
      directSavingsYen: sumNullable(results.map(r => r.directSavingsYen)),
      hoursCreated: sumNullable(results.map(r => r.annualHoursCreated)),
    };
  }

  function overlapWarnings(selection, m03mod) {
    const w = [];
    const on = k => m03mod[k + 'Enabled'] !== false;
    const picked = MODULE_IDS.filter(id => selection[id]);
    if (selection.m01 && selection.m03) {
      w.push({ level: 'warn', text: 'Basic ROI と組織生産性：Basic ROI の対象業務が、組織生産性のカテゴリー（資料・報告書作成、データ入力・転記など）と同じ業務を含んでいないか確認してください。' });
    }
    if (selection.m02 && selection.m03 && (on('docs') || on('mail'))) {
      w.push({ level: 'warn', text: '会議コストと組織生産性：会議の準備・事後処理の時間が、組織生産性の「資料・報告書作成」「メール・Teams対応」と重複していないか確認してください。' });
    }
    if (selection.m03 && selection.m04 && on('rework')) {
      w.push({ level: 'strong', text: '【重複の可能性が高い】組織生産性の「ミス修正・手戻り」と品質損失（COPQ）の再処理人件費は、同じ時間を数えている可能性があります。どちらか一方を集計から外してください（例：組織生産性の「ミス修正・手戻り」を無効にする）。' });
    }
    if (picked.length >= 2 && !w.length) {
      w.push({ level: 'warn', text: '複数のモジュールを集計しています。同じ業務の改善効果を重ねて数えていないか確認してください。' });
    }
    if (selection.m01) {
      w.push({ level: 'info', text: 'Basic ROI の初期費用・年間維持費は集計に使いません。投資費用は「投資条件・実現率（M05）」で一元管理します。' });
    }
    return w;
  }
  /** 重複確認チェックの対象（選択とカテゴリーが変わったら確認し直す） */
  function overlapSignature(selection, m03mod) {
    return MODULE_IDS.filter(id => selection[id]).join(',') + '|' + M03_CATEGORIES.filter(c => m03mod[c.key + 'Enabled'] !== false).map(c => c.key).join(',');
  }

  // ===== 8. 全体（M05 と M06 が使う） =====
  function evaluate(state) {
    const s = state.settings;
    const results = { m01: m01(state.modules.m01, s), m02: m02(state.modules.m02, s), m03: m03(state.modules.m03, s), m04: m04(state.modules.m04, s) };
    const selectedIds = MODULE_IDS.filter(id => state.selection[id]);
    const agg = aggregate(selectedIds.map(id => results[id]));
    const x5 = effective('m05', state.modules.m05, s);
    const mode = state.modules.m05.mode;
    const inv = { initialCostYen: x5.initialCostYen, annualCostYen: x5.annualCostYen, realization: x5.realization };
    const noSelection = mode === 'modules' && selectedIds.length === 0;
    const theoretical = mode === 'manual' ? x5.manualEffectYen : agg.theoreticalYen;
    const invest = noSelection ? null : investment(theoretical, inv);
    const scen = noSelection ? null : scenarios(theoretical, inv, { low: x5.scenarioLow, mid: x5.scenarioMid, high: x5.scenarioHigh });
    const hours = mode === 'manual' ? null : agg.hoursCreated;
    const realizedHours = hours == null ? null : applyRate(hours, x5.realization);
    const warnings = overlapWarnings(state.selection, state.modules.m03);
    const signature = overlapSignature(state.selection, state.modules.m03);
    const needsCheck = warnings.some(w => w.level !== 'info');
    const confirmed = needsCheck && state.overlapCheck.signature === signature && state.overlapCheck.confirmed;
    return {
      results, selectedIds, aggregate: agg, mode, m05: x5, noSelection, invest, scenarios: scen,
      hoursCreated: hours, realizedHours, fte: toFte(realizedHours, s.fteHours),
      breakdown: noSelection ? null : {
        softYen: mode === 'manual' ? null : agg.softSavingsYen,
        directYen: mode === 'manual' ? null : agg.directSavingsYen,
        totalYen: theoretical,
        netYen: invest.netYen,
      },
      overlap: { warnings, signature, needsCheck, confirmed },
    };
  }

  return {
    YEN_PER_MAN, MAX_INPUT, SETTINGS_FIELDS, SETTINGS_TEXT, FIELDS, M03_CATEGORIES, MODULE_IDS, MODULE_NAMES,
    isValidValue, isValidFor, sanitizeText, parseNumber,
    defaultSettings, defaultModule, defaultState, sanitizeState, effective,
    annualize, minutesToHours, laborCost, applyRate, toFte, netAnnual, payback, roiFirstYear, cumulative,
    m01, m02, m03, m04, investment, scenarios, aggregate, overlapWarnings, overlapSignature, evaluate,
  };
});
