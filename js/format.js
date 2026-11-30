/* Executive Impact — 表示用の整形とコピー文（丸めはここだけ）
 * 画面のカードとコピー文は、どちらも下の view*() が返す同じ文字を使う（表示とコピーが必ず一致する）。
 * 整数・万円の整形は ROI Simulator の js/format.js から写して使っている。
 */
(function (root, factory) {
  const isNode = typeof module === 'object' && module.exports;
  const api = factory(isNode ? require('./engine.js') : root.ImpactEngine);
  if (isNode) module.exports = api;
  else root.ImpactFormat = api;
})(typeof self !== 'undefined' ? self : this, function (E) {
  'use strict';

  const nfInt = new Intl.NumberFormat('ja-JP', { maximumFractionDigits: 0 });
  const nfInput = new Intl.NumberFormat('ja-JP', { maximumFractionDigits: 6 });
  const nfFixed = d => new Intl.NumberFormat('ja-JP', { minimumFractionDigits: d, maximumFractionDigits: d });
  const nf1 = nfFixed(1), nf2 = nfFixed(2);
  const nfUpTo1 = new Intl.NumberFormat('ja-JP', { maximumFractionDigits: 1 });
  const DASH = '—';

  /** 整数・3 桁区切り（四捨五入。-0 は 0） */
  function int(x) {
    if (x == null || !Number.isFinite(x)) return DASH;
    const r = Math.round(Math.abs(x));
    if (r === 0) return '0';
    return (x < 0 ? '-' : '') + nfInt.format(r);
  }
  function fixed(x, d) {
    if (x == null || !Number.isFinite(x)) return DASH;
    const s = (d === 1 ? nf1 : d === 2 ? nf2 : nfFixed(d)).format(x);
    return /^-0(\.0+)?$/.test(s) ? s.slice(1) : s;
  }
  const man = yen => (yen == null ? DASH : int(yen / E.YEN_PER_MAN));
  const yen = y => int(y);
  const hours = h => int(h);
  const fte = f => fixed(f, 2);
  /** 件数・回数（期待値なので小数 1 桁まで） */
  const count = c => {
    if (c == null || !Number.isFinite(c)) return DASH;
    const s = nfUpTo1.format(c);
    return /^-0$/.test(s) ? '0' : s;
  };
  /** 割合 0〜1 → 「60」（% は単位側） */
  const pct = r => (r == null ? DASH : nfUpTo1.format(r * 100));
  const input = v => nfInput.format(v);
  const toneOf = (value, text) => (text === '0' || text === DASH ? '' : value > 0 ? 'pos' : value < 0 ? 'neg' : '');

  function paybackYears(p) {
    if (p.status === 'unrecoverable') return { text: '回収不可', unit: '', tone: 'neg' };
    if (p.status === 'noInvestment') return { text: '初期投資なし', unit: '', tone: '' };
    return { text: fixed(p.years, 2), unit: '年', tone: '' };
  }
  function paybackMonths(p) {
    if (p.status === 'unrecoverable') return { text: '回収不可', unit: '', tone: 'neg' };
    if (p.status === 'noInvestment') return { text: '初期投資なし', unit: '', tone: '' };
    return { text: fixed(p.months, 1), unit: 'ヶ月', tone: '' };
  }
  function roi(r) {
    if (r.status === 'na') return { text: '算出対象外', unit: '', tone: '' };
    const t = fixed(r.pct, 1);
    return { text: t, unit: '%', tone: toneOf(r.pct, t === '0.0' ? '0' : t) };
  }
  const item = (label, text, unit, tone, key) => ({ key: key || label, label, text, unit: text === DASH ? '' : unit, tone: tone || '' });
  const moneyItem = (label, yenValue, signed, key) => {
    const t = man(yenValue);
    return item(label, t, '万円', signed ? toneOf(yenValue, t) : '', key);
  };

  // ===== 各モジュールの表示 =====
  function viewM01(r) {
    const d = r.detail;
    return {
      cards: [
        item('年間削減工数', hours(r.annualHoursCreated), '時間'),
        moneyItem('年間人件費換算効果', r.softSavingsYen),
        moneyItem('保守費控除後の年間効果', d.netYen, true),
        Object.assign({ key: '単純投資回収期間', label: '単純投資回収期間' }, paybackYears(d.payback)),
        item('創出FTE', fte(d.fte), 'FTE'),
      ],
      bars: [
        { key: 'benefit', label: '年間人件費換算効果', yen: r.softSavingsYen, color: 'good' },
        { key: 'initial', label: '初期開発・導入費', yen: d.initialYen, color: 'gray' },
        { key: 'annual', label: '年間運用・保守費', yen: d.annualCostYen, color: 'orange' },
      ],
    };
  }
  function viewM02(r) {
    const d = r.detail;
    return {
      cards: [
        item('会議1回あたりのコスト', yen(d.perMeetingCost), '円'),
        item('年間会議回数', count(d.meetings), '回'),
        moneyItem('年間会議コスト', d.annualCost),
        item('年間消費工数', hours(r.annualHoursConsumed), '時間'),
        item('年間削減工数', hours(r.annualHoursCreated), '時間'),
        moneyItem('年間人件費換算効果', r.softSavingsYen, true),
        item('創出FTE', fte(d.fte), 'FTE'),
      ],
      bars: [
        { key: 'before', label: '改善前の年間会議コスト', yen: d.annualCost, color: 'navy' },
        { key: 'after', label: '改善後の年間会議コスト', yen: d.afterCost, color: 'good' },
      ],
    };
  }
  function viewM03(r) {
    const d = r.detail;
    return {
      cards: [
        item('対象業務の年間総工数', hours(d.totalHours), '時間'),
        moneyItem('対象業務の年間総コスト', d.totalCost),
        item('年間創出工数', hours(r.annualHoursCreated), '時間'),
        moneyItem('年間改善効果', r.softSavingsYen, true),
        item('創出FTE', fte(d.fte), 'FTE'),
      ],
      categories: d.categories.map(c => ({
        key: c.key, label: c.label, enabled: c.enabled,
        savedHours: hours(c.savedHours), soft: man(c.soft),
      })),
      bars: d.ranking.map(c => ({ key: c.key, label: c.label, yen: c.soft, color: 'good' })),
      ranking: d.ranking.map((c, i) => ({ rank: i + 1, label: c.label, soft: man(c.soft), savedHours: hours(c.savedHours) })),
    };
  }
  function viewM04(r) {
    const d = r.detail;
    return {
      cards: [
        item('ミス1件あたりの総損失', yen(d.lossPerError), '円'),
        moneyItem('改善前年間品質損失', d.lossBefore),
        moneyItem('改善後年間品質損失', d.lossAfter),
        item('年間ミス削減件数', count(d.errorsReduced), '件', toneOf(d.errorsReduced, count(d.errorsReduced))),
        moneyItem('年間品質損失削減効果', d.lossReduction, true),
        moneyItem('年間人件費換算効果', r.softSavingsYen, true),
        moneyItem('年間直接損失削減効果', r.directSavingsYen, true),
        item('年間創出工数', hours(r.annualHoursCreated), '時間'),
        item('創出FTE', fte(d.fte), 'FTE'),
      ],
      bars: [
        { key: 'before', label: '改善前の年間品質損失', yen: d.lossBefore, color: 'bad' },
        { key: 'after', label: '改善後の年間品質損失', yen: d.lossAfter, color: 'good' },
      ],
    };
  }
  /** 投資効果（M05 と M06 で共通） */
  function viewInvest(inv) {
    return [
      moneyItem('理論上の年間改善効果', inv.theoreticalYen),
      item('効果実現率', pct(inv.realization), '%'),
      moneyItem('年間実現見込み効果', inv.realizedYen),
      moneyItem('年間純効果', inv.netYen, true),
      moneyItem('初年度純効果', inv.firstYearNetYen, true),
      Object.assign({ key: '単純投資回収期間', label: '単純投資回収期間' }, paybackMonths(inv.payback)),
      Object.assign({ key: '初年度ROI', label: '初年度ROI（総費用基準）' }, roi(inv.roi)),
      moneyItem('3年間累積純効果', inv.cum3, true),
      moneyItem('5年間累積純効果', inv.cum5, true),
    ];
  }
  function viewScenarios(list) {
    return list.map(s => ({
      key: s.key, label: s.label, rate: pct(s.realization),
      realized: man(s.realizedYen), net: man(s.netYen), netTone: toneOf(s.netYen, man(s.netYen)),
      payback: paybackMonths(s.payback), roi: roi(s.roi),
      cum3: man(s.cum3), cum3Tone: toneOf(s.cum3, man(s.cum3)), cum5: man(s.cum5), cum5Tone: toneOf(s.cum5, man(s.cum5)),
      cum5Yen: s.cum5,
    }));
  }
  const SERIES_LABELS = ['導入時', '1年目', '2年目', '3年目', '4年目', '5年目'];
  function viewSeries(series) { return series.map((v, i) => ({ label: SERIES_LABELS[i], yen: v, text: man(v) })); }

  /** ダッシュボードの主要指標（12.3 の順） */
  function viewDashboard(ev) {
    const inv = ev.invest;
    const head = [
      moneyItem('理論上の年間改善効果', inv.theoreticalYen),
      item('効果実現率', pct(inv.realization), '%'),
      moneyItem('年間実現見込み効果', inv.realizedYen),
      item('年間創出工数', hours(ev.hoursCreated), '時間'),
      item('実現率適用後の年間創出工数', hours(ev.realizedHours), '時間'),
      item('創出FTE（実現率適用後）', fte(ev.fte), 'FTE'),
      moneyItem('初期投資額', inv.initialYen),
      moneyItem('年間維持費', inv.annualCostYen),
      moneyItem('年間純効果', inv.netYen, true),
      moneyItem('初年度純効果', inv.firstYearNetYen, true),
      Object.assign({ key: '単純投資回収期間', label: '単純投資回収期間' }, paybackMonths(inv.payback)),
      Object.assign({ key: '初年度ROI', label: '初年度ROI（総費用基準）' }, roi(inv.roi)),
      moneyItem('3年間累積純効果', inv.cum3, true),
      moneyItem('5年間累積純効果', inv.cum5, true),
    ];
    const b = ev.breakdown;
    const breakdown = [
      moneyItem('A. 人件費換算効果（Soft Savings）', b.softYen, false, 'A'),
      moneyItem('B. 直接費用削減見込み', b.directYen, false, 'B'),
      moneyItem('C. 総合経済効果（A＋B）', b.totalYen, false, 'C'),
      moneyItem('D. 年間純経済効果（C×実現率−維持費）', b.netYen, true, 'D'),
    ];
    const moduleBars = ev.selectedIds.map(id => ({ key: id, label: E.MODULE_NAMES[id], yen: ev.results[id].totalEconomicYen, color: 'good' }));
    return { head, breakdown, moduleBars };
  }

  // ===== コピー文 =====
  function dateTime(d) {
    const p = n => String(n).padStart(2, '0');
    return `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日 ${p(d.getHours())}:${p(d.getMinutes())}`;
  }
  function header(title, settings, date, modules) {
    const v = x => (String(x || '').trim() || '（未入力）');
    return [
      `【${title}】Arise-One Executive Impact Simulator`,
      `企業名：${v(settings.company)}`,
      `部門名：${v(settings.department)}`,
      `プロジェクト名：${v(settings.project)}`,
      `試算日時：${dateTime(date || new Date())}`,
      `使用したモジュール：${modules.join('、')}`,
    ];
  }
  /** 入力条件（共通設定を使った項目は印を付ける） */
  function inputLines(id, mod, eff, opts) {
    const lines = [];
    E.FIELDS[id].forEach(f => {
      if (opts && opts.skip && opts.skip(f)) return;
      const ui = eff[f.key] / (f.factor || 1);
      const linked = f.link && mod[f.key] == null ? '（共通設定）' : '';
      lines.push(`・${f.label}：${input(ui)} ${f.unit}${linked}`);
    });
    return lines;
  }
  const itemLine = it => `・${it.label}：${it.text}${it.unit ? ' ' + it.unit : ''}`;
  const NOTE_LINES = [
    '※本試算は入力した仮定条件に基づく概算です。人件費換算効果および FTE は創出される労働時間の換算値であり、人員削減、実際の現金支出削減、利益増加を保証するものではありません。',
  ];

  function reportModule(id, state, ev, date) {
    const r = ev.results[id];
    const mod = state.modules[id];
    const view = { m01: viewM01, m02: viewM02, m03: viewM03, m04: viewM04 }[id](r);
    const lines = header(E.MODULE_NAMES[id], state.settings, date, [E.MODULE_NAMES[id]]);
    lines.push('', '【入力条件】');
    if (id === 'm03') {
      lines.push(...inputLines('m03', mod, r.inputs, { skip: f => !!f.group }));
      E.M03_CATEGORIES.forEach(c => {
        const on = mod[c.key + 'Enabled'] !== false;
        lines.push(`・${c.label}：${on ? `${input(r.inputs[c.key + 'Minutes'])} 分/人日・削減目標 ${input(r.inputs[c.key + 'Reduction'] * 100)} %` : '集計対象外（無効）'}`);
      });
    } else {
      lines.push(...inputLines(id, mod, r.inputs));
    }
    lines.push(`・年間実働時間（1 FTE）：${input(state.settings.fteHours)} 時間（共通設定）`);
    lines.push('', '【試算結果】', ...view.cards.map(itemLine));
    if (id === 'm03') {
      lines.push('', '【業務別の改善効果（大きい順）】');
      view.ranking.forEach(x => lines.push(`${x.rank}. ${x.label}：${x.soft} 万円（${x.savedHours} 時間）`));
    }
    if (id === 'm01') lines.push('', '※初期費用・年間維持費は個別試算用です。統合した投資効果は「投資条件・実現率（M05）」で算出します。');
    if (r.warnings.length) lines.push('', ...r.warnings.map(w => '※' + w));
    lines.push('', ...NOTE_LINES);
    return lines.join('\n');
  }

  function investConditionLines(ev, state) {
    const x = ev.m05, mod = state.modules.m05;
    const src = ev.mode === 'manual'
      ? `手動試算モード（理論上の年間改善効果 ${input(x.manualEffectYen / E.YEN_PER_MAN)} 万円）`
      : `モジュール集計モード（${ev.selectedIds.map(id => E.MODULE_NAMES[id]).join('、') || '未選択'}）`;
    return [
      `・効果の取得方法：${src}`,
      ...inputLines('m05', mod, x, { skip: f => f.key === 'manualEffectYen' }),
    ];
  }
  function scenarioLines(list) {
    return viewScenarios(list).map(s =>
      `・${s.label}（実現率 ${s.rate} %）：年間実現見込み ${s.realized} 万円／年間純効果 ${s.net} 万円／回収 ${s.payback.text}${s.payback.unit ? ' ' + s.payback.unit : ''}／初年度ROI ${s.roi.text}${s.roi.unit ? ' ' + s.roi.unit : ''}／3年累積 ${s.cum3} 万円／5年累積 ${s.cum5} 万円`);
  }
  const INVEST_NOTES = [
    '※初年度ROIは総費用（初期費用＋年間維持費）基準です。人件費換算効果を含むため、財務上のキャッシュフローによるROIとは異なります。',
    '※複数年累積効果は、年間効果および運用費用が一定であると仮定した単純計算です（割引率・税金・物価上昇は含みません）。',
  ];

  function reportInvestment(state, ev, date) {
    const lines = header(E.MODULE_NAMES.m05, state.settings, date, [E.MODULE_NAMES.m05].concat(ev.mode === 'modules' ? ev.selectedIds.map(id => E.MODULE_NAMES[id]) : []));
    lines.push('', '【投資条件】', ...investConditionLines(ev, state));
    if (ev.noSelection) {
      lines.push('', '集計対象のモジュールが未選択のため、投資効果は算出していません。');
    } else {
      lines.push('', '【試算結果】', ...viewInvest(ev.invest).map(itemLine));
      lines.push('', '【シナリオ比較】', ...scenarioLines(ev.scenarios));
    }
    lines.push('', ...NOTE_LINES, ...INVEST_NOTES);
    return lines.join('\n');
  }

  function reportDashboard(state, ev, date) {
    const used = ev.selectedIds.map(id => E.MODULE_NAMES[id]);
    const lines = header(E.MODULE_NAMES.m06, state.settings, date, used.length ? used : ['（集計対象なし）']);
    lines.push('', '【投資条件】', ...investConditionLines(ev, state));
    if (ev.noSelection) {
      lines.push('', '集計対象のモジュールが未選択のため、投資効果は算出していません。');
    } else {
      const v = viewDashboard(ev);
      lines.push('', '【主要指標】', ...v.head.map(itemLine));
      lines.push('', '【経済効果の内訳】', ...v.breakdown.map(itemLine));
      if (v.moduleBars.length) {
        lines.push('', '【モジュール別の年間改善効果】');
        v.moduleBars.forEach(b => lines.push(`・${b.label}：${man(b.yen)} 万円`));
      }
      lines.push('', '【シナリオ比較】', ...scenarioLines(ev.scenarios));
      const warn = ev.overlap.warnings.filter(w => w.level !== 'info');
      if (warn.length) {
        lines.push('', `【二重計上の確認】${ev.overlap.confirmed ? '重複がないことを確認済み' : '未確認'}`);
        warn.forEach(w => lines.push('・' + w.text));
      }
    }
    lines.push('', ...NOTE_LINES, '※複数の改善施策を集計する場合、同一業務の改善効果を二重計上しないよう確認してください。',
      '※直接費用削減見込みは試算値であり、実際に削減された支出額ではありません。', ...INVEST_NOTES);
    return lines.join('\n');
  }

  return {
    DASH, int, fixed, man, yen, hours, fte, count, pct, input, toneOf, paybackYears, paybackMonths, roi,
    viewM01, viewM02, viewM03, viewM04, viewInvest, viewScenarios, viewSeries, viewDashboard,
    dateTime, reportModule, reportInvestment, reportDashboard,
  };
});
