// Leitor em tela cheia. Modos: paginado (esq→dir, dir→esq, página dupla), vertical (webtoon) e
// Guided View (zoom por painéis). Barra de progresso, miniaturas, brilho, favoritos,
// atalhos de teclado, roda do mouse, toques e gestos.
import { store } from './store.js';
import { openBook, makeThumb } from './formats.js';
import { getBookBlob, inspect } from './sources.js';
import { esc, fmtBytes } from './ui.js';
import { detectPanels } from './panels.js';

const ICON = {
  back: '<svg viewBox="0 0 24 24"><path d="M15 18l-6-6 6-6"/></svg>',
  ltr: '<svg viewBox="0 0 24 24"><path d="M4 12h14M13 6l6 6-6 6"/></svg>',
  rtl: '<svg viewBox="0 0 24 24"><path d="M20 12H6M11 6l-6 6 6 6"/></svg>',
  vertical: '<svg viewBox="0 0 24 24"><path d="M12 4v14M6 13l6 6 6-6"/></svg>',
  double: '<svg viewBox="0 0 24 24"><rect x="3" y="5" width="8" height="14" rx="1"/><rect x="13" y="5" width="8" height="14" rx="1"/></svg>',
  full: '<svg viewBox="0 0 24 24"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg>',
  guided: '<svg viewBox="0 0 24 24"><rect x="3" y="3" width="8" height="6"/><rect x="13" y="3" width="8" height="6"/><rect x="3" y="11" width="8" height="10"/><rect x="13" y="11" width="8" height="10"/></svg>',
  fit: '<svg viewBox="0 0 24 24"><path d="M3 9V3h6M21 9V3h-6M3 15v6h6M21 15v6h-6"/></svg>',
  bookmark: '<svg viewBox="0 0 24 24"><path d="M6 3h12v18l-6-4-6 4z"/></svg>',
  thumbs: '<svg viewBox="0 0 24 24"><rect x="3" y="4" width="4" height="16"/><rect x="10" y="4" width="4" height="16"/><rect x="17" y="4" width="4" height="16"/></svg>',
  brightness: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="4"/><path d="M12 2v3M12 19v3M4.2 4.2l2.1 2.1M17.7 17.7l2.1 2.1M2 12h3M19 12h3M4.2 19.8l2.1-2.1M17.7 6.3l2.1-2.1"/></svg>',
  help: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/><path d="M9.5 9a2.5 2.5 0 0 1 5 0c0 1.5-2 2-2.5 3M12 17v.01"/></svg>',
};

export async function openReader(item, { onClose, onFinished, getNext, onNext } = {}) {
  // Nunca empilha dois leitores.
  document.querySelectorAll('.reader').forEach((r) => (r.closeReader ? r.closeReader({ silent: true }) : r.remove()));
  const root = document.createElement('div');
  root.className = 'reader';
  root.innerHTML = `<div class="r-loading"><div class="spinner"></div><p class="r-msg">Abrindo ${esc(item.title)}…</p>
    <div class="r-prog"><i></i></div><button class="btn ghost r-cancel">Cancelar</button></div>`;
  document.body.appendChild(root);
  document.body.classList.add('reading');

  let closed = false;
  let book;
  let onKey = (e) => { if (e.key === 'Escape') close(); };
  let onResize = () => {};
  document.addEventListener('keydown', onKey);
  window.addEventListener('resize', onResize);
  const close = ({ silent = false } = {}) => {
    if (closed) return;
    closed = true;
    if (silent) onClose = null;
    if (saveTimer) { clearTimeout(saveTimer); pendingSave?.(); }
    book?.close();
    document.removeEventListener('keydown', onKey);
    window.removeEventListener('resize', onResize);
    root.remove();
    document.body.classList.remove('reading');
    if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
    onClose?.();
  };
  root.querySelector('.r-cancel').onclick = close;
  root.closeReader = close;
  let saveTimer, pendingSave;

  const msg = root.querySelector('.r-msg');
  const bar = root.querySelector('.r-prog i');
  try {
    const blob = await getBookBlob(item, (got, total, extra) => {
      const pct = total ? Math.round((got / total) * 100) : null;
      bar.style.width = `${pct ?? 30}%`;
      msg.textContent = `Carregando ${fmtBytes(got)}${total ? ` de ${fmtBytes(total)}` : ''}${extra?.peers != null ? ` · ${extra.peers} peers` : ''}`;
    });
    if (closed) return;
    msg.textContent = 'Preparando páginas…';
    if (!item.pageCount || !item.cover || !item.comicInfoApplied) {
      await inspect(item, blob).catch(() => {});
      await store.saveItem(item);
    }
    book = await openBook(blob);
  } catch (e) {
    if (closed) return;
    root.querySelector('.r-loading').innerHTML = `<p class="r-err">${esc(e.message)}</p><button class="btn r-cancel">Voltar</button>`;
    root.querySelector('.r-cancel').onclick = close;
    return;
  }
  if (closed) { book.close(); return; }

  const count = book.count;
  if (item.pageCount !== count) { item.pageCount = count; store.saveItem(item); }
  const settings = store.settings();
  let mode = item.direction || 'ltr';
  let double = settings.doublePage;
  let fit = settings.fit || 'contain';           // contain | width | height | original
  let brightness = settings.brightness ?? 1;      // 0.2..1
  let guided = false;                              // Guided View (zoom por painéis)
  let panels = [];                                 // painéis da página atual
  let panelIdx = 0;                                // painel corrente
  let showThumbs = settings.showThumbs ?? false;   // tira de miniaturas no rodapé
  const prog = store.progress(item.id);
  let page = prog && !prog.finished ? Math.min(prog.page, count - 1) : 0;
  let zoomed = false;                              // zoom manual por duplo-toque
  item.bookmarks ||= [];

  // --- Chrome do leitor -----------------------------------------------------------------
  root.innerHTML = `
    <div class="r-topbar"><i class="r-pbar"></i></div>
    <div class="r-stage"></div>
    <div class="r-bright" style="--b:${1 - brightness}"></div>
    <div class="r-ui">
      <div class="r-top">
        <button class="ibtn r-back" title="Voltar (Esc)">${ICON.back}</button>
        <div class="r-title">${esc(item.title)}</div>
        <div class="r-modes">
          <button class="ibtn r-bm" title="Marcar esta página (B)">${ICON.bookmark}</button>
          <button class="ibtn r-fit" title="Ajuste: contém/largura/altura/original (Z)">${ICON.fit}</button>
          <button class="ibtn r-bright-btn" title="Brilho">${ICON.brightness}</button>
          <button class="ibtn r-thumbs" title="Miniaturas (T)">${ICON.thumbs}</button>
          <button class="ibtn r-guided" title="Guided view: zoom por painéis (G)">${ICON.guided}</button>
          <button class="ibtn" data-mode="ltr" title="Ocidental: esquerda → direita">${ICON.ltr}</button>
          <button class="ibtn" data-mode="rtl" title="Mangá: direita → esquerda">${ICON.rtl}</button>
          <button class="ibtn" data-mode="vertical" title="Rolagem vertical (webtoon)">${ICON.vertical}</button>
          <button class="ibtn r-double" title="Página dupla (D)">${ICON.double}</button>
          <button class="ibtn r-full" title="Tela cheia (F)">${ICON.full}</button>
          <button class="ibtn r-help" title="Atalhos (?)">${ICON.help}</button>
        </div>
      </div>
      <div class="r-bottom">
        <span class="r-count"></span>
        <input type="number" class="r-jump" min="1" max="${count}" step="1" title="Ir para a página" aria-label="Ir para a página">
        <input type="range" class="r-slider" min="1" max="${count}" step="1">
      </div>
      <div class="r-thumbrow"></div>
    </div>
    <div class="r-panel r-brightp hidden">
      <label>Brilho <input type="range" class="r-bright-slider" min="20" max="100" step="5" value="${Math.round(brightness * 100)}"></label>
    </div>
    <div class="r-panel r-helpp hidden">
      <h3>Atalhos</h3>
      <dl>
        <dt>← →, espaço, PgUp/PgDn</dt><dd>virar a página</dd>
        <dt>Home / End</dt><dd>primeira / última</dd>
        <dt>F</dt><dd>tela cheia</dd>
        <dt>D</dt><dd>página dupla</dd>
        <dt>G</dt><dd>Guided view (zoom por painéis)</dd>
        <dt>Z</dt><dd>trocar o ajuste da página</dd>
        <dt>T</dt><dd>miniaturas</dd>
        <dt>B</dt><dd>marcar / desmarcar página</dd>
        <dt>duplo-clique</dt><dd>zoom na posição</dd>
        <dt>Esc</dt><dd>sair do zoom ou fechar</dd>
      </dl>
      <button class="btn ghost r-helpclose">Fechar</button>
    </div>`;
  const stage = root.querySelector('.r-stage');
  const ui = root.querySelector('.r-ui');
  const slider = root.querySelector('.r-slider');
  const jump = root.querySelector('.r-jump');
  const counter = root.querySelector('.r-count');
  const topbar = root.querySelector('.r-pbar');
  const thumbRow = root.querySelector('.r-thumbrow');
  const brightLayer = root.querySelector('.r-bright');

  // --- Mostrar/esconder controles ------------------------------------------------------
  let uiVisible = true;
  let hideTimer;
  const toggleUi = (v = !uiVisible) => {
    uiVisible = v;
    ui.classList.toggle('hidden', !v);
    root.classList.toggle('idle', !v);
  };
  const autoHide = (ms = 2200) => { clearTimeout(hideTimer); hideTimer = setTimeout(() => { if (!ui.matches(':hover')) toggleUi(false); }, ms); };
  autoHide(1800);
  root.addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse') return;
    if (!uiVisible) toggleUi(true);
    autoHide();
  });

  // --- Botões auxiliares ----------------------------------------------------------------
  const toggleFull = () => {
    if (document.fullscreenElement) document.exitFullscreen();
    else root.requestFullscreen?.().catch(() => {});
  };
  root.querySelector('.r-back').onclick = close;
  root.querySelector('.r-full').onclick = toggleFull;
  root.querySelector('.r-help').onclick = () => root.querySelector('.r-helpp').classList.toggle('hidden');
  root.querySelector('.r-helpclose').onclick = () => root.querySelector('.r-helpp').classList.add('hidden');
  const brightP = root.querySelector('.r-brightp');
  root.querySelector('.r-bright-btn').onclick = () => brightP.classList.toggle('hidden');
  root.querySelector('.r-bright-slider').oninput = (e) => {
    brightness = e.target.value / 100;
    brightLayer.style.setProperty('--b', 1 - brightness);
    store.saveSettings({ brightness });
  };
  root.querySelector('.r-thumbs').onclick = () => { showThumbs = !showThumbs; store.saveSettings({ showThumbs }); updateThumbs(); };
  root.querySelector('.r-bm').onclick = () => toggleBookmark(page);
  const fitCycle = ['contain', 'width', 'height', 'original'];
  root.querySelector('.r-fit').onclick = () => {
    fit = fitCycle[(fitCycle.indexOf(fit) + 1) % fitCycle.length];
    store.saveSettings({ fit });
    applyFit();
  };

  // --- Cartão de fim de edição ---------------------------------------------------------
  const nextItem = getNext?.();
  const endCard = document.createElement('div');
  endCard.className = 'r-end hidden';
  endCard.innerHTML = `<div class="r-end-box">
    <small>Fim de</small><h2>${esc(item.title)}</h2>
    ${nextItem ? `<p class="muted">A seguir na série</p><button class="btn r-next">▶ Ler ${esc(nextItem.title)}</button>` : '<p class="muted">Você chegou ao fim desta série na sua estante.</p>'}
    <div class="actions"><button class="btn ghost r-leave">Voltar</button><button class="btn ghost r-stay">Ficar nesta página</button></div>
  </div>`;
  root.appendChild(endCard);
  const showEnd = (v = true) => { endCard.classList.toggle('hidden', !v); if (v) toggleUi(false); };
  endCard.querySelector('.r-leave').onclick = close;
  endCard.querySelector('.r-stay').onclick = () => showEnd(false);
  endCard.querySelector('.r-next')?.addEventListener('click', () => onNext?.(nextItem));
  root.querySelectorAll('[data-mode]').forEach((b) => {
    b.onclick = () => {
      mode = b.dataset.mode;
      item.direction = mode;
      store.saveItem(item);
      guided = false;
      render();
    };
  });
  root.querySelector('.r-double').onclick = () => {
    double = !double;
    store.saveSettings({ doublePage: double });
    render();
  };
  root.querySelector('.r-guided').onclick = () => setGuided(!guided);

  const isSpread = () => double && mode !== 'vertical' && window.innerWidth > window.innerHeight && window.innerWidth >= 700;

  // --- Progresso de leitura (persistência) ---------------------------------------------
  const persist = () => {
    clearTimeout(saveTimer);
    const shown = isSpread() && page > 0 ? Math.min(page + 1, count - 1) : page;
    pendingSave = async () => {
      saveTimer = null; pendingSave = null;
      const finished = await store.recordPage(item.id, shown, count);
      if (finished) onFinished?.(item);
    };
    saveTimer = setTimeout(() => pendingSave?.(), 250);
  };

  // --- Chrome: contadores, barra de progresso, pageinput --------------------------------
  const updateChrome = () => {
    const shown = isSpread() && page > 0 && page + 1 < count ? `${page + 1}–${page + 2}` : `${page + 1}`;
    counter.textContent = `${shown} / ${count}`;
    slider.value = page + 1;
    jump.value = page + 1;
    topbar.style.width = `${Math.round(((page + 1) / count) * 100)}%`;
    slider.classList.toggle('rtl', mode === 'rtl');
    root.querySelectorAll('[data-mode]').forEach((b) => b.classList.toggle('on', b.dataset.mode === mode));
    root.querySelector('.r-double').classList.toggle('on', double);
    root.querySelector('.r-double').style.display = mode === 'vertical' ? 'none' : '';
    root.querySelector('.r-guided').classList.toggle('on', guided);
    root.querySelector('.r-guided').style.display = mode === 'vertical' ? 'none' : '';
    root.querySelector('.r-bm').classList.toggle('on', isBookmarked(page));
    root.querySelector('.r-thumbs').classList.toggle('on', showThumbs);
  };

  function applyFit() {
    stage.dataset.fit = fit;
  }

  // --- Miniaturas (tira no rodapé) -----------------------------------------------------
  const thumbCache = new Map();
  async function updateThumbs() {
    thumbRow.classList.toggle('hidden', !showThumbs || mode === 'vertical');
    if (!showThumbs || mode === 'vertical') return;
    const half = 8;
    const start = Math.max(0, page - half);
    const end = Math.min(count, page + half + 1);
    const ids = Array.from({ length: end - start }, (_, i) => start + i);
    thumbRow.innerHTML = ids.map((i) => `<button class="r-thumb ${i === page ? 'on' : ''}" data-i="${i}"><span class="r-thumb-n">${i + 1}</span></button>`).join('');
    thumbRow.querySelectorAll('.r-thumb').forEach((btn) => {
      btn.onclick = () => { page = +btn.dataset.i; guided = false; zoomed = false; showPaged(); };
      const i = +btn.dataset.i;
      (thumbCache.get(i) || book.page(i).then((u) => makeThumb(u, 140)).then((t) => { thumbCache.set(i, t); return t; }))
        .then((t) => { if (btn.isConnected) btn.style.backgroundImage = `url(${t})`; }).catch(() => {});
    });
  }

  // --- Favoritos (bookmarks) -----------------------------------------------------------
  const isBookmarked = (p) => item.bookmarks.includes(p);
  function toggleBookmark(p) {
    const i = item.bookmarks.indexOf(p);
    if (i >= 0) item.bookmarks.splice(i, 1);
    else { item.bookmarks.push(p); item.bookmarks.sort((a, b) => a - b); }
    store.saveItem(item);
    updateChrome();
  }

  // --- Guided View: zoom por painéis ---------------------------------------------------
  async function setGuided(on) {
    guided = !!on;
    zoomed = false;
    if (guided) { await ensurePanels(); panelIdx = 0; applyPanel(); }
    else { stage.classList.remove('guided'); stage.style.setProperty('--gz-x', '0'); stage.style.setProperty('--gz-y', '0'); stage.style.setProperty('--gz-s', '1'); }
    updateChrome();
  }
  async function ensurePanels() {
    const img = stage.querySelector('img');
    if (!img) { panels = []; return; }
    if (img.dataset.panelPage === String(page)) { panels = JSON.parse(img.dataset.panels || '[]'); return; }
    await new Promise((r) => (img.complete ? r() : img.addEventListener('load', r, { once: true })));
    panels = detectPanels(img, { rtl: mode === 'rtl' });
    // Em páginas quase vazias ou splash, o detector pode achar 1 único painel. Nessa caso
    // uma grade 2x3 dá sempre 6 "cells" úteis para o leitor avançar passo a passo.
    if (panels.length < 2) {
      const nw = img.naturalWidth, nh = img.naturalHeight;
      const cols = 2, rows = 3, cw = Math.floor(nw / cols), ch = Math.floor(nh / rows);
      panels = [];
      for (let r = 0; r < rows; r++) {
        const row = [];
        for (let c = 0; c < cols; c++) row.push({ x: c * cw, y: r * ch, w: cw, h: ch });
        if (mode === 'rtl') row.reverse();
        panels.push(...row);
      }
    }
    img.dataset.panelPage = String(page);
    img.dataset.panels = JSON.stringify(panels);
  }
  function applyPanel() {
    stage.classList.add('guided');
    stage.dataset.panelIdx = panelIdx;  // para depuração visível no DOM
    const img = stage.querySelector('img');
    if (!img || !panels.length) return;
    const p = panels[Math.max(0, Math.min(panelIdx, panels.length - 1))];
    // Partimos das dimensões naturais do img e do stage, SEM ler getBoundingClientRect
    // (que já poderia refletir o transform anterior).
    const sw = stage.clientWidth;
    const sh = stage.clientHeight;
    const nw = img.naturalWidth;
    const nh = img.naturalHeight;
    if (!sw || !sh || !nw || !nh) return;
    const margin = Math.min(sw, sh) * 0.04;
    // Tamanho da imagem em modo "contain" (object-fit implícito do CSS do leitor).
    const containScale = Math.min(sw / nw, sh / nh);
    const dw = nw * containScale;
    const dh = nh * containScale;
    const ox = (sw - dw) / 2;
    const oy = (sh - dh) / 2;
    // Fator de zoom necessário para que o painel caiba no stage com a margem.
    const z = Math.max(1, Math.min(
      (sw - margin * 2) / (p.w * containScale),
      (sh - margin * 2) / (p.h * containScale)
    ));
    // Transform aplicado no img: translate(dx, dy) scale(z) com origem 0 0.
    // O img.local(0,0) fica em stage.(ox, oy); um ponto local (lx, ly) após o transform
    // vai para stage.(ox + lx*z + dx, oy + ly*z + dy).
    // Queremos que o centro do painel vire o centro do stage:
    //   ox + ((p.x + p.w/2) * containScale) * z + dx = sw/2
    const lcx = (p.x + p.w / 2) * containScale;   // em coords do img, não do stage
    const lcy = (p.y + p.h / 2) * containScale;
    const dx = sw / 2 - ox - lcx * z;
    const dy = sh / 2 - oy - lcy * z;
    stage.style.setProperty('--gz-s', z);
    stage.style.setProperty('--gz-x', `${dx}px`);
    stage.style.setProperty('--gz-y', `${dy}px`);
  }
  function guidedForward() {
    if (!panels.length) { forward(); return; }
    if (panelIdx < panels.length - 1) { panelIdx++; applyPanel(); }
    else { forward(); }
  }
  function guidedBackward() {
    if (panelIdx > 0) { panelIdx--; applyPanel(); }
    else { backward(); }
  }

  // --- Modo paginado -------------------------------------------------------------------
  async function showPaged() {
    const want = page;
    const pages = isSpread() && page > 0 ? [page, page + 1].filter((p) => p < count) : [page];
    if (mode === 'rtl') pages.reverse();
    const urls = await Promise.all(pages.map((p) => book.page(p)));
    if (want !== page || mode === 'vertical') return;
    stage.className = `r-stage paged${pages.length > 1 ? ' spread' : ''}${zoomed ? ' zoomed' : ''}${guided ? ' guided' : ''}`;
    stage.dataset.fit = fit;
    stage.innerHTML = urls.map((u) => `<img src="${u}" alt="" draggable="false">`).join('');
    stage.scrollTo(0, 0);
    stage.style.setProperty('--gz-s', '1');
    stage.style.setProperty('--gz-x', '0');
    stage.style.setProperty('--gz-y', '0');
    updateChrome();
    updateThumbs();
    persist();
    for (let k = 1; k <= 4; k++) if (page + k < count) book.page(page + k).catch(() => {});
    book.trim(page);
    if (guided) { await ensurePanels(); panelIdx = 0; applyPanel(); }
  }

  const go = (next) => {
    if (next > count - 1 && page >= count - (isSpread() && page > 0 ? 2 : 1)) { showEnd(true); return; }
    next = Math.max(0, Math.min(count - 1, next));
    if (next === page) return;
    page = next;
    zoomed = false;
    showPaged();
  };
  const forward = () => go(isSpread() ? (page === 0 ? 1 : page + 2) : page + 1);
  const backward = () => go(isSpread() ? (page <= 1 ? 0 : page - 2) : page - 1);

  // --- Modo vertical -----------------------------------------------------------------
  let observer, visObserver;
  function showVertical() {
    stage.className = 'r-stage vertical';
    stage.innerHTML = Array.from({ length: count }, (_, i) => `<div class="vpage" data-i="${i}"><img alt="" draggable="false"></div>`).join('')
      + '<div class="vend"><button class="btn">Fim · continuar</button></div>';
    stage.querySelector('.vend button').onclick = () => showEnd(true);
    observer?.disconnect(); visObserver?.disconnect();
    observer = new IntersectionObserver((entries) => {
      for (const en of entries) {
        if (!en.isIntersecting) continue;
        const el = en.target;
        const i = +el.dataset.i;
        if (el.dataset.loaded) continue;
        el.dataset.loaded = '1';
        book.page(i).then((u) => { el.querySelector('img').src = u; el.classList.add('loaded'); });
      }
    }, { root: stage, rootMargin: '2000px 0px' });
    visObserver = new IntersectionObserver((entries) => {
      for (const en of entries) {
        if (en.isIntersecting) { page = +en.target.dataset.i; updateChrome(); persist(); }
      }
    }, { root: stage, threshold: 0.5 });
    stage.querySelectorAll('.vpage').forEach((el) => { observer.observe(el); visObserver.observe(el); });
    if (page > 0) {
      const target = stage.querySelector(`.vpage[data-i="${page}"]`);
      book.page(page).then(() => setTimeout(() => target?.scrollIntoView(), 50));
    }
    updateChrome();
    updateThumbs();
  }

  function render() {
    if (mode === 'vertical') showVertical();
    else {
      observer?.disconnect(); visObserver?.disconnect();
      if (isSpread() && page > 0 && page % 2 === 0) page -= 1;
      showPaged();
    }
  }

  // --- Interações: toque, duplo-toque, swipe, teclado, roda ----------------------------
  let touch = null;
  let lastTap = 0;
  stage.addEventListener('pointerdown', (e) => { touch = { x: e.clientX, y: e.clientY, t: Date.now() }; });
  stage.addEventListener('pointerup', (e) => {
    if (!touch || mode === 'vertical') {
      if (mode === 'vertical' && touch && Math.hypot(e.clientX - touch.x, e.clientY - touch.y) < 10) toggleUi();
      touch = null;
      return;
    }
    const dx = e.clientX - touch.x;
    const dy = e.clientY - touch.y;
    const quick = Date.now() - touch.t < 600;
    touch = null;
    // Swipe
    if (!zoomed && !guided && quick && Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) {
      if ((dx < 0) !== (mode === 'rtl')) forward(); else backward();
      return;
    }
    if (Math.abs(dx) > 10 || Math.abs(dy) > 10) return;

    if (guided) {
      // No Guided View, qualquer toque avança o painel; toque em borda retrocede.
      const x = e.clientX / window.innerWidth;
      if (x < 0.15) guidedBackward();
      else guidedForward();
      return;
    }

    const now = Date.now();
    const x = e.clientX / window.innerWidth;
    if (!zoomed && (x < 0.3 || x > 0.7)) {
      lastTap = 0;
      if (x < 0.3) (mode === 'rtl' ? forward : backward)();
      else (mode === 'rtl' ? backward : forward)();
      return;
    }
    if (now - lastTap < 300) {
      lastTap = 0;
      zoomed = !zoomed;
      stage.classList.toggle('zoomed', zoomed);
      if (zoomed) {
        requestAnimationFrame(() => {
          const r = stage.getBoundingClientRect();
          stage.scrollTo((e.clientX / r.width) * (stage.scrollWidth - r.width), (e.clientY / r.height) * (stage.scrollHeight - r.height));
        });
      }
      return;
    }
    lastTap = now;
    setTimeout(() => { if (lastTap === now) toggleUi(); }, 280);
  });

  slider.addEventListener('input', () => {
    page = +slider.value - 1;
    if (mode === 'vertical') stage.querySelector(`.vpage[data-i="${page}"]`)?.scrollIntoView();
    else { zoomed = false; showPaged(); }
  });
  jump.addEventListener('change', () => {
    const p = Math.max(1, Math.min(count, +jump.value || 1)) - 1;
    page = p; zoomed = false;
    if (mode === 'vertical') stage.querySelector(`.vpage[data-i="${page}"]`)?.scrollIntoView();
    else showPaged();
  });

  document.removeEventListener('keydown', onKey);
  window.removeEventListener('resize', onResize);
  let wheelAcc = 0, wheelLock = 0;
  stage.addEventListener('wheel', (e) => {
    if (mode === 'vertical' || zoomed) return;
    e.preventDefault();
    if (Date.now() < wheelLock) return;
    wheelAcc += e.deltaY + e.deltaX;
    if (Math.abs(wheelAcc) > 60) {
      (wheelAcc > 0 ? (guided ? guidedForward : forward) : (guided ? guidedBackward : backward))();
      wheelAcc = 0; wheelLock = Date.now() + 240;
    }
  }, { passive: false });

  onKey = (e) => {
    if (e.target?.matches?.('input, textarea, select') && e.key !== 'Escape') return;
    if (!endCard.classList.contains('hidden')) {
      if (e.key === 'Escape') showEnd(false);
      else if (e.key === 'Enter' && nextItem) onNext?.(nextItem);
      return;
    }
    if (e.key === 'Escape') {
      if (guided) { setGuided(false); return; }
      if (zoomed) { zoomed = false; stage.classList.remove('zoomed'); return; }
      close(); return;
    }
    if (e.key === '?') { root.querySelector('.r-helpp').classList.toggle('hidden'); return; }
    if (e.key === 'f' || e.key === 'F') { toggleFull(); return; }
    if (e.key === 'g' || e.key === 'G') { setGuided(!guided); return; }
    if (e.key === 't' || e.key === 'T') { showThumbs = !showThumbs; store.saveSettings({ showThumbs }); updateThumbs(); return; }
    if (e.key === 'z' || e.key === 'Z') { root.querySelector('.r-fit').click(); return; }
    if (e.key === 'b' || e.key === 'B') { toggleBookmark(page); return; }
    if ((e.key === 'd' || e.key === 'D') && mode !== 'vertical') { root.querySelector('.r-double').click(); return; }
    if (mode === 'vertical') return;
    const ltr = mode !== 'rtl';
    const fwd = guided ? guidedForward : forward;
    const bwd = guided ? guidedBackward : backward;
    if (e.key === 'ArrowRight') (ltr ? fwd : bwd)();
    else if (e.key === 'ArrowLeft') (ltr ? bwd : fwd)();
    else if (e.key === ' ' || e.key === 'PageDown') { e.preventDefault(); fwd(); }
    else if (e.key === 'PageUp') bwd();
    else if (e.key === 'Home') { page = 0; showPaged(); }
    else if (e.key === 'End') { page = count - 1; showPaged(); }
  };
  document.addEventListener('keydown', onKey);
  let resizeTimer;
  onResize = () => { clearTimeout(resizeTimer); resizeTimer = setTimeout(() => {
    if (mode !== 'vertical') render();
    updateThumbs();
  }, 150); };
  window.addEventListener('resize', onResize);

  applyFit();
  render();
  if (!item.cover) book.page(0).then((u) => makeThumb(u)).then((c) => { item.cover = c; store.saveItem(item); }).catch(() => {});
}
