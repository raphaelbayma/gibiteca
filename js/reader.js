// Leitor em tela cheia: paginado (esq→dir ou dir→esq), página dupla e rolagem vertical.
import { store } from './store.js';
import { openBook, makeThumb } from './formats.js';
import { getBookBlob, inspect } from './sources.js';
import { esc, fmtBytes } from './ui.js';

const ICON = {
  back: '<svg viewBox="0 0 24 24"><path d="M15 18l-6-6 6-6"/></svg>',
  ltr: '<svg viewBox="0 0 24 24"><path d="M4 12h14M13 6l6 6-6 6"/></svg>',
  rtl: '<svg viewBox="0 0 24 24"><path d="M20 12H6M11 6l-6 6 6 6"/></svg>',
  vertical: '<svg viewBox="0 0 24 24"><path d="M12 4v14M6 13l6 6 6-6"/></svg>',
  double: '<svg viewBox="0 0 24 24"><rect x="3" y="5" width="8" height="14" rx="1"/><rect x="13" y="5" width="8" height="14" rx="1"/></svg>',
  full: '<svg viewBox="0 0 24 24"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg>',
};

export async function openReader(item, { onClose, onFinished, getNext, onNext } = {}) {
  // Nunca empilha dois leitores.
  document.querySelectorAll('.reader').forEach((r) => (r.closeReader ? r.closeReader({ silent: true }) : r.remove()));
  const root = document.createElement('div');
  root.className = 'reader';
  root.innerHTML = `
    <div class="r-loading"><div class="spinner"></div><p class="r-msg">Abrindo ${esc(item.title)}…</p>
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
    // Salva na hora a última página vista (o salvamento normal espera 250 ms).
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
  root.closeReader = close; // usado pelo roteador ao navegar para fora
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
  const prog = store.progress(item.id);
  let page = prog && !prog.finished ? Math.min(prog.page, count - 1) : 0;
  let zoomed = false;

  root.innerHTML = `
    <div class="r-stage"></div>
    <div class="r-ui">
      <div class="r-top">
        <button class="ibtn r-back" title="Voltar (Esc)">${ICON.back}</button>
        <div class="r-title">${esc(item.title)}</div>
        <div class="r-modes">
          <button class="ibtn" data-mode="ltr" title="Ocidental: esquerda → direita">${ICON.ltr}</button>
          <button class="ibtn" data-mode="rtl" title="Mangá: direita → esquerda">${ICON.rtl}</button>
          <button class="ibtn" data-mode="vertical" title="Rolagem vertical (webtoon)">${ICON.vertical}</button>
          <button class="ibtn r-double" title="Página dupla na horizontal (D)">${ICON.double}</button>
          <button class="ibtn r-full" title="Tela cheia (F)">${ICON.full}</button>
        </div>
      </div>
      <div class="r-bottom">
        <span class="r-count"></span>
        <input type="range" class="r-slider" min="1" max="${count}" step="1">
      </div>
    </div>`;
  const stage = root.querySelector('.r-stage');
  const ui = root.querySelector('.r-ui');
  const slider = root.querySelector('.r-slider');
  const counter = root.querySelector('.r-count');
  let uiVisible = true;
  let hideTimer;
  const toggleUi = (v = !uiVisible) => {
    uiVisible = v;
    ui.classList.toggle('hidden', !v);
    root.classList.toggle('idle', !v);
  };
  const autoHide = (ms = 2200) => { clearTimeout(hideTimer); hideTimer = setTimeout(() => { if (!ui.matches(':hover')) toggleUi(false); }, ms); };
  autoHide(1800);

  // PC: mover o mouse mostra os controles; parado, eles somem junto com o cursor.
  root.addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse') return;
    if (!uiVisible) toggleUi(true);
    autoHide();
  });

  const toggleFull = () => {
    if (document.fullscreenElement) document.exitFullscreen();
    else root.requestFullscreen?.().catch(() => {});
  };
  root.querySelector('.r-back').onclick = close;
  root.querySelector('.r-full').onclick = toggleFull;

  // Cartão de fim de edição: próxima da série ou voltar.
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
      render();
    };
  });
  root.querySelector('.r-double').onclick = () => {
    double = !double;
    store.saveSettings({ doublePage: double });
    render();
  };

  const isSpread = () => double && mode !== 'vertical' && window.innerWidth > window.innerHeight && window.innerWidth >= 700;

  const persist = () => {
    clearTimeout(saveTimer);
    const shown = isSpread() && page > 0 ? Math.min(page + 1, count - 1) : page;
    pendingSave = async () => {
      saveTimer = null;
      pendingSave = null;
      const finished = await store.recordPage(item.id, shown, count);
      if (finished) onFinished?.(item);
    };
    saveTimer = setTimeout(() => pendingSave?.(), 250);
  };

  const updateChrome = () => {
    const shown = isSpread() && page > 0 && page + 1 < count ? `${page + 1}–${page + 2}` : `${page + 1}`;
    counter.textContent = `${shown} / ${count}`;
    slider.value = page + 1;
    slider.classList.toggle('rtl', mode === 'rtl');
    root.querySelectorAll('[data-mode]').forEach((b) => b.classList.toggle('on', b.dataset.mode === mode));
    root.querySelector('.r-double').classList.toggle('on', double);
    root.querySelector('.r-double').style.display = mode === 'vertical' ? 'none' : '';
  };

  // --- Modo paginado -------------------------------------------------------------------
  async function showPaged() {
    const want = page;
    // Página dupla: capa sozinha, depois pares (1–2, 3–4…), como numa revista aberta.
    const pages = isSpread() && page > 0 ? [page, page + 1].filter((p) => p < count) : [page];
    if (mode === 'rtl') pages.reverse();
    const urls = await Promise.all(pages.map((p) => book.page(p)));
    if (want !== page || mode === 'vertical') return;
    stage.className = `r-stage paged${pages.length > 1 ? ' spread' : ''}${zoomed ? ' zoomed' : ''}`;
    stage.innerHTML = urls.map((u) => `<img src="${u}" alt="" draggable="false">`).join('');
    stage.scrollTo(0, 0);
    updateChrome();
    persist();
    for (let k = 1; k <= 4; k++) if (page + k < count) book.page(page + k).catch(() => {});
    book.trim(page);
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
    observer?.disconnect();
    visObserver?.disconnect();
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
        if (en.isIntersecting) {
          page = +en.target.dataset.i;
          updateChrome();
          persist();
        }
      }
    }, { root: stage, threshold: 0.5 });
    stage.querySelectorAll('.vpage').forEach((el) => { observer.observe(el); visObserver.observe(el); });
    const target = stage.querySelector(`.vpage[data-i="${page}"]`);
    if (page > 0) {
      book.page(page).then(() => setTimeout(() => target?.scrollIntoView(), 50));
    }
    updateChrome();
  }

  function render() {
    if (mode === 'vertical') showVertical();
    else {
      observer?.disconnect();
      visObserver?.disconnect();
      if (isSpread() && page > 0 && page % 2 === 0) page -= 1; // alinha aos pares 1–2, 3–4…
      showPaged();
    }
  }

  // --- Interações ---------------------------------------------------------------------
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
    if (!zoomed && quick && Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) {
      // Gesto: arrastar para a esquerda avança no ocidental; no mangá, o inverso.
      if ((dx < 0) !== (mode === 'rtl')) forward(); else backward();
      return;
    }
    if (Math.abs(dx) > 10 || Math.abs(dy) > 10) return;
    const now = Date.now();
    const x = e.clientX / window.innerWidth;
    // Bordas viram a página na hora; o toque duplo (zoom) fica só no centro.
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
        const img = stage.querySelector('img');
        requestAnimationFrame(() => {
          const r = stage.getBoundingClientRect();
          stage.scrollTo((e.clientX / r.width) * (stage.scrollWidth - r.width), (e.clientY / r.height) * (stage.scrollHeight - r.height));
        });
        void img;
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

  document.removeEventListener('keydown', onKey);
  window.removeEventListener('resize', onResize);
  // PC: roda do mouse vira a página (no modo paginado, sem zoom).
  let wheelAcc = 0, wheelLock = 0;
  stage.addEventListener('wheel', (e) => {
    if (mode === 'vertical' || zoomed) return;
    e.preventDefault();
    if (Date.now() < wheelLock) return;
    wheelAcc += e.deltaY + e.deltaX;
    if (Math.abs(wheelAcc) > 60) {
      (wheelAcc > 0 ? forward : backward)();
      wheelAcc = 0;
      wheelLock = Date.now() + 280;
    }
  }, { passive: false });

  onKey = (e) => {
    if (e.target?.matches?.('input, textarea, select') && e.key !== 'Escape') return;
    if (!endCard.classList.contains('hidden')) {
      if (e.key === 'Escape') showEnd(false);
      else if (e.key === 'Enter' && nextItem) onNext?.(nextItem);
      return;
    }
    if (e.key === 'Escape') { if (zoomed) { zoomed = false; stage.classList.remove('zoomed'); } else close(); return; }
    if (e.key === 'f' || e.key === 'F') { toggleFull(); return; }
    if ((e.key === 'd' || e.key === 'D') && mode !== 'vertical') { root.querySelector('.r-double').click(); return; }
    if (mode === 'vertical') return;
    const ltr = mode !== 'rtl';
    if (e.key === 'ArrowRight') (ltr ? forward : backward)();
    else if (e.key === 'ArrowLeft') (ltr ? backward : forward)();
    else if (e.key === ' ' || e.key === 'PageDown') { e.preventDefault(); forward(); }
    else if (e.key === 'PageUp') backward();
    else if (e.key === 'Home') { page = 0; showPaged(); }
    else if (e.key === 'End') { page = count - 1; showPaged(); }
  };
  document.addEventListener('keydown', onKey);
  let resizeTimer;
  onResize = () => { clearTimeout(resizeTimer); resizeTimer = setTimeout(() => { if (mode !== 'vertical') render(); }, 150); };
  window.addEventListener('resize', onResize);

  render();
  if (!item.cover) book.page(0).then((u) => makeThumb(u)).then((c) => { item.cover = c; store.saveItem(item); }).catch(() => {});
}
