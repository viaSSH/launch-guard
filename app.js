/* LaunchGuard — 출시 전 검문소
   정적 웹앱: data/presets.json을 읽어 체크리스트·판정·롤백 기준표를 렌더링한다.
   상태는 localStorage('launchguard:v1')에 자동 저장하고, URL 파라미터로 복원할 수 있다. */
(() => {
  'use strict';

  const STORAGE_KEY = 'launchguard:v1';
  const FILTERS = ['all', 'required', 'todo'];
  const TOGGLE_KEYS = ['payment', 'externalApi'];
  const WHEN_LABELS = { payment: '결제·광고', externalApi: '외부 API' };
  const COPY_FAIL = '복사에 실패했어요. 직접 선택해 복사해 주세요.';

  let DATA = null;
  let state = defaultState();
  const expanded = new Set();
  let openModalEl = null;
  let modalReturnFocus = null;
  let toastTimer = null;

  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
  const cssEsc = (s) => (window.CSS && typeof window.CSS.escape === 'function')
    ? window.CSS.escape(String(s))
    : String(s).replace(/[^a-zA-Z0-9_-]/g, '\\$&');

  function defaultState() {
    return {
      preset: 'appintoss',
      toggles: { payment: false, externalApi: false },
      checked: {},
      filter: 'all'
    };
  }

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  /* ── 데이터 도우미 ─────────────────────────── */
  function allItemIds() {
    const ids = new Set();
    DATA.presets.forEach((p) => p.items.forEach((it) => ids.add(it.id)));
    return ids;
  }

  function getPreset() {
    return DATA.presets.find((p) => p.id === state.preset) || DATA.presets[0];
  }

  function isVisible(item) {
    const when = Array.isArray(item.when) ? item.when : [];
    return when.every((key) => !!state.toggles[key]);
  }

  function visibleItems() {
    return getPreset().items.filter(isVisible);
  }

  function phaseItems(preset, phaseKey, list) {
    return list
      .map((it, i) => ({ it, i }))
      .filter((x) => x.it.phase === phaseKey)
      .sort((a, b) => {
        const pa = a.it.priority === '필수' ? 0 : 1;
        const pb = b.it.priority === '필수' ? 0 : 1;
        return pa - pb || a.i - b.i;
      })
      .map((x) => x.it);
  }

  function computeStats(list) {
    const total = list.length;
    const req = list.filter((it) => it.priority === '필수');
    const rec = list.filter((it) => it.priority === '권장');
    const reqDone = req.filter((it) => !!state.checked[it.id]).length;
    const recDone = rec.filter((it) => !!state.checked[it.id]).length;
    const done = reqDone + recDone;
    return {
      total,
      done,
      pct: total ? Math.round((done / total) * 100) : 0,
      reqTotal: req.length,
      reqDone,
      recTotal: rec.length,
      recDone,
      remainingRequired: req.length - reqDone
    };
  }

  /* ── 상태 저장 · 복원 ──────────────────────── */
  function sanitizeState(raw) {
    const base = defaultState();
    if (!raw || typeof raw !== 'object') return base;
    if (DATA.presets.some((p) => p.id === raw.preset)) base.preset = raw.preset;
    if (raw.toggles && typeof raw.toggles === 'object') {
      TOGGLE_KEYS.forEach((k) => {
        if (typeof raw.toggles[k] === 'boolean') base.toggles[k] = raw.toggles[k];
      });
    }
    if (raw.checked && typeof raw.checked === 'object') {
      const valid = allItemIds();
      Object.keys(raw.checked).forEach((id) => {
        if (raw.checked[id] && valid.has(id)) base.checked[id] = true;
      });
    }
    if (FILTERS.includes(raw.filter)) base.filter = raw.filter;
    return base;
  }

  function loadState() {
    let stored = null;
    try {
      stored = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
    } catch (e) {
      stored = null;
    }
    let next = sanitizeState(stored);

    // URL 파라미터가 하나라도 있으면 localStorage보다 우선 적용한다.
    const params = new URLSearchParams(location.search);
    const hasUrl = ['p', 'pay', 'api', 'c'].some((k) => params.has(k));
    if (hasUrl) {
      const fromUrl = defaultState();
      const p = params.get('p');
      if (DATA.presets.some((x) => x.id === p)) fromUrl.preset = p;
      fromUrl.toggles.payment = params.get('pay') === '1';
      fromUrl.toggles.externalApi = params.get('api') === '1';
      const valid = allItemIds();
      (params.get('c') || '')
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
        .forEach((id) => {
          if (valid.has(id)) fromUrl.checked[id] = true;
        });
      next = fromUrl;
    }
    return { state: next, fromUrl: hasUrl };
  }

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (e) {
      /* 저장소가 막힌 환경(사생활 보호 모드 등)에서는 저장만 건너뛴다 */
    }
  }

  /* ── 컨트롤 렌더 ───────────────────────────── */
  function renderControls() {
    $('#preset-group').innerHTML = DATA.presets.map((p) => `
      <button type="button" class="preset-btn" data-preset="${esc(p.id)}" aria-pressed="false">
        <span class="preset-label">${esc(p.label)}</span>
        <span class="preset-summary">${esc(p.summary || '')}</span>
      </button>`).join('');

    $('#toggle-group').innerHTML = DATA.toggles.map((t) => `
      <button type="button" class="toggle-btn" data-toggle="${esc(t.key)}" aria-pressed="false">
        <span class="toggle-text">
          <span class="toggle-label">${esc(t.label)}</span>
          <span class="toggle-desc">${esc(t.desc || '')}</span>
        </span>
        <span class="switch" aria-hidden="true"><span class="switch-knob"></span></span>
      </button>`).join('');
  }

  function updateControls() {
    $$('#preset-group .preset-btn').forEach((btn) => {
      btn.setAttribute('aria-pressed', String(btn.dataset.preset === state.preset));
    });
    $$('#toggle-group .toggle-btn').forEach((btn) => {
      btn.setAttribute('aria-pressed', String(!!state.toggles[btn.dataset.toggle]));
    });
    $$('#filter-group .chip').forEach((chip) => {
      chip.setAttribute('aria-pressed', String(chip.dataset.filter === state.filter));
    });
  }

  /* ── 판정 배지 · 진행률 ────────────────────── */
  function updateStatus() {
    const s = computeStats(visibleItems());
    const isGo = s.remainingRequired === 0;

    $('#status-panel').dataset.verdict = isGo ? 'GO' : 'HOLD';
    $('#verdict-badge').textContent = isGo ? 'GO' : 'HOLD';
    $('#verdict-title').textContent = isGo ? '출시 가능' : '출시 보류';
    $('#verdict-detail').textContent = isGo
      ? '필수 항목 모두 완료'
      : `필수 ${s.remainingRequired}개 미완료`;

    $('#progress-pct').textContent = `${s.pct}%`;
    $('#progress-count').textContent = `${s.done}/${s.total}`;
    $('#status-counts').textContent = `필수 ${s.reqDone}/${s.reqTotal} · 권장 ${s.recDone}/${s.recTotal}`;

    const bar = $('#progressbar');
    bar.setAttribute('aria-valuenow', String(s.pct));
    bar.setAttribute('aria-valuetext', `${s.pct}% (${s.done}/${s.total})`);
    $('#progress-fill').style.width = `${s.pct}%`;
  }

  /* ── 체크리스트 렌더 ───────────────────────── */
  function whenTags(item) {
    const when = Array.isArray(item.when) ? item.when : [];
    return when.map((k) => `<span class="when-tag">${esc(WHEN_LABELS[k] || k)}</span>`).join('');
  }

  function renderCard(item) {
    const checked = !!state.checked[item.id];
    const open = expanded.has(item.id);
    const priClass = item.priority === '필수' ? 'pri-required' : 'pri-recommended';
    const detailId = `detail-${item.id}`;
    return `
      <article class="card${checked ? ' is-done' : ''}${open ? ' is-open' : ''}" data-id="${esc(item.id)}" data-priority="${esc(item.priority)}">
        <div class="card-head">
          <label class="check-wrap" title="완료 체크">
            <input class="check" type="checkbox" data-id="${esc(item.id)}" ${checked ? 'checked' : ''} aria-label="${esc(item.title)} 완료">
            <span class="check-box" aria-hidden="true">
              <svg viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.3 4.3L19 7"/></svg>
            </span>
          </label>
          <button class="card-toggle" type="button" data-id="${esc(item.id)}" aria-expanded="${open}" aria-controls="${esc(detailId)}">
            <span class="card-main">
              <span class="card-title">${esc(item.title)}</span>
              <span class="badges">
                <span class="pri ${priClass}">${esc(item.priority)}</span>
                ${whenTags(item)}
              </span>
            </span>
            <span class="chev" aria-hidden="true">
              <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9l6 6 6-6"/></svg>
            </span>
          </button>
        </div>
        <div class="card-detail" id="${esc(detailId)}" ${open ? '' : 'hidden'}>
          <div class="detail-block is-check">
            <span class="detail-label">검증 기준</span>
            <p>${esc(item.check)}</p>
          </div>
          <div class="detail-block is-hint">
            <span class="detail-label">롤백 · 대응</span>
            <p>${esc(item.hint)}</p>
          </div>
        </div>
      </article>`;
  }

  function renderChecklist() {
    const container = $('#checklist');
    const preset = getPreset();
    const filtered = visibleItems().filter((it) => {
      if (state.filter === 'required') return it.priority === '필수';
      if (state.filter === 'todo') return !state.checked[it.id];
      return true;
    });

    if (!filtered.length) {
      container.innerHTML = `<p class="empty">${state.filter === 'todo'
        ? '미완료 항목이 없어요 — 보이는 항목을 모두 완료했어요.'
        : '표시할 항목이 없어요.'}</p>`;
      return;
    }

    let html = '';
    DATA.phases.forEach((ph) => {
      const items = phaseItems(preset, ph.key, filtered);
      if (!items.length) return;
      html += `
        <section class="phase" data-phase="${esc(ph.key)}" aria-labelledby="phase-${esc(ph.key)}">
          <div class="phase-head">
            <h2 id="phase-${esc(ph.key)}">${esc(ph.label)}</h2>
            <span class="phase-range">${esc(ph.range)}</span>
            <span class="phase-count">${items.length}개</span>
          </div>
          <div class="cards">${items.map(renderCard).join('')}</div>
        </section>`;
    });
    container.innerHTML = html;
  }

  function rerenderChecklist() {
    // 다시 그리기 전에 포커스 위치를 기억해 두었다가 같은 항목으로 되돌린다.
    const active = document.activeElement;
    let restore = null;
    if (active && active.closest && active.closest('#checklist')) {
      const card = active.closest('.card');
      if (card) {
        restore = {
          id: card.dataset.id,
          kind: active.classList && active.classList.contains('check') ? 'check' : 'toggle'
        };
      }
    }

    renderChecklist();
    if (!restore) return;

    const sel = restore.kind === 'check'
      ? `input.check[data-id="${cssEsc(restore.id)}"]`
      : `.card-toggle[data-id="${cssEsc(restore.id)}"]`;
    const el = $(sel, $('#checklist'));
    if (el) {
      el.focus({ preventScroll: true });
      return;
    }
    if (restore.kind === 'check') {
      // '미완료만' 필터에서 체크해 사라진 경우, 다음 항목으로 포커스를 넘긴다.
      const first = $('#checklist input.check');
      if (first) first.focus({ preventScroll: true });
    }
  }

  function setCardExpanded(id, open) {
    const card = $(`.card[data-id="${cssEsc(id)}"]`, $('#checklist'));
    if (!card) return;
    if (open) expanded.add(id); else expanded.delete(id);
    card.classList.toggle('is-open', open);
    const btn = $('.card-toggle', card);
    const detail = $('.card-detail', card);
    if (btn) btn.setAttribute('aria-expanded', String(open));
    if (detail) detail.hidden = !open;
  }

  /* ── 롤백 기준표 ───────────────────────────── */
  function renderRollback() {
    const preset = getPreset();
    $('#rollback-title').textContent = `롤백 기준표 — ${preset.label}`;
    $('#rollback-body').innerHTML = (preset.rollback || []).map((r) => `
      <tr>
        <td data-label="신호">${esc(r.signal)}</td>
        <td data-label="기준">${esc(r.threshold)}</td>
        <td data-label="대응">${esc(r.action)}</td>
      </tr>`).join('');
  }

  /* ── Markdown · 공유 URL ───────────────────── */
  function mdCell(v) {
    return String(v == null ? '' : v).replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');
  }

  function markdownRollbackTable(preset) {
    const rows = (preset.rollback || []).map((r) =>
      `| ${mdCell(r.signal)} | ${mdCell(r.threshold)} | ${mdCell(r.action)} |`);
    return ['| 신호 | 기준 | 대응 |', '| --- | --- | --- |', ...rows].join('\n');
  }

  function buildMarkdown() {
    const preset = getPreset();
    const list = visibleItems(); // 필터와 무관하게 보이는 항목 전체
    const s = computeStats(list);
    const isGo = s.remainingRequired === 0;

    const lines = [];
    lines.push(`# LaunchGuard 런북 — ${preset.label}`);
    lines.push('');
    lines.push(isGo
      ? '- 판정: **GO** — 필수 항목 모두 완료 (출시 가능)'
      : `- 판정: **HOLD** — 필수 ${s.remainingRequired}개 미완료 (출시 보류)`);
    lines.push(`- 진행률: ${s.done}/${s.total} (${s.pct}%)`);
    lines.push(`- 옵션: 결제/광고 사용 ${state.toggles.payment ? '✅' : '⬜'} · 외부 API 사용 ${state.toggles.externalApi ? '✅' : '⬜'}`);

    DATA.phases.forEach((ph) => {
      const items = phaseItems(preset, ph.key, list);
      if (!items.length) return;
      lines.push('');
      lines.push(`## ${ph.label} (${ph.range})`);
      items.forEach((it) => {
        lines.push(`- [${state.checked[it.id] ? 'x' : ' '}] **${it.title}** (${it.priority})`);
        lines.push(`  - 검증: ${it.check}`);
        lines.push(`  - 대응: ${it.hint}`);
      });
    });

    lines.push('');
    lines.push('## 롤백 메모');
    lines.push(markdownRollbackTable(preset));
    return `${lines.join('\n')}\n`;
  }

  function buildRollbackSummary() {
    const preset = getPreset();
    return `## 롤백 기준표 — ${preset.label}\n\n${markdownRollbackTable(preset)}\n`;
  }

  function buildShareUrl() {
    const preset = getPreset();
    const ids = preset.items.filter((it) => state.checked[it.id]).map((it) => it.id);
    const parts = [
      `p=${encodeURIComponent(state.preset)}`,
      `pay=${state.toggles.payment ? 1 : 0}`,
      `api=${state.toggles.externalApi ? 1 : 0}`
    ];
    if (ids.length) parts.push(`c=${ids.map(encodeURIComponent).join(',')}`);
    return `${location.origin}${location.pathname}?${parts.join('&')}`;
  }

  /* ── 클립보드 · 다운로드 · 토스트 ──────────── */
  async function copyText(text) {
    if (navigator.clipboard && window.isSecureContext) {
      try {
        await navigator.clipboard.writeText(text);
        return true;
      } catch (e) {
        /* 아래 폴백 시도 */
      }
    }
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.top = '-1000px';
      ta.style.left = '0';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      ta.setSelectionRange(0, ta.value.length);
      const ok = document.execCommand('copy');
      ta.remove();
      return ok;
    } catch (e) {
      return false;
    }
  }

  function downloadMarkdown() {
    const md = buildMarkdown();
    const preset = getPreset();
    const d = new Date();
    const ymd = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `launchguard-${preset.id}-${ymd}.md`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
    showToast('Markdown 파일을 내려받았어요');
  }

  function showToast(msg) {
    const el = $('#toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 2200);
  }

  /* ── 모달 ──────────────────────────────────── */
  function getFocusable(root) {
    return $$('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])', root)
      .filter((el) => !el.disabled && !el.hidden && el.offsetParent !== null);
  }

  function openModal(el, returnFocus, initialFocusSel) {
    if (openModalEl && openModalEl !== el) closeModal(openModalEl, false);
    modalReturnFocus = returnFocus || document.activeElement;
    openModalEl = el;
    el.hidden = false;
    const target = (initialFocusSel && $(initialFocusSel, el)) || getFocusable(el)[0];
    if (target) target.focus();
  }

  function closeModal(el, restoreFocus = true) {
    if (!el || el.hidden) return;
    el.hidden = true;
    if (openModalEl === el) openModalEl = null;
    if (restoreFocus && modalReturnFocus && document.contains(modalReturnFocus) && typeof modalReturnFocus.focus === 'function') {
      modalReturnFocus.focus();
    }
    if (!openModalEl) modalReturnFocus = null;
  }

  function bindModalDismiss() {
    $$('.modal-backdrop').forEach((backdrop) => {
      backdrop.addEventListener('click', (e) => {
        if (e.target === backdrop) closeModal(backdrop);
      });
    });
    document.addEventListener('keydown', (e) => {
      if (!openModalEl) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        closeModal(openModalEl);
        return;
      }
      if (e.key === 'Tab') {
        const f = getFocusable(openModalEl);
        if (!f.length) return;
        const first = f[0];
        const last = f[f.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    });
  }

  /* ── 렌더 · 커밋 ───────────────────────────── */
  function render() {
    updateControls();
    updateStatus();
    rerenderChecklist();
    renderRollback();
  }

  function commit() {
    saveState();
    render();
  }

  function resetAll() {
    state = defaultState();
    expanded.clear();
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch (e) { /* 무시 */ }
    if (location.search) history.replaceState(null, '', location.pathname);
    closeModal($('#modal-reset'));
    render();
    showToast('초기화했어요');
  }

  /* ── 이벤트 ────────────────────────────────── */
  function bindEvents() {
    $('#preset-group').addEventListener('click', (e) => {
      const btn = e.target.closest('.preset-btn');
      if (!btn || state.preset === btn.dataset.preset) return;
      state.preset = btn.dataset.preset;
      commit();
    });

    $('#toggle-group').addEventListener('click', (e) => {
      const btn = e.target.closest('.toggle-btn');
      if (!btn) return;
      const key = btn.dataset.toggle;
      if (!TOGGLE_KEYS.includes(key)) return;
      state.toggles[key] = !state.toggles[key];
      commit();
    });

    $('#filter-group').addEventListener('click', (e) => {
      const chip = e.target.closest('.chip');
      if (!chip || state.filter === chip.dataset.filter) return;
      if (!FILTERS.includes(chip.dataset.filter)) return;
      state.filter = chip.dataset.filter;
      commit();
    });

    const list = $('#checklist');
    list.addEventListener('change', (e) => {
      const cb = e.target.closest('input.check');
      if (!cb) return;
      const id = cb.dataset.id;
      if (cb.checked) state.checked[id] = true; else delete state.checked[id];
      commit();
    });
    list.addEventListener('click', (e) => {
      const card = e.target.closest('.card');
      if (!card) return;
      if (e.target.closest('.check-wrap') || e.target.closest('label') || e.target.closest('input')) return;
      if (e.target.closest('.card-detail')) return;
      setCardExpanded(card.dataset.id, !expanded.has(card.dataset.id));
    });

    $('#btn-share').addEventListener('click', async () => {
      const ok = await copyText(buildShareUrl());
      showToast(ok ? '공유 URL을 복사했어요' : COPY_FAIL);
    });
    $('#btn-md').addEventListener('click', async () => {
      const ok = await copyText(buildMarkdown());
      showToast(ok ? 'Markdown을 복사했어요' : COPY_FAIL);
    });
    $('#btn-download').addEventListener('click', downloadMarkdown);
    $('#btn-rb').addEventListener('click', async () => {
      const ok = await copyText(buildRollbackSummary());
      showToast(ok ? '롤백 기준표를 복사했어요' : COPY_FAIL);
    });

    $('#btn-reset').addEventListener('click', (e) => openModal($('#modal-reset'), e.currentTarget, '#reset-cancel'));
    $('#reset-cancel').addEventListener('click', () => closeModal($('#modal-reset')));
    $('#reset-confirm').addEventListener('click', resetAll);

    $('#btn-upsell').addEventListener('click', (e) => openModal($('#modal-upsell'), e.currentTarget, '#upsell-close'));
    $('#upsell-close').addEventListener('click', () => closeModal($('#modal-upsell')));
  }

  function showLoadError(err) {
    $('#checklist').innerHTML = '<p class="empty load-error">체크리스트 데이터를 불러오지 못했어요. 저장소를 로컬 서버로 열어 주세요 — <code>python3 -m http.server 8000</code> → <code>http://localhost:8000</code></p>';
    $('#verdict-detail').textContent = '데이터 로드 실패';
    $('#progress-count').textContent = '';
    if (err && window.console && console.warn) console.warn('LaunchGuard data load failed:', err);
  }

  /* ── 초기화 ────────────────────────────────── */
  async function init() {
    try {
      const res = await fetch('data/presets.json', { cache: 'no-store' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      DATA = await res.json();
      if (!DATA || !Array.isArray(DATA.presets) || !DATA.presets.length || !Array.isArray(DATA.phases)) {
        throw new Error('presets.json 형식이 올바르지 않습니다');
      }
    } catch (err) {
      showLoadError(err);
      return;
    }

    const loaded = loadState();
    state = loaded.state;

    renderControls();
    bindEvents();
    bindModalDismiss();

    if (loaded.fromUrl) {
      saveState();
      if (location.search) history.replaceState(null, '', location.pathname);
    }
    render();
  }

  init();
})();
