/* Executive Impact — 画面部品（数値欄＋スライダー、カード、グラフ、表、コピー、お知らせ）
 * 数値欄＋スライダーの同期・上限の自動拡張・コピーの仕組みは ROI Simulator の js/app.js を一般化したもの。
 * ここは DOM を作るだけで、計算はしない（計算は engine.js、文字の整形は format.js）。
 */
(function () {
  'use strict';
  const E = window.ImpactEngine;
  const F = window.ImpactFormat;

  /** 要素を作る小さな関数。attrs: class / text / on<event> / dataset / それ以外は属性 */
  function h(tag, attrs, ...kids) {
    const el = document.createElement(tag);
    if (attrs) {
      Object.entries(attrs).forEach(([k, v]) => {
        if (v == null || v === false) return;
        if (k === 'class') el.className = v;
        else if (k === 'text') el.textContent = v;
        else if (k === 'dataset') Object.entries(v).forEach(([dk, dv]) => { if (dv != null) el.dataset[dk] = dv; });
        else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
        else el.setAttribute(k, v === true ? '' : v);
      });
    }
    kids.flat().forEach(c => { if (c != null && c !== false) el.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); });
    return el;
  }

  const round12 = v => Number(Number(v).toPrecision(12));       // 0.07×100 = 7.000000000000001 を 7 に戻す
  const toUi = (f, internal) => round12(f.pct ? internal * 100 : internal / (f.factor || 1));
  const toInternal = (f, ui) => (f.pct ? ui / 100 : ui * (f.factor || 1));

  /** 直接入力がスライダーの上限を超えたときの新しい上限（1・1.2・1.5・2・2.5・3・4・5・6・8 × 10 の累乗） */
  function sliderMax(f, ui) {
    if (f.pct || !(ui > f.max)) return f.max;
    const mag = Math.pow(10, Math.floor(Math.log10(ui)));
    for (const m of [1, 1.2, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10]) {
      const c = Math.round(m * 10) * mag / 10;
      if (c >= ui) return Math.ceil(c / f.step) * f.step;
    }
    return Math.ceil(ui / f.step) * f.step;
  }

  let seq = 0;
  /**
   * 数値欄＋スライダー（双方向に同期・計算ボタンなし）。
   * opts: { field, read(): 内部値, write(内部値 | null), isLinked?(): 共通設定を参照中か, onChange() }
   */
  function numberField(opts) {
    const f = opts.field;
    const id = 'f' + (++seq) + '-' + f.key;
    const input = h('input', { id, type: 'text', inputmode: 'decimal', autocomplete: 'off', enterkeyhint: 'done', spellcheck: 'false', dataset: { key: f.key } });
    const range = h('input', { class: 'range', type: 'range', min: String(f.min), max: String(f.max), step: String(f.step), 'aria-label': f.label + '（スライダー）', dataset: { key: f.key } });
    const maxLabel = h('span', { class: 'range-max' });
    const err = h('p', { class: 'field-error', hidden: true });
    const badge = h('span', { class: 'badge' });
    const back = h('button', { type: 'button', class: 'link-btn', text: '共通設定に戻す' });
    const meta = f.link && opts.isLinked ? h('div', { class: 'field-meta' }, badge, back) : null;
    const el = h('div', { class: 'field', dataset: { key: f.key } },
      h('div', { class: 'field-head' },
        h('label', { class: 'field-label', for: id, text: f.label }),
        h('div', { class: 'num' }, input, h('span', { class: 'unit', text: f.unit }))),
      meta, range,
      h('div', { class: 'range-scale' }, h('span', { text: F.input(f.min) + (f.pct ? '%' : '') }), maxLabel),
      opts.hint ? h('p', { class: 'field-hint', text: opts.hint }) : null,
      err);
    let lastText = '';

    function setRange(ui, adjust) {
      if (adjust) {
        const max = sliderMax(f, ui);
        if (Number(range.max) !== max) range.max = String(max);
        maxLabel.textContent = F.input(max) + (f.pct ? '%' : '');
      }
      range.value = String(ui);
      const max = Number(range.max);
      range.style.setProperty('--pct', (max > 0 ? Math.min(100, ui / max * 100) : 0) + '%');
    }
    function showError(msg) { err.textContent = msg; err.hidden = !msg; el.classList.toggle('invalid', !!msg); }
    function updateBadge() {
      if (!meta) return;
      const linked = opts.isLinked();
      badge.className = 'badge ' + (linked ? 'common' : 'custom');
      badge.textContent = linked ? '共通設定' : '個別設定';
      back.hidden = linked;
    }
    function sync() {
      const ui = toUi(f, opts.read());
      input.value = F.input(ui);
      lastText = input.value;
      setRange(ui, true);
      updateBadge();
      showError('');
    }
    input.addEventListener('input', () => {
      const before = input.value;
      const clean = E.sanitizeText(before);
      const p = E.parseNumber(clean);
      if (p.reason === 'tooLarge' || (f.pct && p.ok && p.value > 100)) {   // 受け付けず、直前の文字に戻す
        input.value = lastText;
        showError(f.pct ? '0〜100% の範囲で入力してください' : '入力できるのは 1 兆までです');
        return;
      }
      if (clean !== before) input.value = clean;                         // マイナス・文字・記号は入らない
      lastText = input.value;
      const ui = p.ok ? p.value : 0;                                      // 空欄は 0 として計算
      if (f.positive && !(ui > 0)) { showError('0 より大きい値を入力してください'); return; }
      showError(/[^0-9０-９.．。,，\s]/.test(before) ? '0 以上の数値だけ入力できます' : '');
      opts.write(toInternal(f, ui));
      setRange(ui, true);                                                 // 上限を超えたらスライダーの範囲を広げる
      updateBadge();
      opts.onChange();
    });
    input.addEventListener('focus', () => {
      input.value = E.sanitizeText(input.value);
      lastText = input.value;
      setTimeout(() => { try { input.select(); } catch (e) { /* 何もしない */ } }, 0);
    });
    input.addEventListener('blur', () => { input.value = F.input(toUi(f, opts.read())); lastText = input.value; showError(''); });
    input.addEventListener('keydown', e => { if (e.key === 'Enter') input.blur(); });
    range.addEventListener('input', () => {
      const ui = Number(range.value);
      if (f.positive && !(ui > 0)) { showError('0 より大きい値を入力してください'); return; }
      opts.write(toInternal(f, ui));
      input.value = F.input(ui);
      lastText = input.value;
      showError('');
      setRange(ui, false);                                                // 操作中は範囲を変えない
      updateBadge();
      opts.onChange();
    });
    back.addEventListener('click', () => { opts.write(null); sync(); opts.onChange(); });
    sync();
    return { el, sync };
  }

  /** 文字幅の目安（数字・記号は 1、それ以外は 1.75） */
  function textLen(s) { let n = 0; for (const ch of s) n += /[0-9,.\-%]/.test(ch) ? 1 : 1.75; return n; }

  /** 結果カード */
  function cards(items, cls) {
    return h('div', { class: 'cards' + (cls ? ' ' + cls : '') }, items.map(it => {
      const num = h('span', { class: 'card-num', text: it.text });
      num.style.setProperty('--len', String(textLen(it.text)));
      return h('div', { class: 'card' + (it.wide ? ' wide' : ''), dataset: { key: it.key, tone: it.tone || undefined } },
        h('div', { class: 'card-label', text: it.label }),
        h('div', { class: 'card-value' }, num, it.unit ? h('span', { class: 'card-unit', text: it.unit }) : null));
    }));
  }

  /** 横棒グラフ。負の値は 0 の線から左へ伸ばす。全部 0 でも崩れない */
  function hbars(bars) {
    const vals = bars.map(b => (Number.isFinite(b.yen) ? b.yen : 0));
    const pos = Math.max(0, ...vals), neg = Math.max(0, ...vals.map(v => -v));
    const total = pos + neg;
    const zero = total > 0 ? neg / total * 100 : 0;
    return h('div', { class: 'hbars' }, bars.map((b, i) => {
      const v = vals[i];
      const w = total > 0 ? Math.abs(v) / total * 100 : 0;
      const left = v >= 0 ? zero : zero - w;
      const fill = h('div', { class: 'hbar-fill c-' + (v < 0 ? 'bad' : b.color || 'good') });
      fill.style.left = left.toFixed(3) + '%';
      fill.style.width = w.toFixed(3) + '%';
      const zeroLine = neg > 0 ? h('div', { class: 'hbar-zero' }) : null;
      if (zeroLine) zeroLine.style.left = 'calc(' + zero.toFixed(3) + '% - 1px)';
      const text = F.man(b.yen);
      return h('div', { class: 'hbar', dataset: { key: b.key } },
        h('div', { class: 'hbar-label', text: b.label }),
        h('div', { class: 'hbar-line' },
          h('div', { class: 'hbar-track' }, fill, zeroLine),
          h('div', { class: 'hbar-value' }, h('span', { class: 'v', text }), h('span', { class: 'u', text: '万円' }))));
    }));
  }

  /** 縦棒（導入時〜5 年目の累積）。負の値は 0 の線より下 */
  function columns(series) {
    const vals = series.map(s => (Number.isFinite(s.yen) ? s.yen : 0));
    const pos = Math.max(0, ...vals), neg = Math.max(0, ...vals.map(v => -v));
    const total = pos + neg;
    const zeroFromBottom = total > 0 ? neg / total * 100 : 0;
    return h('div', { class: 'cols' }, series.map((s, i) => {
      const v = vals[i];
      const hgt = total > 0 ? Math.abs(v) / total * 100 : 0;
      const bar = h('div', { class: 'col-bar c-' + (v < 0 ? 'bad' : 'good') });
      bar.style.bottom = (v >= 0 ? zeroFromBottom : zeroFromBottom - hgt).toFixed(3) + '%';
      bar.style.height = hgt.toFixed(3) + '%';
      const z = h('div', { class: 'col-zero' });
      z.style.bottom = 'calc(' + zeroFromBottom.toFixed(3) + '% - 1px)';
      return h('div', { class: 'col', dataset: { idx: String(i) } },
        h('div', { class: 'col-val', text: s.text }),
        h('div', { class: 'col-area' }, z, bar),
        h('div', { class: 'col-label', text: s.label }));
    }));
  }

  /** 表。rows: [[セル, …]]（セルは文字か {text, cls}） */
  function table(head, rows, cls) {
    const cell = (tag, c) => (typeof c === 'object' && c ? h(tag, { class: c.cls || null, text: c.text }) : h(tag, { text: String(c) }));
    return h('div', { class: 'table-wrap' }, h('table', { class: 'grid' + (cls ? ' ' + cls : '') },
      h('thead', null, h('tr', null, head.map(x => cell('th', x)))),
      h('tbody', null, rows.map(r => h('tr', { class: r.cls || null }, (r.cells || r).map(x => cell('td', x)))))));
  }

  function check(opts) {
    const box = h('input', { type: 'checkbox', checked: !!opts.checked, dataset: opts.dataset || {} });
    box.addEventListener('change', () => opts.onChange(box.checked));
    return h('label', { class: 'check' + (opts.cls ? ' ' + opts.cls : '') }, box,
      h('span', null, opts.label, opts.sub ? h('span', { class: 'sub', text: opts.sub }) : null),
      opts.value ? h('span', { class: 'val' + (opts.valueNeg ? ' neg' : ''), text: opts.value }) : null);
  }

  function notice(level, text) { return h('div', { class: 'notice ' + level, role: level === 'info' ? null : 'note', text }); }

  let toastTimer = null;
  function toast(msg, isError) {
    const el = document.getElementById('toast');
    el.textContent = msg;
    el.classList.toggle('error', !!isError);
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { el.hidden = true; }, 2400);
  }

  /** クリップボードへコピー（成功したら true） */
  async function copyText(text) {
    try {
      if (navigator.clipboard && window.isSecureContext) { await navigator.clipboard.writeText(text); return true; }
    } catch (e) { /* 下の方法を試す */ }
    try {
      const ta = h('textarea', { readonly: true });
      ta.value = text;
      ta.style.cssText = 'position:fixed;top:0;left:0;width:1px;height:1px;opacity:0;';
      document.body.appendChild(ta);
      ta.focus(); ta.select(); ta.setSelectionRange(0, text.length);
      const ok = document.execCommand('copy');
      ta.remove();
      return !!ok;
    } catch (e) { return false; }
  }

  window.ImpactUI = { h, numberField, sliderMax, cards, hbars, columns, table, check, notice, toast, copyText, toUi, toInternal };
})();
