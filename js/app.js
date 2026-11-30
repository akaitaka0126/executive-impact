/* Executive Impact — 画面の組み立て（ホーム・M01〜M06・設定）、保存、画面遷移、オフライン
 * 計算は engine.js、整形とコピー文は format.js、部品は ui.js。ここはそれらをつなぐだけ。
 */
(function () {
  'use strict';
  const E = window.ImpactEngine;
  const F = window.ImpactFormat;
  const U = window.ImpactUI;
  const h = U.h;

  /** ★更新したら sw.js の VERSION と同じ値にそろえる */
  const APP_VERSION = '1.1.0';
  /** 保存の名前（ROI Simulator の「roi-simulator.state」とは別） */
  const STORAGE_KEY = 'executive-impact.state';
  /** 起動画面を出した印（sessionStorage・index.html の先頭の 1 行と同じ名前）。入力の保存とは別で、計算には使わない */
  const SPLASH_KEY = 'executive-impact.splash';
  const SCHEMA = 1;

  // ===== 1. 保存（端末内の localStorage だけ・スキーマ版つき） =====
  const Store = {
    load() {
      let raw = null;
      try { raw = localStorage.getItem(STORAGE_KEY); } catch (e) { return null; }
      if (raw == null) return null;
      try {
        const d = JSON.parse(raw);
        if (!d || typeof d !== 'object' || d.v !== SCHEMA) throw new Error('schema');
        return E.sanitizeState(d.data);
      } catch (e) {
        try { localStorage.removeItem(STORAGE_KEY); } catch (_) { /* 何もしない */ }
        return null;                                   // 壊れていたら初期状態で始める
      }
    },
    save(st) {
      try { localStorage.setItem(STORAGE_KEY, JSON.stringify({ v: SCHEMA, savedAt: new Date().toISOString(), data: st })); } catch (e) { /* 保存できなくても計算は続ける */ }
    },
  };
  let state = Store.load() || E.defaultState();
  const save = () => Store.save(state);

  // ===== 2. 画面遷移（#/home, #/m01 … #/m06, #/settings） =====
  const ROUTES = ['home', 'm01', 'm02', 'm03', 'm04', 'm05', 'm06', 'settings'];
  const TITLE = { m01: 'Basic ROI', m02: 'Meeting Cost', m03: 'Productivity', m04: 'COPQ', m05: 'Investment', m06: 'Dashboard', settings: 'Settings' };
  const SUB = { m01: '基本投資対効果', m02: '会議コスト', m03: '組織生産性', m04: '品質損失', m05: '投資条件・実現率', m06: '経営統合分析', settings: '企業・部門・人件費設定' };
  const SVG = s => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${s}</svg>`;
  const ICON = {
    m01: SVG('<rect x="5" y="3" width="14" height="18" rx="2"/><rect x="8" y="6" width="8" height="3" rx=".5"/><path d="M8.5 13h.01M12 13h.01M15.5 13h.01M8.5 16.5h.01M12 16.5h.01M15.5 16.5h.01"/>'),
    m02: SVG('<circle cx="9" cy="8" r="3"/><path d="M3.5 19c.6-3 2.8-5 5.5-5s4.9 2 5.5 5"/><circle cx="17" cy="9" r="2.3"/><path d="M15.8 14.2c2.3.2 4 1.9 4.6 4.8"/>'),
    m03: SVG('<rect x="3.5" y="4" width="6" height="6" rx="1.5"/><rect x="14.5" y="14" width="6" height="6" rx="1.5"/><path d="M6.5 10v3.5a2 2 0 0 0 2 2h6"/>'),
    m04: SVG('<path d="M12 3l7 3v5.5c0 4.3-3 7.7-7 9.5-4-1.8-7-5.2-7-9.5V6z"/><path d="M9 12l2.2 2.2L15.5 10"/>'),
    m05: SVG('<path d="M4 7h9M17 7h3M4 12h3M11 12h9M4 17h11M19 17h1"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="12" r="2"/><circle cx="17" cy="17" r="2"/>'),
    m06: SVG('<path d="M4 20v-5M9 20v-8M14 20v-6M19 20V8"/><path d="M4 10l5-4 5 3 6-5"/>'),
    settings: SVG('<circle cx="12" cy="12" r="3"/><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M5.3 18.7l2.1-2.1M16.6 7.4l2.1-2.1"/>'),
  };
  const icon = key => { const s = h('span'); s.innerHTML = ICON[key]; return s.firstChild; };

  const root = document.getElementById('app');
  let current = null;
  function routeFromHash() { const m = location.hash.match(/^#\/([a-z0-9]+)/); return m && ROUTES.includes(m[1]) ? m[1] : null; }
  function render() {
    const route = routeFromHash() || 'home';
    state.lastRoute = route;                        // 最終使用画面を保存
    save();
    current = SCREENS[route]();
    root.replaceChildren(...current.nodes);
    if (current.update) current.update();
    document.title = (route === 'home' ? '' : TITLE[route] + '｜') + 'Executive Impact';
    window.scrollTo(0, 0);
  }
  /** 入力が変わったら保存して、今の画面の結果だけを描き直す（入力欄は作り直さないので打鍵が途切れない） */
  function changed() { save(); if (current && current.update) current.update(); }

  // ===== 3. 共通の部品 =====
  function topbar(route) {
    const right = route === 'm06'
      ? h('a', { class: 'nav-btn', href: '#/settings', text: '設定' })
      : h('a', { class: 'nav-btn primary', href: '#/m06', text: 'ダッシュボード' });
    return h('header', { class: 'topbar' }, h('div', { class: 'topbar-inner' },
      h('a', { class: 'nav-btn', href: '#/home', text: '← ホーム' }),
      h('div', { class: 'topbar-title', text: `${TITLE[route]}｜${SUB[route]}` }),
      right));
  }
  const panel = (title, ...kids) => h('section', { class: 'panel' }, title ? h('h2', null, title) : null, ...kids);
  const wrap = (...kids) => h('div', { class: 'wrap' }, ...kids);
  const fieldsBox = list => h('div', { class: 'fields' }, list.map(x => x.el));
  function moduleField(id, f, hint) {
    return U.numberField({
      field: f, hint,
      read: () => E.effective(id, state.modules[id], state.settings)[f.key],
      write: v => { state.modules[id][f.key] = v; },
      isLinked: f.link ? () => state.modules[id][f.key] == null : undefined,
      onChange: changed,
    });
  }
  const fieldsOf = (id, pred) => E.FIELDS[id].filter(pred || (() => true));
  async function doCopy(text) {
    const ok = await U.copyText(text);
    if (ok) U.toast('試算結果をコピーしました');      // 成功したときだけ完了を出す
    else U.toast('コピーできませんでした。もう一度お試しください', true);
  }
  function actions(getText, onReset, resetLabel) {
    return h('div', { class: 'actions' },
      h('button', { type: 'button', class: 'btn btn-secondary', dataset: { action: 'reset' }, text: resetLabel || 'リセット', onclick: onReset }),
      h('button', { type: 'button', class: 'btn btn-primary', dataset: { action: 'copy' }, text: '試算結果をコピー', onclick: () => doCopy(getText()) }));
  }
  function resetModule(id) {
    if (!window.confirm(`「${TITLE[id]}｜${SUB[id]}」の入力を初期値に戻します。よろしいですか？\n※他のモジュールと共通設定はそのまま残ります。`)) return;
    state.modules[id] = E.defaultModule(id);
    render();
  }
  const NOTE = {
    main: '本アプリは、入力された仮定条件に基づいて業務改善および投資効果を試算するシミュレーターです。人件費換算効果およびFTEは、創出される労働時間の換算値であり、人員削減、実際の現金支出削減、利益増加を保証するものではありません。',
    dup: '複数の改善施策を集計する場合、同一業務の改善効果を二重計上しないよう確認してください。',
    fte: 'FTEは年間実働時間を基準とした労働力の換算値であり、削減可能な社員数を示すものではありません。',
    cum: '複数年累積効果は、年間効果および運用費用が一定であると仮定した単純計算です。',
    roi: '初年度ROIは総費用（初期開発・導入費＋年間運用・保守費）基準です。人件費換算効果を含む場合、財務上のキャッシュフローによるROIとは異なります。',
    local: '入力内容はこの端末の中だけに保存され、外部へは送信されません。',
  };
  const notes = (...keys) => h('section', { class: 'notes', 'aria-label': '注意事項' },
    keys.map(k => h('p', { text: NOTE[k] || k })),
    h('p', { class: 'meta', text: `${NOTE.local}　Executive Edition v${APP_VERSION}` }));
  const intro = text => h('p', { class: 'intro', text });
  const tone = yen => (yen < 0 ? 'neg' : '');

  // ===== 4. 画面 =====
  const SCREENS = {};

  SCREENS.home = () => {
    const ev = E.evaluate(state);
    const val = id => {
      if (id === 'm05') return ev.invest ? ['年間純効果 ', F.man(ev.invest.netYen), ' 万円', tone(ev.invest.netYen)] : ['集計対象 未選択', '', '', ''];
      if (id === 'm06') return [`集計対象 ${ev.selectedIds.length} モジュール`, '', '', ''];
      const r = ev.results[id];
      return ['年間効果 ', F.man(r.totalEconomicYen), ' 万円', tone(r.totalEconomicYen)];
    };
    const tile = id => {
      const [a, b, c, cls] = val(id);
      return h('a', { class: 'tile' + (id === 'm06' ? ' dash' : ''), href: '#/' + id, dataset: { route: id } },
        icon(id), h('div', { class: 'en', text: TITLE[id] === 'Productivity' ? 'Productivity' : TITLE[id] }), h('div', { class: 'jp', text: SUB[id] }),
        h('div', { class: 'val' }, a, b ? h('b', { class: cls || null, text: b }) : null, c));
    };
    return {
      nodes: [wrap(
        h('div', { class: 'hero' },
          h('div', { class: 'brand', text: 'ARISE-ONE' }),
          h('h1', { text: 'Executive Impact' }),
          h('div', { class: 'ja', text: '経営資源最適化シミュレーター' }),
          h('div', { class: 'edition' }, h('span', { text: `Executive Edition / V${APP_VERSION.replace(/\.0$/, '')}` }),
            h('span', { text: state.settings.company ? state.settings.company + (state.settings.department ? '・' + state.settings.department : '') : '' }))),
        h('nav', { class: 'tiles', 'aria-label': 'モジュール' }, ['m01', 'm02', 'm03', 'm04', 'm05', 'm06'].map(tile)),
        h('a', { class: 'row-link', href: '#/settings', dataset: { route: 'settings' } },
          h('span', { style: 'display:flex;align-items:center;gap:10px' }, icon('settings'),
            h('span', null, '企業・部門・人件費設定', h('small', { text: '稼働日数・時間単価などの共通設定' }))),
          h('span', { text: '›' })),
        notes('main', 'dup', 'fte', 'cum'),
        h('div', { class: 'footer-sign', text: 'Designed by Arise-One' }))],
    };
  };

  /** M01〜M04 の共通の形 */
  function moduleScreen(id, o) {
    const results = h('div'), chart = h('div'), extra = h('div');
    return {
      nodes: [topbar(id), wrap(
        intro(o.intro),
        ...o.inputs,
        panel('試算結果', results),
        o.extra ? extra : null,
        panel(o.chartTitle, h('p', { class: 'lead', text: '単位：万円。入力に連動して変わります。' }), chart),
        actions(() => F.reportModule(id, state, E.evaluate(state)), () => resetModule(id), 'リセット'),
        notes(...o.notes))],
      update() {
        const ev = E.evaluate(state);
        const r = ev.results[id];
        const v = o.view(r);
        results.replaceChildren(...r.warnings.map(w => U.notice('warn', w)), U.cards(v.cards));
        chart.replaceChildren(U.hbars(v.bars));
        if (o.extra) extra.replaceChildren(...o.extra(v, r));
      },
    };
  }

  SCREENS.m01 = () => moduleScreen('m01', {
    intro: '個別の業務・システムについて、削減工数・人件費換算効果・投資回収期間・創出FTEを試算します。ROI Simulator と同じ計算です。',
    inputs: [panel('試算条件', fieldsBox(fieldsOf('m01').map(f => moduleField('m01', f,
      f.key === 'minutesSaved' ? '新たに発生する作業時間を差し引いた、実質的な削減時間を入力してください。'
        : f.key === 'initialCostYen' ? 'この費用は個別試算用です。ダッシュボードの集計では「投資条件・実現率（M05）」の費用を使います（二重計上しません）。' : null))))],
    view: F.viewM01, chartTitle: '効果と費用の比較', notes: ['main', 'fte'],
  });

  SCREENS.m02 = () => moduleScreen('m02', {
    intro: '会議に投入されている人件費と労働時間を可視化し、時間短縮・回数削減・参加人数の見直し・非同期化による改善効果を試算します。入力した会議条件を平均的な代表条件として扱う簡易モデルです。',
    inputs: [
      panel('参加者', h('p', { class: 'lead', text: '時間単価は共通設定を参照します。会議ごとに変える場合は直接入力してください（個別設定になります）。' }),
        fieldsBox(fieldsOf('m02', f => f.group === 'roles').map(f => moduleField('m02', f)))),
      panel('会議条件', fieldsBox(fieldsOf('m02', f => !f.group).map(f => moduleField('m02', f,
        f.key === 'prepMinutes' ? '参加者1人あたりの準備・事後処理の合計時間です。'
          : f.key === 'reduction' ? '会議を減らすことで新たに発生する報告書作成やメール対応などの工数は、この削減目標を決めるときに差し引いて考えてください。' : null)))),
    ],
    view: F.viewM02, chartTitle: '改善前後の年間会議コスト', notes: ['main', 'fte'],
  });

  SCREENS.m03 = () => {
    const cats = E.M03_CATEGORIES.map(c => {
      const box = h('div', { class: 'cat' + (state.modules.m03[c.key + 'Enabled'] === false ? ' off' : ''), dataset: { cat: c.key } });
      box.append(
        U.check({ label: c.label, sub: '有効にすると計算・集計の対象になります', checked: state.modules.m03[c.key + 'Enabled'] !== false, dataset: { cat: c.key },
          onChange: on => { state.modules.m03[c.key + 'Enabled'] = on; box.classList.toggle('off', !on); changed(); } }),
        fieldsBox(fieldsOf('m03', f => f.group === c.key).map(f => moduleField('m03', f))));
      return box;
    });
    return moduleScreen('m03', {
      intro: '組織全体で日常的に発生する業務時間を可視化し、業務改善や自動化による労働力創出効果を試算します。',
      inputs: [
        panel('基本条件', fieldsBox(fieldsOf('m03', f => !f.group).map(f => moduleField('m03', f)))),
        panel('対象業務（1人1日あたりの消費時間と削減目標）',
          h('p', { class: 'lead', text: '各カテゴリーの消費時間が互いに重複していないことを前提とします。無効にしたカテゴリーは計算・集計の対象外です。' }), ...cats),
      ],
      extra: v => [panel('業務別の改善効果',
        U.table(['業務', '年間削減工数', '年間改善効果'], v.categories.map(c => ({
          cls: c.enabled ? null : 'off', cells: [c.label, c.enabled ? c.savedHours + ' 時間' : '対象外', c.enabled ? { text: c.soft + ' 万円', cls: 'pos' } : '—'] }))),
        h('h3', { text: '改善効果が大きい業務（ランキング）' }),
        h('ol', { class: 'rank' }, v.ranking.map(x => h('li', null, h('b', { text: x.rank + '.' }), h('span', { text: x.label }), h('b', { text: x.soft + ' 万円' })))))],
      view: F.viewM03, chartTitle: '業務カテゴリー別の改善効果', notes: ['main', 'fte'],
    });
  };

  SCREENS.m04 = () => moduleScreen('m04', {
    intro: '業務上のミス・手戻り・再処理・再発送などに伴う品質損失コスト（COPQ）を算出し、改善前後を比較します。',
    inputs: [panel('試算条件', fieldsBox(fieldsOf('m04').map(f => moduleField('m04', f,
      f.key === 'directLossYen' ? '直接損失とは、再発送費・廃棄費・消耗品費など、人件費以外の追加費用です。'
        : f.key === 'errorAfter' ? '改善前より高い値も入力できます（改善効果はマイナスで表示します）。' : null))))],
    view: F.viewM04, chartTitle: '改善前後の年間品質損失', notes: ['main', 'fte'],
  });

  /** 効果の取得方法（M05 とダッシュボードで共通） */
  function modeSwitch() {
    const mode = state.modules.m05.mode;
    const b = (m, label) => h('button', { type: 'button', 'aria-pressed': String(mode === m), dataset: { mode: m }, text: label,
      onclick: () => { if (state.modules.m05.mode !== m) { state.modules.m05.mode = m; render(); } } });
    return h('div', { class: 'seg', role: 'group', 'aria-label': '効果の取得方法' }, b('modules', 'モジュール集計'), b('manual', '手動試算'));
  }
  function selectionChecks() {
    const ev = E.evaluate(state);
    return h('div', { class: 'checks' }, E.MODULE_IDS.map(id => {
      const y = ev.results[id].totalEconomicYen;
      return U.check({ label: E.MODULE_NAMES[id], sub: '年間改善効果（理論値）', value: F.man(y) + ' 万円', valueNeg: y < 0,
        checked: state.selection[id], dataset: { select: id }, onChange: on => { state.selection[id] = on; changed(); } });
    }));
  }
  function investPanels(host, scenHost, ev) {
    if (ev.noSelection) {
      const msg = h('div', { class: 'empty', dataset: { state: 'no-selection' } },
        h('b', { text: '集計対象のモジュールが未選択です。' }), h('br'), '集計するモジュールを選ぶと、投資効果を算出します。');
      host.replaceChildren(msg);
      scenHost.replaceChildren(h('div', { class: 'empty', text: '集計対象が未選択のため、シナリオ比較は表示しません。' }));
      return;
    }
    host.replaceChildren(U.cards(F.viewInvest(ev.invest)),
      h('h3', { text: '導入時から5年目までの累積純経済効果（万円）' }), U.columns(F.viewSeries(ev.invest.series)));
    const sc = F.viewScenarios(ev.scenarios);
    const cell = (text, unit, t) => ({ text: text + (unit ? ' ' + unit : ''), cls: t || null });
    // スマホで収まるよう、行＝項目・列＝シナリオにする
    scenHost.replaceChildren(
      U.table(['項目'].concat(sc.map(s => s.label)), [
        { cls: null, cells: ['効果実現率（%）'].concat(sc.map(s => s.rate)) },
        { cls: null, cells: ['年間実現見込み効果（万円）'].concat(sc.map(s => s.realized)) },
        { cls: null, cells: ['年間純効果（万円）'].concat(sc.map(s => cell(s.net, '', s.netTone))) },
        { cls: null, cells: ['単純投資回収期間（ヶ月）'].concat(sc.map(s => cell(s.payback.text, '', s.payback.tone))) },
        { cls: null, cells: ['初年度ROI・総費用基準（%）'].concat(sc.map(s => cell(s.roi.text, '', s.roi.tone))) },
        { cls: null, cells: ['3年間累積純効果（万円）'].concat(sc.map(s => cell(s.cum3, '', s.cum3Tone))) },
        { cls: null, cells: ['5年間累積純効果（万円）'].concat(sc.map(s => cell(s.cum5, '', s.cum5Tone))) },
      ], 'scenario'),
      h('h3', { text: 'シナリオ別の5年間累積純効果' }),
      U.hbars(sc.map(s => ({ key: s.key, label: `${s.label}（実現率 ${s.rate}%）`, yen: s.cum5Yen, color: 'good' }))));
  }

  SCREENS.m05 = () => {
    const mode = state.modules.m05.mode;
    const f = key => E.FIELDS.m05.find(x => x.key === key);
    const host = h('div'), scenHost = h('div');
    const source = mode === 'manual'
      ? fieldsBox([moduleField('m05', f('manualEffectYen'), '理論上の年間改善効果（人件費換算効果と直接費用削減の合計）を直接入力します。モジュールの集計値とは加算しません。')])
      : h('div', null, h('p', { class: 'lead', text: 'M01〜M04 のうち、選んだモジュールの年間改善効果を合計します（ダッシュボードの集計対象と同じ設定です）。' }),
        selectionChecks(), h('p', { class: 'field-hint' }, '重複の確認は ', h('a', { href: '#/m06', text: 'ダッシュボード' }), ' で行えます。'));
    return {
      nodes: [topbar('m05'), wrap(
        intro('各施策の理論上の効果に、利用率・定着率・改善の実現性を考慮した「効果実現率」をかけ、より現実的な投資効果を試算します。'),
        panel('効果の取得方法', modeSwitch(), h('div', { style: 'margin-top:12px' }, source)),
        panel('投資条件', fieldsBox([
          moduleField('m05', f('initialCostYen'), '開発費・教育費・初期移行費などを含めます。'),
          moduleField('m05', f('annualCostYen'), 'ライセンス料・AI 契約費・サーバー費・保守費などを含めます。'),
          moduleField('m05', f('realization'), '利用率・定着率・改善の実現性を考慮した割合です。'),
        ])),
        panel('試算結果', host),
        panel('シナリオ比較', h('p', { class: 'lead', text: '各シナリオの効果実現率は変更できます。' }),
          fieldsBox(fieldsOf('m05', x => x.group === 'scenario').map(x => moduleField('m05', x))), h('div', { style: 'margin-top:14px' }, scenHost)),
        actions(() => F.reportInvestment(state, E.evaluate(state)), () => resetModule('m05'), 'リセット'),
        notes('main', 'roi', 'cum'))],
      update() { investPanels(host, scenHost, E.evaluate(state)); },
    };
  };

  SCREENS.m06 = () => {
    const overlapHost = h('div'), host = h('div'), scenHost = h('div'), extraHost = h('div');
    const mode = state.modules.m05.mode;
    const resetSelection = () => {
      if (!window.confirm('ダッシュボードの集計対象と重複確認をリセットします（すべて未選択に戻します）。よろしいですか？\n※各モジュールの入力値はそのまま残ります。')) return;
      state.selection = E.defaultState().selection;
      state.overlapCheck = E.defaultState().overlapCheck;
      render();
    };
    return {
      nodes: [topbar('m06'), wrap(
        intro('各モジュールの改善効果を統合し、組織全体の改善可能性と投資効果を一画面で確認します。集計するモジュールは明示的に選んでください（初期状態はすべて未選択です）。'),
        panel('集計対象', selectionChecks(), h('div', { style: 'margin-top:12px' }, h('div', { class: 'field-label', text: '効果の取得方法', style: 'margin-bottom:6px' }), modeSwitch()),
          mode === 'manual' ? U.notice('info', '手動試算モードです。投資効果は「投資条件・実現率（M05）」で入力した理論上の年間改善効果を使い、上の集計対象は使いません。') : null,
          overlapHost),
        host,
        extraHost,
        actions(() => F.reportDashboard(state, E.evaluate(state)), resetSelection, '集計をリセット'),
        notes('main', 'dup', 'fte', 'cum', 'roi', '直接費用削減見込みは試算値であり、実際に削減された支出額ではありません。'))],
      update() {
        const ev = E.evaluate(state);
        const o = ev.overlap;
        overlapHost.replaceChildren(...o.warnings.map(w => U.notice(w.level, w.text)),
          o.needsCheck ? U.check({ label: '同じ業務の効果を重ねて数えていないことを確認しました', sub: o.confirmed ? '確認済み' : '未確認（集計対象を選び直すと、もう一度確認が必要です）',
            checked: o.confirmed, dataset: { overlap: 'confirm' },
            onChange: on => { state.overlapCheck = { signature: ev.overlap.signature, confirmed: on }; changed(); } }) : null);
        if (ev.noSelection) {
          host.replaceChildren(panel('経営指標', h('div', { class: 'empty', dataset: { state: 'no-selection' } },
            h('b', { text: '集計対象のモジュールが未選択です。' }), h('br'), '上の「集計対象」で、集計するモジュールを選んでください。')));
          extraHost.replaceChildren();
          return;
        }
        const v = F.viewDashboard(ev);
        const scenPanel = panel('シナリオ比較（保守的・標準・楽観的）', scenHost);
        const dummy = h('div');
        investPanels(dummy, scenHost, ev);
        host.replaceChildren(
          panel('主要指標', ev.overlap.needsCheck && !ev.overlap.confirmed ? U.notice('warn', '二重計上の確認が済んでいません。上の警告を確認してください。') : null,
            U.cards(v.head, 'cols3')),
          panel('経済効果の内訳', U.cards(v.breakdown), h('h3', { text: '人件費換算効果と直接費用削減見込み' }),
            U.hbars([{ key: 'A', label: 'A. 人件費換算効果（Soft Savings）', yen: ev.breakdown.softYen, color: 'navy' },
              { key: 'B', label: 'B. 直接費用削減見込み', yen: ev.breakdown.directYen, color: 'orange' }]),
            mode === 'manual' ? U.notice('info', '手動試算モードでは、A・B の内訳と創出工数は算出できません（— と表示します）。') : null));
        extraHost.replaceChildren(
          mode === 'modules' ? panel('モジュール別の年間改善効果', U.hbars(v.moduleBars)) : h('div'),
          panel('導入時から5年目までの累積純経済効果', h('p', { class: 'lead', text: '単位：万円。年間効果と年間維持費が毎年一定と仮定しています。' }), U.columns(F.viewSeries(ev.invest.series))),
          scenPanel);
      },
    };
  };

  SCREENS.settings = () => {
    const textRow = f => {
      const inp = h('input', { class: 'text-input', id: 'set-' + f.key, type: 'text', maxlength: '80', autocomplete: 'off', placeholder: '任意', dataset: { key: f.key } });
      inp.value = state.settings[f.key] || '';
      inp.addEventListener('input', () => { state.settings[f.key] = inp.value; save(); });
      return h('div', { class: 'text-row' }, h('label', { class: 'text-label', for: inp.id, text: f.label }), inp);
    };
    const sField = f => U.numberField({
      field: f, read: () => state.settings[f.key], write: v => { if (v != null) state.settings[f.key] = v; }, onChange: changed,
      hint: f.key === 'fteHours' ? '1 FTE（フルタイム 1 人分）の年間実働時間です。0 より大きい値を入力してください。' : null,
    });
    const sf = keys => E.SETTINGS_FIELDS.filter(f => keys.includes(f.key)).map(sField);
    const resetAll = () => {
      if (!window.confirm('すべての入力（共通設定・各モジュール・集計設定）を初期値に戻します。元に戻せません。よろしいですか？')) return;
      state = E.defaultState();
      state.lastRoute = 'settings';
      render();
    };
    return {
      nodes: [topbar('settings'), wrap(
        intro('ここで決めた値を、各モジュールが初期値として使います。モジュール側で個別に変えた項目は「個別設定」と表示され、「共通設定に戻す」でここの値に戻せます。'),
        panel('案件情報', E.SETTINGS_TEXT.map(textRow)),
        panel('年間の前提', fieldsBox(sf(['workDays', 'workWeeks', 'fteHours']))),
        panel('人件費単価', h('p', { class: 'lead', text: '時間単価は「給与のみ」か「福利厚生費などを含む総人件費」のどちらかに統一してください。混在すると、モジュール間の比較や集計がずれます。' }),
          fieldsBox(sf(['rateGeneral', 'rateManager', 'rateExec', 'avgRate']))),
        panel('通貨', h('p', { style: 'margin:0;font-weight:700', text: '日本円（JPY）' }), h('p', { class: 'field-hint', text: '初期リリースは日本円のみです。' })),
        panel('データ', h('p', { class: 'lead', text: '入力値はこの端末の中に自動で保存されています。' }),
          h('button', { type: 'button', class: 'btn btn-danger', dataset: { action: 'reset-all' }, text: 'すべての入力を初期値に戻す（全体リセット）', onclick: resetAll })),
        notes('初期値は試算用の仮定値であり、特定企業の実績値ではありません。', 'main'))],
    };
  };

  // ===== 5. オフライン（Service Worker） =====
  function registerServiceWorker() {
    const host = location.hostname;
    // PC 内の素の住所（localhost / 127.0.0.1）では登録しない（同じ番号を使う別アプリを横取りしないため）
    if (!('serviceWorker' in navigator) || host === 'localhost' || host === '127.0.0.1' || host === '[::1]') return;
    const hadController = !!navigator.serviceWorker.controller;
    let reloading = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!hadController || reloading) return;
      reloading = true;
      location.reload();                                 // 新しい版に切り替わったら 1 回だけ読み直す（入力は保存済み）
    });
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js').then(reg => {
        document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') reg.update().catch(() => {}); });
      }).catch(() => { /* 登録できなくても計算は動く */ });
    });
  }

  // ===== 6. 起動画面（約 2 秒表示してフェードアウト） =====
  // 画面の組み立ては起動画面の裏で先に済ませる（下の render）。ここは消す時刻を決めるだけ。
  // 同じセッションの読み直し（版の更新・端末が裏で読み直した復帰）では index.html の 1 行で最初から出さない。
  // 画面内の移動（#/m01 など）は読み直しが起きないので、もともと出ない。
  function runSplash() {
    const el = document.getElementById('splash');
    if (!el) return;
    if (document.documentElement.classList.contains('no-splash')) { el.remove(); return; }
    try { sessionStorage.setItem(SPLASH_KEY, '1'); } catch (e) { /* 印を残せなくても起動画面は出す */ }
    const SHOW_MS = 2000;                                // 画像が出てからの表示時間
    const LIMIT_MS = 4000;                               // 画像の読み込みが遅くても、開いてからこれ以上は待たせない
    let done = false;
    const hide = () => {
      if (done) return;
      done = true;
      el.classList.add('is-hiding');
      el.addEventListener('transitionend', () => el.remove(), { once: true });
      setTimeout(() => el.remove(), 1000);               // transitionend が来ない環境でも必ず消す
    };
    const img = el.querySelector('img');
    const shown = () => setTimeout(hide, Math.min(SHOW_MS, Math.max(0, LIMIT_MS - performance.now())));
    if (img.complete) (img.naturalWidth ? shown() : hide());
    else { img.addEventListener('load', shown, { once: true }); img.addEventListener('error', hide, { once: true }); }
    setTimeout(hide, LIMIT_MS);
  }

  // ===== 7. 起動 =====
  window.addEventListener('hashchange', render);
  if (!routeFromHash()) history.replaceState(null, '', '#/' + state.lastRoute);   // 前回の画面から始める
  render();
  runSplash();
  registerServiceWorker();
  window.ImpactApp = { APP_VERSION, STORAGE_KEY, get state() { return state; } };
})();
