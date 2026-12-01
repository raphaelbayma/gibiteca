// Telas do catálogo: lançamentos, busca global, listas e páginas de obra, série e personagem.
import { store } from './store.js';
import * as D from './discover.js';
import { searchArchive, addArchiveItem, importFiles, addCommonsItem, saveOffline } from './sources.js';
import { norm } from './metadata.js';
import * as M from './match.js';
import * as X from './extras.js';
import { GENRE_PT, DEMOGRAPHIC_PT } from './catalog.js';
import { esc, toast, enc, coverHtml, empty, hue, card, fmtBytes } from './ui.js';

const view = () => document.getElementById('view');
const $ = (s, r = document) => r.querySelector(s);
const qs = () => new URLSearchParams(location.hash.split('?')[1] || '');
export function hrefWith(base, params) {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v != null && v !== '' && v !== false) p.set(k, v);
  const s = p.toString();
  return s ? `${base}?${s}` : base;
}
const opt = (v, label, cur) => `<option value="${esc(v)}" ${String(v) === String(cur ?? '') ? 'selected' : ''}>${esc(label)}</option>`;

export const SRC = { marvel: 'Marvel', dc: 'DC', anilist: 'AniList', ol: 'Open Library', commons: 'Wikimedia Commons' };
const LANG_PT = { eng: 'Inglês', por: 'Português', spa: 'Espanhol', fre: 'Francês', ger: 'Alemão', ita: 'Italiano', jpn: 'Japonês' };
const RELATION_PT = {
  SEQUEL: 'Sequência', PREQUEL: 'Prequela', SIDE_STORY: 'História paralela', SPIN_OFF: 'Spin-off', ALTERNATIVE: 'Versão alternativa',
  PARENT: 'Obra principal', ADAPTATION: 'Adaptação', SOURCE: 'Original', OTHER: 'Relacionado', CHARACTER: 'Mesmos personagens',
  SUMMARY: 'Resumo', COMPILATION: 'Compilação', CONTAINS: 'Contém',
};

// ---------------------------------------------------------------------------------------
// Datas em português
const MES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const MES_L = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const DIA = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
const asDate = (iso) => new Date(`${iso}T12:00:00`);
export function fmtDay(iso, prec = 'day') {
  if (!iso) return '';
  const d = asDate(iso);
  if (prec === 'year') return String(d.getFullYear());
  if (prec === 'month') return `${MES[d.getMonth()]}. ${d.getFullYear()}`;
  return `${d.getDate()} ${MES[d.getMonth()]}. ${d.getFullYear()}`;
}
export function fmtShort(iso) {
  if (!iso) return '';
  const d = asDate(iso);
  return `${DIA[d.getDay()].slice(0, 3)}, ${d.getDate()} ${MES[d.getMonth()]}`;
}
function fmtLongDay(iso) {
  const d = asDate(iso);
  const s = `${DIA[d.getDay()]}, ${d.getDate()} de ${MES_L[d.getMonth()]}`;
  return s[0].toUpperCase() + s.slice(1);
}
function weekLabel(wk) {
  const days = D.weekDays(wk);
  const a = days[0];
  const b = days[6];
  return a.getMonth() === b.getMonth()
    ? `${a.getDate()} a ${b.getDate()} de ${MES_L[b.getMonth()]} de ${b.getFullYear()}`
    : `${a.getDate()} de ${MES[a.getMonth()]}. a ${b.getDate()} de ${MES[b.getMonth()]}. de ${b.getFullYear()}`;
}

// ---------------------------------------------------------------------------------------
// Estante x catálogo: o que você já tem e já leu
function shelfIndex() {
  const P = store.progressMap();
  const byKey = new Map();
  const bySeriesNum = new Map();
  const bySeries = new Map();
  const byAnilist = new Map();
  for (const it of store.items()) {
    if (it.catalogKey) byKey.set(it.catalogKey, it);
    const s = norm(it.series);
    if (s) {
      bySeriesNum.set(`${s}#${it.number ?? it.volume ?? ''}`, it);
      if (!bySeries.has(s)) bySeries.set(s, it);
    }
    if (it.anilistId) byAnilist.set(String(it.anilistId), it);
  }
  const find = (e) => (e.src === 'item' ? store.item(e.id) : null)
    || byKey.get(e.key)
    || (e.src === 'anilist' ? byAnilist.get(String(e.id)) || bySeries.get(norm(e.title)) : null)
    || (e.number != null && e.seriesName && !e.isSeries ? bySeriesNum.get(`${norm(e.seriesName)}#${parseFloat(e.number)}`) : null)
    || (e.src === 'ol' ? bySeries.get(norm(e.title)) : null)
    || null;
  return { find, finished: (it) => !!P.get(it.id)?.finished };
}

export function workHref(e) {
  if (e.isSeries || e.type === 'serie') return `#/serie/${e.src}/${enc(e.id)}`;
  if (e.src === 'item') return `#/item/${enc(e.id)}`; // HQ que já está na estante
  if (e.src === 'xkcd') return `#/webcomic/xkcd/${enc(e.id)}`;
  if (e.src === 'libby') return e.url; // abre no Libby, por fora
  return `#/obra/${e.src}/${enc(e.id)}${e.src === 'ol' && e.edition ? `?ed=${enc(e.edition)}` : ''}`;
}

function xcard(e, { sub, shelf } = {}) {
  const it = shelf?.find(e);
  const want = store.inList('want', e.key);
  const flag = it ? `<span class="flag ${shelf.finished(it) ? 'done' : 'have'}">${shelf.finished(it) ? 'Lido' : 'Na estante'}</span>`
    : want ? '<span class="flag want">Quero ler</span>' : '';
  const ph = { cover: e.cover, title: e.title, series: e.seriesName || e.title, number: e.isSeries ? null : e.number };
  return `<a class="card x" href="${workHref(e)}">${coverHtml(ph)}${flag}<div class="ct">${esc(e.title)}</div>${sub ? `<div class="cs">${esc(sub)}</div>` : ''}</a>`;
}
const SKEL = '<div class="card skel"><div class="cover"></div><div class="ct">&nbsp;</div></div>';
const skelCards = (n = 12) => SKEL.repeat(n);
function skelRow(title) {
  return `<section class="row"><div class="row-h"><h2>${esc(title)}</h2></div><div class="scroller">${skelCards(8)}</div></section>`;
}
function xrow(title, entries, { href, sub, shelf, note } = {}) {
  if (!entries.length) return '';
  return `<section class="row"><div class="row-h"><h2>${esc(title)}</h2>${href ? `<a href="${href}" class="more">Ver tudo</a>` : ''}</div>
    ${note ? `<p class="row-note muted small">${note}</p>` : ''}
    <div class="scroller">${entries.map((e) => xcard(e, { sub: sub?.(e), shelf })).join('')}</div></section>`;
}
/** Substitui o espaço reservado pelo resultado; se a página mudou nesse meio-tempo, não faz nada. */
async function fill(el, fn, { quiet = false } = {}) {
  try {
    const html = await fn();
    if (el.isConnected) el.outerHTML = html || '';
  } catch (e) {
    if (el.isConnected) el.outerHTML = quiet ? '' : `<p class="rowerr muted small">${esc(e.message)}</p>`;
  }
}
const credits = () => `<div class="page"><p class="credits muted small">Catálogo com dados abertos de
  <a href="https://marvel.fandom.com" target="_blank" rel="noopener">Marvel Database</a> e
  <a href="https://dc.fandom.com" target="_blank" rel="noopener">DC Database</a> (comunidades Fandom, CC BY-SA),
  <a href="https://anilist.co" target="_blank" rel="noopener">AniList</a> e
  <a href="https://openlibrary.org" target="_blank" rel="noopener">Open Library</a> e
  <a href="https://commons.wikimedia.org" target="_blank" rel="noopener">Wikimedia Commons</a>.
  Só aparece o que já foi lançado até hoje.</p></div>`;

function discHead(tab, q = '', title = 'Lançamentos') {
  const tabs = [['hub', '#/lancamentos', 'Destaques'], ['hqs', '#/lancamentos/hqs', 'HQs da semana'], ['mangas', '#/lancamentos/mangas', 'Mangás'],
    ['livros', '#/lancamentos/livros', 'Livros e volumes'], ['gratis', '#/lancamentos/gratis', 'Grátis e livres'],
    ['biblioteca', '#/lancamentos/biblioteca', 'Biblioteca pública'], ['webcomics', '#/lancamentos/webcomics', 'Webcomics'],
    ['lista', '#/lista', 'Minha lista']];
  return `<h1>${esc(title)}</h1>
    <form class="gsearch" id="gsearch" role="search"><input type="search" name="q" value="${esc(q)}" placeholder="Buscar HQs, mangás, séries, personagens, autores…" autocomplete="off" enterkeyhint="search" aria-label="Buscar no catálogo"><button class="btn">Buscar</button></form>
    <div class="tabs">${tabs.map(([k, h, l]) => `<a class="tab ${k === tab ? 'on' : ''}" href="${h}">${l}</a>`).join('')}</div>`;
}
function bindHead() {
  $('#gsearch').onsubmit = (e) => {
    e.preventDefault();
    const q = e.target.q.value.trim();
    if (q) location.hash = hrefWith('#/busca', { q });
  };
}
const kindSub = (e) => `${e.kind} · ${D.STATUS_PT[e.status] || ''}`.replace(/ · $/, '');

// ---------------------------------------------------------------------------------------
// Internet Archive (cartões com "Ler" e "+ Estante"), usados aqui e em Adicionar
export function iaCards(docs) {
  return docs.map((d) => `<div class="card ia" data-id="${esc(d.id)}">
    <div class="cover"><img src="${esc(d.cover)}" alt="" loading="lazy"></div>
    <div class="ct">${esc(d.title)}</div><div class="cs">${esc([d.year, d.publisher].filter(Boolean).join(' · '))}</div>
    <div class="ia-actions"><button class="btn small" data-act="read">Ler</button><button class="btn ghost small" data-act="add">+ Estante</button></div>
  </div>`).join('');
}
export function bindIaActions(container) {
  container.addEventListener('click', async (e) => {
    const btn = e.target.closest('button[data-act]');
    if (!btn) return;
    const id = btn.closest('[data-id]').dataset.id;
    const label = btn.textContent;
    btn.disabled = true;
    btn.textContent = '…';
    try {
      const existing = store.items().filter((i) => i.source.archiveId === id);
      const items = existing.length ? existing : await addArchiveItem(id);
      if (btn.dataset.act === 'read') location.hash = items.length === 1 ? `#/ler/${enc(items[0].id)}` : `#/item/${enc(items[0].id)}`;
      else { btn.textContent = '✓ Na estante'; toast(`${items.length} item(ns) na estante.`); }
    } catch (err) {
      toast(esc(err.message), { kind: 'err' });
      btn.disabled = false;
      btn.textContent = label;
    }
  });
}

// ---------------------------------------------------------------------------------------
// Destaques
async function followRow(shelf) {
  const follows = Object.values(store.lists().follow);
  if (!follows.length) return '';
  const [wiki, manga] = await Promise.all([
    D.followUpdates(follows).catch(() => []),
    D.mangaByIds(follows.filter((f) => f.src === 'anilist').map((f) => f.id)).catch(() => []),
  ]);
  const entries = [...wiki, ...manga.sort((a, b) => (a.status === 'RELEASING' ? -1 : 1) - (b.status === 'RELEASING' ? -1 : 1))];
  return xrow('Das séries que você acompanha', entries, {
    shelf, href: '#/lista',
    sub: (e) => (e.src === 'anilist' ? kindSub(e) : `saiu ${fmtShort(e.date)}${e.next ? ` · próxima ${fmtShort(e.next.date)}` : ''}`),
  });
}
async function comicsRow(shelf, title = 'HQs recém-lançadas') {
  const r = await D.recentComics();
  if (!r.items.length && r.errors.length) throw new Error(r.errors.join(' · '));
  return xrow(title, r.items.slice(0, 30), { shelf, href: '#/lancamentos/hqs', sub: (e) => `${fmtShort(e.date)} · ${SRC[e.src]}` });
}

export function releasesHub() {
  const follows = Object.values(store.lists().follow);
  const slots = [
    follows.length && ['follow', 'Das séries que você acompanha', (s) => followRow(s)],
    ['hqs', 'HQs recém-lançadas', (s) => comicsRow(s)],
    ['estreias', 'Mangás que estrearam', async (s) => {
      const r = await D.mangaList({ o: 'estreias' });
      return xrow('Mangás, manhwas e manhuas que estrearam', r.items, { shelf: s, href: '#/lancamentos/mangas?o=estreias', sub: (e) => `${e.kind} · ${fmtDay(e.date, e.datePrec)}` });
    }],
    ['alta', 'Em alta agora', async (s) => {
      const r = await D.mangaList({ o: 'alta' });
      return xrow('Em alta agora', r.items, { shelf: s, href: '#/lancamentos/mangas?o=alta', sub: kindSub });
    }],
    ['volumes', 'Volumes recém-publicados', async (s) => {
      const r = await D.olList({ l: 'eng' });
      return xrow('Volumes e encadernados recém-publicados', r.items, { shelf: s, href: '#/lancamentos/livros?l=eng', sub: (e) => [fmtDay(e.date, e.datePrec), e.publisher].filter(Boolean).join(' · ') });
    }],
    store.settings().libraryKey && ['biblio', 'Novidades da sua biblioteca', async (s) => {
      const items = await X.libraryNew(store.settings().libraryKey, 'comics');
      if (!items.length) return '';
      return `<section class="row"><div class="row-h"><h2>Novidades na sua biblioteca pública</h2><a href="#/lancamentos/biblioteca" class="more">Ver tudo</a></div><div class="scroller">${items.slice(0, 20).map((e) => libCard(e, s)).join('')}</div></section>`;
    }],
    ['xkcd', 'xkcd recentes', async (s) => {
      const list = await X.xkcdRecent(20);
      return xrow('xkcd — tirinhas desta semana', list, { shelf: s, href: '#/lancamentos/webcomics', sub: (e) => fmtDay(e.date) });
    }],
    ['kodansha', 'Kodansha USA', async (s) => {
      const list = await X.kodanshaReleases();
      if (!list.length) return '';
      return xrow('Da Kodansha USA', list.filter((p) => p.cover).slice(0, 20), { shelf: s, sub: (e) => fmtShort(e.date) });
    }],
    ['ptbr', 'Publicados em português', async (s) => {
      const r = await D.olList({ l: 'por' });
      if (r.items.length < 3) return '';
      return xrow('Publicados em português', r.items, { shelf: s, href: '#/lancamentos/livros?l=por', sub: (e) => [fmtDay(e.date, e.datePrec), e.publisher].filter(Boolean).join(' · ') });
    }],
  ].filter(Boolean);
  view().innerHTML = `<div class="page disc">${discHead('hub')}<p class="muted small">O que saiu até hoje, ${fmtLongDay(D.todayISO()).toLowerCase()}.</p></div>
    <div id="hub-rows">${slots.map(([k, t]) => `<div class="slot" data-k="${k}">${skelRow(t)}</div>`).join('')}</div>${credits()}`;
  bindHead();
  const shelf = shelfIndex();
  for (const [k, , fn] of slots) fill($(`[data-k="${k}"]`), () => fn(shelf));
}

/** Fileiras de lançamentos para o Início (sem mensagens de erro: se falhar, some). */
export function homeReleaseRows(el) {
  if (!el) return;
  const follows = Object.values(store.lists().follow);
  el.innerHTML = `${follows.length ? `<div data-k="hf">${skelRow('Das séries que você acompanha')}</div>` : ''}<div data-k="hc">${skelRow('HQs recém-lançadas')}</div>`;
  const shelf = shelfIndex();
  if (follows.length) fill($('[data-k="hf"]', el), () => followRow(shelf), { quiet: true });
  fill($('[data-k="hc"]', el), () => comicsRow(shelf, 'HQs recém-lançadas'), { quiet: true });
}

// ---------------------------------------------------------------------------------------
// HQs da semana (Marvel e DC)
export async function comicsWeekPage() {
  const p = qs();
  const now = D.isoWeek();
  let wk = D.parseWeekKey(p.get('s')) || now;
  if (wk.year > now.year || (wk.year === now.year && wk.week > now.week)) wk = now;
  const ed = ['marvel', 'dc'].includes(p.get('ed')) ? p.get('ed') : 'todas';
  const tipo = p.get('tipo') || 'todos';
  const isNow = D.sameWeek(wk, now);
  const state = { s: D.weekKey(wk), ed: ed === 'todas' ? '' : ed, tipo: tipo === 'todos' ? '' : tipo, f: p.get('f') || '' };
  const go = (patch) => { location.hash = hrefWith('#/lancamentos/hqs', { ...state, ...patch }); };

  view().innerHTML = `<div class="page disc">${discHead('hqs')}
    <div class="weeknav">
      <button class="ibtn wbtn" id="wprev" aria-label="Semana anterior" title="Semana anterior">‹</button>
      <div class="wk"><b>${weekLabel(wk)}</b><small>${isNow ? 'Esta semana · só o que já saiu até hoje' : `Semana ${wk.week} de ${wk.year}`}</small></div>
      <button class="ibtn wbtn" id="wnext" aria-label="Próxima semana" title="Próxima semana" ${isNow ? 'disabled' : ''}>›</button>
      ${isNow ? '' : '<button class="btn ghost small" id="wnow">Esta semana</button>'}
      <label class="wdate">Ir para <input type="date" id="wdate" min="1939-01-01" max="${D.todayISO()}" value="${D.isoDate(D.weekStart(wk))}"></label>
    </div>
    <div class="frow wfil">
      <div class="tabs seg">${[['todas', 'Marvel e DC'], ['marvel', 'Marvel'], ['dc', 'DC']].map(([k, l]) => `<a class="tab ${k === ed ? 'on' : ''}" data-ed="${k}">${l}</a>`).join('')}</div>
      <select id="wtipo" aria-label="Formato">${opt('todos', 'Edições e encadernados', tipo)}${opt('edicoes', 'Só edições', tipo)}${opt('encadernados', 'Só encadernados e graphic novels', tipo)}</select>
      <input id="wf" type="search" placeholder="Filtrar por título ou autor" value="${esc(state.f)}" aria-label="Filtrar">
    </div>
    <div id="wk-body"><div class="grid">${skelCards(12)}</div></div>
    <p class="muted small" id="wk-note"></p>
  </div>${credits()}`;
  bindHead();
  $('#wprev').onclick = () => go({ s: D.weekKey(D.shiftWeek(wk, -1)) });
  $('#wnext').onclick = () => { if (!isNow) go({ s: D.weekKey(D.shiftWeek(wk, 1)) }); };
  $('#wnow')?.addEventListener('click', () => go({ s: D.weekKey(now) }));
  $('#wdate').onchange = (e) => { if (e.target.value) go({ s: D.weekKey(D.isoWeek(asDate(e.target.value))) }); };
  view().querySelectorAll('[data-ed]').forEach((t) => { t.onclick = () => go({ ed: t.dataset.ed === 'todas' ? '' : t.dataset.ed }); });
  $('#wtipo').onchange = (e) => go({ tipo: e.target.value === 'todos' ? '' : e.target.value });

  const body = $('#wk-body');
  const res = await D.weekReleases(wk, ed === 'todas' ? ['marvel', 'dc'] : [ed]);
  if (!body.isConnected) return;
  const shelf = shelfIndex();
  const render = () => {
    const nq = norm($('#wf').value);
    const items = res.items.filter((e) => (tipo === 'todos' || (tipo === 'edicoes' ? e.kind === 'Edição' : e.kind !== 'Edição'))
      && (!nq || norm(`${e.title} ${(e.writers || []).join(' ')} ${e.imprint || ''}`).includes(nq)));
    const groups = new Map();
    for (const e of items) { const k = e.date || ''; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(e); }
    const ordered = [...groups.entries()].sort(([a], [b]) => (a || '9').localeCompare(b || '9'));
    body.innerHTML = ordered.map(([date, list]) => `<h3 class="sec">${date ? fmtLongDay(date) : 'Data não informada'} <small>${list.length}</small></h3>
      <div class="grid">${list.map((e) => xcard(e, { shelf, sub: [SRC[e.src] + (e.imprint ? ` · ${e.imprint}` : ''), e.writers?.[0]].filter(Boolean).join(' · ') })).join('')}</div>`).join('')
      || empty('Nenhum lançamento por aqui', isNow
        ? 'As novidades da semana costumam sair na terça (DC) e na quarta (Marvel). Veja a semana anterior.'
        : 'Nada registrado nas wikis para esta semana com esses filtros.', isNow ? '<div class="actions" style="justify-content:center"><button class="btn ghost" id="wprev2">Semana anterior</button></div>' : '');
    $('#wprev2')?.addEventListener('click', () => go({ s: D.weekKey(D.shiftWeek(wk, -1)) }));
  };
  $('#wf').oninput = (e) => { state.f = e.target.value; history.replaceState(null, '', hrefWith('#/lancamentos/hqs', state)); render(); };
  render();
  $('#wk-note').textContent = [
    `${res.items.length} ${res.items.length === 1 ? 'lançamento' : 'lançamentos'} até hoje`,
    res.upcoming ? `${res.upcoming} ${res.upcoming === 1 ? 'previsto' : 'previstos'} para os próximos dias desta semana ${res.upcoming === 1 ? 'aparece' : 'aparecem'} quando sair` : '',
    ...res.errors,
  ].filter(Boolean).join(' · ');
}

// ---------------------------------------------------------------------------------------
// Mangás (AniList)
export function mangaPage() {
  const p = qs();
  const f = { o: p.get('o') || 'estreias', pais: p.get('pais') || '', g: p.get('g') || '', st: p.get('st') || '', de: p.get('de') || '', ate: p.get('ate') || '', q: p.get('q') || '', todos: p.get('todos') === '1' };
  view().innerHTML = `<div class="page disc">${discHead('mangas')}
    <form class="filters" id="mf">
      <div class="frow">
        <select name="o" aria-label="Ordem">${Object.entries(D.MANGA_ORDERS).map(([k, [l]]) => opt(k, l, f.o)).join('')}</select>
        <select name="pais" aria-label="Origem">${opt('', 'Japão, Coreia e China', f.pais)}${opt('JP', 'Mangás (Japão)', f.pais)}${opt('KR', 'Manhwas (Coreia)', f.pais)}${opt('CN', 'Manhuas (China)', f.pais)}</select>
        <select name="g" aria-label="Gênero">${opt('', 'Todos os gêneros', f.g)}${D.AL_GENRES.map((g) => opt(g, GENRE_PT[g] || g, f.g)).join('')}</select>
        <select name="st" aria-label="Status">${opt('', 'Qualquer status', f.st)}${opt('RELEASING', 'Em publicação', f.st)}${opt('FINISHED', 'Concluídos', f.st)}${opt('HIATUS', 'Em hiato', f.st)}</select>
      </div>
      <div class="frow">
        <label>Estreou de <input name="de" type="number" inputmode="numeric" placeholder="ano" value="${esc(f.de)}"></label>
        <label>até <input name="ate" type="number" inputmode="numeric" placeholder="ano" value="${esc(f.ate)}"></label>
        <input name="q" type="search" class="fq" placeholder="Título" value="${esc(f.q)}" aria-label="Título">
        <label class="check"><input type="checkbox" name="todos" ${f.todos ? 'checked' : ''}> Incluir obras pouco conhecidas</label>
      </div>
    </form>
    <p class="muted small">${f.q ? 'Resultados mais relevantes primeiro.' : f.o === 'estreias' ? 'Obras que começaram a sair até hoje, da estreia mais recente para a mais antiga.' : 'Só obras que já estrearam até hoje.'}</p>
    <div id="mgrid" class="grid">${skelCards(12)}</div><div id="mmore" class="more-wrap"></div>
  </div>${credits()}`;
  bindHead();
  const form = $('#mf');
  const go = () => {
    const fd = new FormData(form);
    location.hash = hrefWith('#/lancamentos/mangas', { o: fd.get('o') === 'estreias' ? '' : fd.get('o'), pais: fd.get('pais'), g: fd.get('g'), st: fd.get('st'), de: fd.get('de'), ate: fd.get('ate'), q: fd.get('q').trim(), todos: fd.get('todos') ? '1' : '' });
  };
  form.onchange = go;
  form.onsubmit = (e) => { e.preventDefault(); go(); };
  const sub = (e) => (f.o === 'nota' && !f.q ? `${e.kind} · nota ${e.score ?? '–'}` : f.o === 'estreias' && !f.q ? `${e.kind} · ${fmtDay(e.date, e.datePrec)}` : kindSub(e));
  pagedGrid($('#mgrid'), $('#mmore'), (page) => D.mangaList(f, page), (e, shelf) => xcard(e, { shelf, sub: sub(e) }),
    'Nada encontrado', 'Tente outro gênero, período ou marque “Incluir obras pouco conhecidas”.');
}

/** Grade com "Carregar mais". loader(page) → { items, more }. */
function pagedGrid(grid, moreEl, loader, render, emptyTitle, emptyText) {
  const shelf = shelfIndex();
  let page = 1;
  const load = async () => {
    const btn = moreEl.querySelector('button');
    if (btn) { btn.disabled = true; btn.textContent = 'Carregando…'; }
    try {
      const r = await loader(page);
      if (!grid.isConnected) return;
      if (page === 1) grid.innerHTML = '';
      grid.insertAdjacentHTML('beforeend', r.items.map((e) => render(e, shelf)).join(''));
      if (page === 1 && !r.items.length) grid.innerHTML = empty(emptyTitle, emptyText);
      moreEl.innerHTML = r.more ? '<button class="btn ghost">Carregar mais</button>' : '';
      moreEl.querySelector('button')?.addEventListener('click', () => { page++; load(); });
    } catch (e) {
      if (!grid.isConnected) return;
      if (page === 1) grid.innerHTML = empty('Não deu para carregar', esc(e.message));
      else { toast(esc(e.message), { kind: 'err' }); if (btn) { btn.disabled = false; btn.textContent = 'Carregar mais'; } }
    }
  };
  load();
}

// ---------------------------------------------------------------------------------------
// Livros e volumes (Open Library)
export function booksPage() {
  const p = qs();
  const f = { l: p.get('l') || 'eng', a: p.get('a') || 'todos', de: p.get('de') || '', ate: p.get('ate') || '', q: p.get('q') || '' };
  view().innerHTML = `<div class="page disc">${discHead('livros')}
    <form class="filters" id="bf">
      <div class="frow">
        <select name="l" aria-label="Idioma">${Object.entries(D.OL_LANGS).map(([k, l]) => opt(k, l, f.l)).join('')}</select>
        <select name="a" aria-label="Assunto">${Object.entries(D.OL_SUBJECTS).map(([k, [l]]) => opt(k, l, f.a)).join('')}</select>
        <label>Publicado de <input name="de" type="number" inputmode="numeric" placeholder="ano" value="${esc(f.de)}"></label>
        <label>até <input name="ate" type="number" inputmode="numeric" placeholder="ano" value="${esc(f.ate)}"></label>
        <input name="q" type="search" class="fq" placeholder="Título, autor ou editora" value="${esc(f.q)}" aria-label="Título, autor ou editora">
      </div>
    </form>
    <p class="muted small">Volumes de mangá, encadernados e graphic novels publicados${f.de || f.q ? '' : ' no último ano'}, dos mais recentes para os mais antigos. O Open Library é feito por bibliotecas e voluntários: a cobertura de editoras brasileiras ainda é pequena.</p>
    <div id="bgrid" class="grid">${skelCards(12)}</div><div id="bmore" class="more-wrap"></div>
  </div>${credits()}`;
  bindHead();
  const form = $('#bf');
  const go = () => {
    const fd = new FormData(form);
    location.hash = hrefWith('#/lancamentos/livros', { l: fd.get('l') === 'eng' ? '' : fd.get('l'), a: fd.get('a') === 'todos' ? '' : fd.get('a'), de: fd.get('de'), ate: fd.get('ate'), q: fd.get('q').trim() });
  };
  form.onchange = go;
  form.onsubmit = (e) => { e.preventDefault(); go(); };
  pagedGrid($('#bgrid'), $('#bmore'), (page) => D.olList(f, page),
    (e, shelf) => xcard(e, { shelf, sub: [fmtDay(e.date, e.datePrec), e.publisher].filter(Boolean).join(' · ') }),
    'Nada encontrado', 'Tente outro idioma, assunto ou período.');
}

// ---------------------------------------------------------------------------------------
// Busca em tudo
export function searchPage() {
  const q = (qs().get('q') || '').trim();
  view().innerHTML = `<div class="page disc">${discHead('', q)}${q ? `<p class="muted">Resultados para <b>${esc(q)}</b></p>` : ''}<div id="sres"></div></div>${credits()}`;
  bindHead();
  if (!q) {
    $('#sres').innerHTML = empty('O que você quer encontrar?', 'Busque por título, série, personagem ou autor. A busca olha a sua estante, as wikis da Marvel e da DC, o AniList, o Open Library e o Internet Archive.');
    $('#gsearch input').focus();
    return;
  }
  const shelf = shelfIndex();
  const nq = norm(q);
  const grid = (entries, sub) => `<div class="grid">${entries.map((e) => xcard(e, { shelf, sub: sub?.(e) })).join('')}</div>`;
  const wiki = (src) => async () => {
    const r = await D.wikiSearch(src, q);
    const n = r.series.length + r.issues.length;
    return {
      n,
      html: `${r.series.length ? `<p class="muted small">Séries</p>${grid(r.series, () => 'Série')}` : ''}${r.issues.length ? `${r.series.length ? '<p class="muted small">Edições</p>' : ''}${grid(r.issues, (e) => e.kind)}` : ''}`,
    };
  };
  const sections = [
    ['estante', 'Na sua estante', async () => {
      const its = store.items().filter((i) => norm(`${i.title} ${i.series} ${(i.characters || []).join(' ')} ${(i.writers || []).join(' ')} ${i.publisher}`).includes(nq)).slice(0, 18);
      return { n: its.length, html: `<div class="grid">${its.map((i) => card(i)).join('')}</div>` };
    }],
    ['mangas', 'Mangás, manhwas e manhuas · AniList', async () => {
      const r = await D.mangaList({ q });
      return { n: r.items.length, html: grid(r.items.slice(0, 12), kindSub), more: r.items.length > 12 ? hrefWith('#/lancamentos/mangas', { q }) : null };
    }],
    ['marvel', 'Marvel · Marvel Database', wiki('marvel')],
    ['dc', 'DC · DC Database', wiki('dc')],
    ['livros', 'Livros e volumes · Open Library', async () => {
      const r = await D.olList({ q, l: 'todas' });
      return { n: r.items.length, html: grid(r.items.slice(0, 12), (e) => [e.year, e.publisher].filter(Boolean).join(' · ')), more: r.total > 12 ? hrefWith('#/lancamentos/livros', { q, l: 'todas' }) : null };
    }],
    ['ia', 'Para ler grátis · Internet Archive', async () => {
      const r = await searchArchive(q, 1);
      return { n: r.docs.length, html: `<div class="grid ia-grid">${iaCards(r.docs.slice(0, 12))}</div>`, more: r.total > 12 ? '#/adicionar?ia' : null, ia: true };
    }],
  ];
  $('#sres').innerHTML = `${sections.map(([k, t]) => `<section class="sres" id="s-${k}"><h3 class="sec">${esc(t)}</h3><div class="grid">${skelCards(6)}</div></section>`).join('')}
    <p class="muted small hidden" id="s-none"></p>`;
  const none = [];
  const done = () => {
    const el = $('#s-none');
    if (!el) return;
    el.textContent = none.length ? `Sem resultados em: ${none.join(', ')}.` : '';
    el.classList.toggle('hidden', !none.length);
    if (none.length === sections.length) el.textContent = 'Nada encontrado em nenhuma fonte. Tente outra grafia, o título original ou o nome em inglês.';
  };
  for (const [k, t, fn] of sections) {
    const sec = $(`#s-${k}`);
    fn().then((r) => {
      if (!sec.isConnected) return;
      if (!r.n) { sec.remove(); none.push(t.replace(/ · .*/, '')); done(); return; }
      sec.querySelector('.grid').outerHTML = `${r.html}${r.more ? `<a class="more-link" href="${r.more}">Ver mais resultados</a>` : ''}`;
      sec.querySelector('.sec').insertAdjacentHTML('beforeend', ` <small>${r.n}</small>`);
      if (r.ia) bindIaActions(sec);
    }).catch((e) => {
      if (sec.isConnected) sec.querySelector('.grid').outerHTML = `<p class="rowerr muted small">${esc(e.message)}</p>`;
    });
  }
}

// ---------------------------------------------------------------------------------------
// Minha lista: "Quero ler" (catálogo e estante) e "Acompanhando"

/** Entradas da lista "Quero ler", já resolvidas: itens da estante pegam título e capa atuais;
 *  itens removidos da estante somem. Não lidos primeiro, depois os mais recentes. */
export function wantEntries() {
  const P = store.progressMap();
  const shelf = shelfIndex();
  const out = [];
  for (const e of Object.values(store.lists().want)) {
    if (e.src === 'item') {
      const it = store.item(e.id);
      if (!it) continue;
      out.push({ ...e, title: it.title, cover: it.cover, seriesName: it.series, number: it.number, year: it.year, _done: !!P.get(it.id)?.finished });
    } else {
      const it = shelf.find(e);
      out.push({ ...e, _done: !!(it && P.get(it.id)?.finished) });
    }
  }
  return out.sort((a, b) => (a._done - b._done) || (b.addedAt || 0) - (a.addedAt || 0));
}
export const wantPendingCount = () => wantEntries().filter((e) => !e._done).length;

const wantSub = (e) => (e.src === 'item' ? ['Na estante', e.year].filter(Boolean).join(' · ') : [SRC[e.src], e.date ? fmtDay(e.date) : e.year].filter(Boolean).join(' · '));

/** Fileira "Quero ler" para o Início. */
export function wantRow() {
  const pending = wantEntries().filter((e) => !e._done);
  if (!pending.length) return '';
  return xrow(`Quero ler (${pending.length})`, pending.slice(0, 20), { href: '#/lista', sub: wantSub, shelf: shelfIndex() });
}

export function listPage() {
  const want = wantEntries();
  const pending = want.filter((e) => !e._done);
  const done = want.filter((e) => e._done);
  const follow = Object.values(store.lists().follow).sort((a, b) => b.addedAt - a.addedAt);
  const shelf = shelfIndex();
  // Cartão com botão de remover da lista (o botão fica fora do <a> para não navegar).
  const wcard = (e) => `<div class="wcard">${xcard(e, { shelf, sub: wantSub(e) })}<button class="wrm" data-key="${esc(e.key)}" title="Tirar da lista" aria-label="Tirar ${esc(e.title)} da lista">×</button></div>`;
  const grid = (list, sub) => `<div class="grid">${list.map((e) => xcard(e, { shelf, sub: sub(e) })).join('')}</div>`;
  view().innerHTML = `<div class="page disc">${discHead('lista', '', 'Minha lista')}
    <h3 class="sec">Quero ler <small>${pending.length}</small></h3>
    ${pending.length ? `<div class="grid">${pending.map(wcard).join('')}</div>`
      : '<p class="muted">Nada na lista ainda. Toque em <b>☆ Quero ler</b> na página de uma HQ — da sua estante ou de Lançamentos — para guardar aqui.</p>'}
    ${done.length ? `<h3 class="sec">Já lidos da lista <small>${done.length}</small></h3><div class="grid">${done.map(wcard).join('')}</div>` : ''}
    <h3 class="sec">Acompanhando <small>${follow.length}</small></h3>
    ${follow.length ? grid(follow, (e) => (e.type === 'serie' ? `Série · ${SRC[e.src]}` : kindSub(e))) : '<p class="muted">Acompanhe uma série da Marvel ou da DC, ou um mangá, para ver aqui e no Início o que saiu de novo.</p>'}
    <div id="fupd"></div>
  </div>${credits()}`;
  bindHead();
  view().querySelectorAll('.wrm').forEach((b) => {
    b.onclick = async () => {
      const e = store.lists().want[b.dataset.key];
      if (!e) return;
      const title = b.closest('.wcard').querySelector('.ct')?.textContent || '';
      await store.toggleList('want', e, false);
      if (e.src === 'item') { const it = store.item(e.id); if (it) { it.wanted = false; await store.saveItem(it); } }
      toast(`“${esc(title)}” saiu da lista.`);
      listPage();
    };
  });
  if (follow.some((f) => f.type === 'serie')) {
    const el = $('#fupd');
    el.innerHTML = '<div class="slot"></div>';
    fill(el.firstChild, async () => {
      const ups = await D.followUpdates(follow);
      if (!ups.length) return '';
      return `<h3 class="sec">Últimas edições dessas séries</h3>${grid(ups, (e) => `saiu ${fmtShort(e.date)}${e.next ? ` · próxima ${fmtShort(e.next.date)}` : ''}`)}`;
    });
  }
}

// ---------------------------------------------------------------------------------------
// Página de uma obra (edição da Marvel/DC, mangá do AniList ou livro do Open Library)
const chipLinks = (list, href, label = (v) => v) => (list || []).filter(Boolean).map((v) => `<a class="chip" href="${href(v)}">${esc(label(v))}</a>`).join('');
const chipPlain = (list) => (list || []).filter(Boolean).map((v) => `<span class="chip plain">${esc(v)}</span>`).join('');
const wcatHref = (src, cat, label, role) => hrefWith(`#/wcat/${src}/${enc(cat)}`, { t: label, r: role });

export async function workPage(src, id) {
  view().innerHTML = `<div class="page item"><a class="crumb" href="#/lancamentos" id="back">← Voltar</a><div id="work"><div class="item-top"><div class="cover big skel-box"></div><div class="item-info"><div class="spinner"></div></div></div></div></div>`;
  $('#back').onclick = (e) => { if (history.length > 1) { e.preventDefault(); history.back(); } };
  const box = $('#work');
  let w;
  try {
    if (src === 'anilist') w = await D.mangaDetail(id);
    else if (src === 'ol') w = await D.olWork(id, qs().get('ed'));
    else if (src === 'commons') w = await D.commonsFile(id);
    else if (D.WIKIS[src]) w = await D.wikiIssue(src, id);
    else throw new Error('Fonte desconhecida.');
  } catch (e) {
    if (box.isConnected) box.innerHTML = empty('Não deu para abrir esta obra', esc(e.message));
    return;
  }
  if (!box.isConnected) return;
  renderWork(box, w);
}

// Lojas e serviços oficiais: abrem a busca do site em outra aba.
const STORES = {
  marvel: ['Marvel Unlimited', (q) => `https://www.marvel.com/search?query=${enc(q)}`],
  dcui: ['DC Universe Infinite', (q) => `https://www.dcuniverseinfinite.com/search?query=${enc(q)}`],
  kindle: ['Kindle / comiXology', (q) => `https://www.amazon.com/s?k=${enc(q)}&i=comics-manga`],
  play: ['Google Play Livros', (q) => `https://play.google.com/store/search?q=${enc(q)}&c=books`],
  amazonbr: ['Amazon Brasil', (q) => `https://www.amazon.com.br/s?k=${enc(q)}`],
  panini: ['Panini', (q) => `https://panini.com.br/catalogsearch/result/?q=${enc(q)}`],
  jbc: ['JBC', (q) => `https://editorajbc.com.br/?s=${enc(q)}`],
  newpop: ['NewPOP', (q) => `https://www.newpop.com.br/?s=${enc(q)}`],
};
const storeBtn = (k, q) => `<a class="btn ghost small" href="${esc(STORES[k][1](q))}" target="_blank" rel="noopener">${esc(STORES[k][0])} ↗</a>`;
const extBlock = (label, html, note = '') => (html ? `<div class="ext"><span class="muted small">${label}</span><div class="ext-btns">${html}</div>${note ? `<p class="muted small ext-note">${note}</p>` : ''}</div>` : '');
const linkBtns = (list) => (list || []).map((l) => `<a class="btn ghost small" href="${esc(l.url)}" target="_blank" rel="noopener">${esc(l.site)}${l.language ? ` · ${esc(l.language)}` : ''} ↗</a>`).join('');

function officialLinks(w) {
  if (D.WIKIS[w.src]) {
    const series = w.seriesName || w.title;
    const issue = w.number ? `${series} ${w.number}` : series;
    const sub = w.src === 'marvel' ? storeBtn('marvel', issue) : storeBtn('dcui', series);
    return extBlock('Ler ou comprar oficialmente', sub + storeBtn('kindle', issue) + storeBtn('play', issue),
      `${w.src === 'marvel' ? 'Marvel Unlimited' : 'DC Universe Infinite'} é por assinatura; as edições novas entram alguns meses depois do lançamento.`)
      + extBlock('Edição brasileira', storeBtn('panini', series) + storeBtn('amazonbr', `${series} Panini`),
        'No Brasil, Marvel e DC saem pela Panini, quase sempre em encadernados que juntam várias edições.');
  }
  if (w.src === 'anilist') {
    const read = (w.links || []).filter((l) => l.type === 'STREAMING');
    const info = (w.links || []).filter((l) => l.type !== 'STREAMING');
    return extBlock('Ler oficialmente', linkBtns(read), read.length ? 'Muitos desses serviços liberam capítulos novos de graça.' : '')
      + extBlock('Edição brasileira', storeBtn('panini', w.title) + storeBtn('jbc', w.title) + storeBtn('newpop', w.title) + storeBtn('amazonbr', `${w.title} mangá`),
        'Busca nas editoras que publicam mangá no Brasil.')
      + extBlock('Comprar no digital', storeBtn('kindle', w.title) + storeBtn('play', w.title))
      + extBlock('Links oficiais', linkBtns(info));
  }
  if (w.src === 'ol') {
    return extBlock('Onde encontrar', storeBtn('amazonbr', w.isbn || w.title) + storeBtn('play', w.title)
      + `<a class="btn ghost small" href="${esc(w.url)}" target="_blank" rel="noopener">Open Library ↗</a>`);
  }
  if (w.src === 'commons') {
    return extBlock('Licença', `<a class="btn ghost small" href="${esc(w.licenseUrl || w.url)}" target="_blank" rel="noopener">${esc(w.license)} ↗</a>`,
      'Pode ler, baixar e guardar: o Wikimedia Commons só aceita obras em domínio público ou com licença livre.');
  }
  return '';
}

function renderWork(box, w) {
  const src = w.src;
  const shelf = shelfIndex();
  const mine = shelf.find(w);
  const isWiki = !!D.WIKIS[src];
  const isFree = src === 'commons';
  let kicker;
  let subTitle = '';
  let facts = [];
  let rows = [];
  if (isWiki) {
    kicker = `${SRC[src]}${w.imprint ? ` · ${w.imprint}` : ''} · ${w.kind}`;
    subTitle = (w.stories || []).slice(0, 3).join(' / ');
    facts = [w.date ? `Lançada em ${fmtDay(w.date)}` : null, w.coverDate ? `data de capa ${fmtDay(w.coverDate, 'month')}` : null, w.pages ? `${w.pages} páginas` : null,
      w.price ? w.price.replace(/^\$\s*([\d.]+)$/, (m, v) => `US$ ${v.replace('.', ',')}`) : null, w.rating ? `classificação ${w.rating}` : null, w.variants ? `${w.variants} ${w.variants === 1 ? 'capa variante' : 'capas variantes'}` : null];
    const ap = w.appearing || {};
    const charChips = (list) => chipLinks(list.slice(0, 10), (c) => wcatHref(src, `${c.page}/Appearances`, c.name, 'Aparições'), (c) => c.name);
    const credit = (list, role, label) => chipLinks(list, (n) => wcatHref(src, `${n}/${role}`, n, label));
    rows = [
      ['Série', w.series ? `<a class="chip" href="#/serie/${src}/${enc(w.series)}">${esc(w.seriesName)} (vol. ${esc(w.vol)})</a>` : ''],
      ['Roteiro', credit(w.writers, 'Writer', 'Roteiro')],
      ['Desenho', credit(w.pencilers, 'Penciler', 'Desenho')],
      ['Arte-final', credit(w.inkers, 'Inker', 'Arte-final')],
      ['Cores', credit(w.colorists, 'Colorist', 'Cores')],
      ['Capa', credit(w.coverArtists, 'Cover Artist', 'Capas')],
      ['Protagonistas', charChips(ap.featured || [])],
      ['Coadjuvantes', charChips(ap.supporting || [])],
      ['Antagonistas', charChips(ap.villains || [])],
    ];
  } else if (src === 'anilist') {
    kicker = `${w.kind} · ${D.STATUS_PT[w.status] || ''}`;
    const seen = new Set([norm(w.title)]);
    subTitle = [w.romaji, w.native].filter((x) => x && !seen.has(norm(x)) && seen.add(norm(x))).join(' · ');
    facts = [w.date ? `Estreou em ${fmtDay(w.date, w.datePrec)}` : null, w.endDate && w.status === 'FINISHED' ? `terminou em ${fmtDay(w.endDate)}` : null,
      w.chapters ? `${w.chapters} capítulos` : null, w.volumes ? `${w.volumes} volumes` : null, w.score ? `nota ${w.score}/100` : null];
    const qlink = (n) => hrefWith('#/busca', { q: n });
    rows = [
      ['Gêneros', chipLinks(w.genres, (g) => hrefWith('#/lancamentos/mangas', { g, o: 'populares' }), (g) => GENRE_PT[g] || g)],
      ['Demografia', w.demographic ? chipPlain([DEMOGRAPHIC_PT[w.demographic] || w.demographic]) : ''],
      ['Temas', chipPlain(w.tags)],
      ['História', chipLinks(w.writers, qlink)],
      ['Arte', chipLinks(w.artists, qlink)],
      ['Personagens', chipPlain(w.characters)],
    ];
  } else if (isFree) {
    kicker = `Grátis · ${w.license}`;
    facts = [w.date ? `Publicado em ${fmtDay(w.date)}` : w.year ? `Publicado em ${w.year}` : null, w.size ? `PDF de ${fmtBytes(w.size)}` : 'PDF'];
    rows = [['Autoria', chipPlain(w.authors)], ['Temas', chipPlain(w.cats)], ['Crédito', w.credit ? esc(w.credit) : '']];
  } else {
    kicker = `Livro${w.lang ? ` · ${LANG_PT[w.lang] || w.lang}` : ''}`;
    subTitle = w.origTitle && norm(w.origTitle) !== norm(w.title) ? w.origTitle : '';
    facts = [w.date ? `Publicado em ${fmtDay(w.date, D.parseLooseDate(w.date)?.prec)}` : w.year ? `Publicado em ${w.year}` : null, w.publisher, w.pages ? `${w.pages} páginas` : null, w.isbn ? `ISBN ${w.isbn}` : null];
    rows = [
      ['Autoria', chipLinks(w.authors, (n) => hrefWith('#/busca', { q: n }))],
      ['Assuntos', chipPlain(w.subjects)],
    ];
  }
  const followEntry = isWiki
    ? (w.series ? { key: `${src}-serie:${w.series}`, src, id: w.series, type: 'serie', title: `${w.seriesName} (vol. ${w.vol})`, cover: w.cover, publisher: w.publisher } : null)
    : src === 'anilist' ? { ...w, type: 'manga' } : null;
  const want = store.inList('want', w.key);
  const following = followEntry && store.inList('follow', followEntry.key);
  const sourceName = isWiki ? D.WIKIS[src].label : { anilist: 'AniList', ol: 'Open Library', commons: 'Wikimedia Commons' }[src];
  const readBtn = mine ? `<a class="btn" href="#/ler/${enc(mine.id)}">▶ Ler</a>` : isFree ? '<button class="btn" id="b-read">▶ Ler agora</button>' : '';
  const dlBtn = !isFree ? '' : mine?.offline ? '<span class="btn ghost static">✓ Guardado no aparelho</span>' : '<button class="btn ghost" id="b-dl">⬇ Baixar para a estante</button>';

  box.innerHTML = `<div class="item-top" style="--h:${hue(w.title)}">
      ${coverHtml({ cover: w.cover, title: w.title, series: w.seriesName || w.title, number: w.number }, 'big')}
      <div class="item-info">
        <small class="kicker">${esc(kicker)}</small>
        <h1>${esc(w.title)}</h1>
        ${subTitle ? `<p class="sub">${esc(subTitle)}</p>` : ''}
        <p class="muted">${facts.filter(Boolean).map(esc).join(' · ')}</p>
        ${mine ? `<p class="onshelf">✓ Na sua estante: <a href="#/item/${enc(mine.id)}">${esc(mine.title)}</a>${shelf.finished(mine) ? ' · lido' : ''}</p>` : ''}
        <div class="actions">
          ${readBtn}${dlBtn}
          <button class="btn ${readBtn ? 'ghost' : ''}" id="b-want" aria-pressed="${want}">${want ? '★ Na lista Quero ler' : '☆ Quero ler'}</button>
          ${followEntry ? `<button class="btn ghost" id="b-follow" aria-pressed="${!!following}">${following ? '✓ Acompanhando' : `+ Acompanhar ${src === 'anilist' ? '' : 'série'}`.trim()}</button>` : ''}
          ${isFree ? '' : `<label class="btn ghost"><span>Tenho o arquivo</span><input type="file" id="b-file" hidden multiple accept=".cbz,.cbr,.cb7,.zip,.rar,.7z,.pdf,.jpg,.jpeg,.png,.webp,application/pdf,application/zip"></label>
          <button class="btn ghost" id="b-ia">Procurar grátis no Internet Archive</button>`}
        </div>
        ${officialLinks(w)}
        <dl class="meta">${rows.filter(([, h]) => h).map(([l, h]) => `<dt>${l}</dt><dd>${h}</dd>`).join('')}</dl>
        ${w.synopsis ? `<p class="summary">${esc(w.synopsis)}</p>` : ''}
        <p class="muted small">Fonte: <a href="${esc(w.url)}" target="_blank" rel="noopener">${esc(sourceName)} ↗</a>${isWiki ? ' · texto e dados sob CC BY-SA' : ''}</p>
      </div>
    </div>
    <div id="w-extra"></div>
    <section id="w-ia" class="hidden"><h3 class="sec">No Internet Archive</h3><div id="w-ia-body"></div></section>`;

  $('#b-want').onclick = async (e) => {
    const on = await store.toggleList('want', w);
    e.target.textContent = on ? '★ Na lista Quero ler' : '☆ Quero ler';
    e.target.setAttribute('aria-pressed', on);
    toast(on ? 'Guardado em Minha lista.' : 'Removido de Minha lista.');
  };
  $('#b-follow')?.addEventListener('click', async (e) => {
    const on = await store.toggleList('follow', followEntry);
    e.target.textContent = on ? '✓ Acompanhando' : `+ Acompanhar ${src === 'anilist' ? '' : 'série'}`.trim();
    e.target.setAttribute('aria-pressed', on);
    toast(on ? 'Novas edições vão aparecer no Início e em Lançamentos.' : 'Você deixou de acompanhar.');
  });
  // Acervo livre: ler na hora ou baixar e guardar na estante.
  $('#b-read')?.addEventListener('click', async (e) => {
    const b = e.target;
    b.disabled = true;
    b.textContent = 'Abrindo…';
    try {
      const [it] = await addCommonsItem(w);
      location.hash = `#/ler/${enc(it.id)}`;
    } catch (err) { toast(esc(err.message), { kind: 'err' }); b.disabled = false; b.textContent = '▶ Ler agora'; }
  });
  $('#b-dl')?.addEventListener('click', async (e) => {
    const b = e.target;
    b.disabled = true;
    b.textContent = 'Baixando…';
    try {
      const [it] = await addCommonsItem(w);
      await saveOffline(it, (got, total) => { b.textContent = `Baixando ${total ? `${Math.round((got / total) * 100)}%` : fmtBytes(got)}`; });
      toast(`“${esc(it.title)}” baixado e guardado na estante.`);
      if (box.isConnected) renderWork(box, w);
    } catch (err) { toast(esc(err.message), { kind: 'err' }); b.disabled = false; b.textContent = '⬇ Baixar para a estante'; }
  });
  $('#b-file')?.addEventListener('change', (e) => importForWork(w, [...e.target.files], e.target.closest('label')));
  if ($('#b-ia')) {
    bindIaActions($('#w-ia-body'));
    $('#b-ia').onclick = async (e) => {
      e.target.disabled = true;
      const sec = $('#w-ia');
      const body = $('#w-ia-body');
      sec.classList.remove('hidden');
      body.innerHTML = '<div class="spinner"></div>';
      const term = src === 'anilist' ? (w.romaji || w.title) : (w.seriesName || w.title);
      try {
        const r = await searchArchive(term, 1);
        if (!body.isConnected) return;
        body.innerHTML = r.docs.length
          ? `<p class="muted small">Busca por “${esc(term)}”. São envios do acervo: confira se é a edição que você quer.</p><div class="grid">${iaCards(r.docs.slice(0, 18))}</div>`
          : `<p class="muted">Nada no Internet Archive para “${esc(term)}”.</p>`;
        sec.scrollIntoView({ behavior: 'smooth', block: 'start' });
      } catch (err) { body.innerHTML = `<p class="bad">${esc(err.message)}</p>`; }
      e.target.disabled = false;
    };
  }

  const extra = $('#w-extra');
  if (isWiki && w.series) {
    D.wikiSeries(src, w.series).then((list) => {
      const i = list.findIndex((x) => x.id === w.id);
      if (i < 0 || !extra.isConnected) return;
      const today = D.todayISO();
      const lbl = (x, dir) => `${dir === 'prev' ? '‹ ' : ''}${x.title}${x.date && x.date > today ? ` (sai ${fmtShort(x.date)})` : ''}${dir === 'next' ? ' ›' : ''}`;
      extra.innerHTML = `<div class="nb">
        ${list[i - 1] ? `<a class="btn ghost small" href="${workHref(list[i - 1])}">${esc(lbl(list[i - 1], 'prev'))}</a>` : '<span></span>'}
        <a class="btn ghost small" href="#/serie/${src}/${enc(w.series)}">Todas as ${list.length} edições</a>
        ${list[i + 1] ? `<a class="btn ghost small" href="${workHref(list[i + 1])}">${esc(lbl(list[i + 1], 'next'))}</a>` : '<span></span>'}
      </div>`;
    }).catch(() => {});
  } else if (src === 'anilist') {
    const rel = (w.relations || []).filter((r) => !r.date || r.date <= D.todayISO());
    extra.innerHTML = xrow('Relacionados', rel, { shelf, sub: (e) => RELATION_PT[e.relation] || e.kind })
      + xrow('Quem lê isso também lê', w.recommendations || [], { shelf, sub: kindSub });
  } else if (src === 'ol' && w.editions?.length > 1) {
    extra.innerHTML = `<h3 class="sec">Edições <small>${w.editions.length}</small></h3>
      <div class="tbl-wrap"><table class="tbl"><thead><tr><th>Título</th><th>Editora</th><th>Data</th><th>Idioma</th><th>ISBN</th></tr></thead><tbody>
      ${w.editions.map((x) => `<tr><td><a href="#/obra/ol/${enc(w.id)}?ed=${enc(x.id)}">${esc(x.title || '')}</a></td><td>${esc(x.publisher || '')}</td><td>${esc(x.dateLabel)}</td><td>${esc(LANG_PT[x.lang] || x.lang || '')}</td><td>${esc(x.isbn || '')}</td></tr>`).join('')}
      </tbody></table></div>`;
  }
}

/** "Tenho o arquivo": importa e já preenche os metadados com os dados do catálogo. */
async function importForWork(w, files, label) {
  if (!files.length) return;
  const span = label.querySelector('span');
  span.textContent = 'Importando…';
  label.classList.add('busy');
  try {
    const items = await importFiles(files, () => {});
    if (!items.length) throw new Error('Nenhum arquivo de quadrinho reconhecido (CBZ, CBR, CB7, PDF ou imagens).');
    for (const it of items) await M.applyCatalog(it, w, { single: items.length === 1 });
    toast(`${items.length === 1 ? `“${esc(items[0].title)}” está` : `${items.length} itens estão`} na estante com os dados do catálogo.`);
    if (label.isConnected) renderWork($('#work'), w);
  } catch (e) {
    toast(esc(e.message), { kind: 'err', timeout: 7000 });
    if (label.isConnected) { span.textContent = 'Tenho o arquivo'; label.classList.remove('busy'); }
  }
}

// ---------------------------------------------------------------------------------------
// Grátis e livres (Wikimedia Commons)
export function freePage() {
  const p = qs();
  const f = { q: p.get('q') || '', dec: p.get('dec') || '', ord: p.get('ord') || '' };
  view().innerHTML = `<div class="page disc">${discHead('gratis')}
    <p class="free-note">Quadrinhos em <b>domínio público</b> ou com <b>licença livre</b>, do Wikimedia Commons, que confere os direitos de cada arquivo. Pode ler, baixar e guardar na estante à vontade.</p>
    <form class="filters" id="ff">
      <div class="frow">
        <input name="q" type="search" class="fq" placeholder="Título, herói, editora…" value="${esc(f.q)}" aria-label="Buscar no acervo livre">
        <select name="ord" aria-label="Ordem">${Object.entries(D.FREE_ORDERS).map(([k, [l]]) => opt(k, l, f.ord || 'rel')).join('')}</select>
      </div>
      <div class="tabs decades">${[['', 'Todas as épocas'], ...D.FREE_DECADES.map((d) => [String(d), `Anos ${d}`])].map(([v, l]) => `<a class="tab ${v === f.dec ? 'on' : ''}" data-dec="${v}">${l}</a>`).join('')}</div>
    </form>
    <p class="muted small">${f.q || f.dec ? '' : 'Acervo curado: gibis catalogados por ano, tiras de jornal e O Tico-Tico (1905). Use a busca ou as décadas para ver mais.'}</p>
    <div id="fgrid" class="grid">${skelCards(12)}</div><div id="fmore" class="more-wrap"></div>
  </div>${credits()}`;
  bindHead();
  const form = $('#ff');
  const go = (patch = {}) => {
    const fd = new FormData(form);
    location.hash = hrefWith('#/lancamentos/gratis', { q: fd.get('q').trim(), ord: fd.get('ord') === 'rel' ? '' : fd.get('ord'), dec: f.dec, ...patch });
  };
  form.onchange = () => go();
  form.onsubmit = (e) => { e.preventDefault(); go(); };
  view().querySelectorAll('[data-dec]').forEach((t) => { t.onclick = () => go({ dec: t.dataset.dec }); });
  pagedGrid($('#fgrid'), $('#fmore'), (page) => D.freeComics(f, page),
    (e, shelf) => xcard(e, { shelf, sub: [e.year, e.license].filter(Boolean).join(' · ') }),
    'Nada encontrado', 'Tente outra palavra ou outra época. O acervo livre é bem menor que o comercial.');
}

// ---------------------------------------------------------------------------------------
// Página de uma tirinha xkcd (abre a imagem direto, sem reader completo — é 1 painel só).
export async function xkcdPage(num) {
  view().innerHTML = `<div class="page item"><a class="crumb" href="#/lancamentos/webcomics">← xkcd</a><div id="xw"><div class="spinner"></div></div></div>`;
  try {
    const w = await X.xkcdByNum(num);
    const next = w.number < (await X.xkcdLatest()).number ? w.number + 1 : null;
    const prev = w.number > 1 ? w.number - 1 : null;
    $('#xw').innerHTML = `<div class="xkcd-page">
      <h1>${esc(w.title)}</h1>
      <p class="muted">${fmtDay(w.date)} · <a href="${esc(w.url)}" target="_blank" rel="noopener">xkcd.com ↗</a> · ${esc(w.license)}</p>
      <div class="xkcd-img"><img src="${esc(w.cover)}" alt="${esc(w.alt)}" title="${esc(w.alt)}"></div>
      <p class="xkcd-alt"><b>Alt:</b> ${esc(w.alt)}</p>
      ${w.transcript ? `<details><summary>Transcrição</summary><pre class="xkcd-trans">${esc(w.transcript)}</pre></details>` : ''}
      <div class="nb">
        ${prev ? `<a class="btn ghost small" href="#/webcomic/xkcd/${prev}">‹ Anterior</a>` : '<span></span>'}
        <a class="btn ghost small" href="#/webcomic/xkcd/${Math.floor(Math.random() * (w.number - 1)) + 1}">Aleatória</a>
        ${next ? `<a class="btn ghost small" href="#/webcomic/xkcd/${next}">Próxima ›</a>` : '<span></span>'}
      </div>
    </div>`;
  } catch (e) { $('#xw').innerHTML = empty('Não deu para abrir', esc(e.message)); }
}

// ---------------------------------------------------------------------------------------
// Biblioteca pública (Libby/OverDrive): empréstimo digital via cartão de biblioteca.
export function libraryPage() {
  const p = qs();
  const libKey = p.get('lib') || store.settings().libraryKey || '';
  const libName = p.get('libname') || store.settings().libraryName || '';
  const q = p.get('q') || '';
  const qk = p.get('kind') || 'comics';
  view().innerHTML = `<div class="page disc">${discHead('biblioteca')}
    <div class="lib-note">
      <p><b>Cartão de biblioteca pública.</b> O Libby (OverDrive) é um serviço gratuito usado por milhares de bibliotecas para empréstimo digital de HQs, mangás e livros, 100% legal. Primeiro escolha sua biblioteca. Depois pegue emprestado no app oficial deles; a leitura acontece lá.</p>
      ${libKey ? `<p class="onshelf">Biblioteca atual: <b>${esc(libName || libKey)}</b> · <a href="#" id="l-unset">Trocar</a></p>` : ''}
    </div>
    ${!libKey ? `<form class="filters" id="lf">
      <input name="city" type="search" class="fq" placeholder="Nome da cidade, estado ou país (em inglês)" autofocus>
      <button class="btn">Procurar biblioteca</button>
    </form><div id="lsres"></div>` : `
    <form class="filters" id="lf2">
      <div class="frow">
        <div class="tabs seg">${[['comics', 'HQs e graphic novels'], ['manga', 'Mangás']].map(([k, l]) => `<a class="tab ${k === qk ? 'on' : ''}" data-kind="${k}">${l}</a>`).join('')}</div>
        <input name="q" type="search" class="fq" placeholder="Buscar título, autor" value="${esc(q)}">
      </div>
    </form>
    <div id="lgrid" class="grid">${skelCards(12)}</div>
    <div id="lmore" class="more-wrap"></div>
    `}
  </div>${credits()}`;
  bindHead();

  if (!libKey) {
    $('#lf').onsubmit = async (e) => {
      e.preventDefault();
      const city = e.target.city.value.trim();
      if (!city) return;
      const sres = $('#lsres');
      sres.innerHTML = '<div class="spinner"></div>';
      try {
        const libs = await X.librarySearch(city);
        sres.innerHTML = libs.length
          ? `<p class="muted small">Escolha a sua biblioteca. O cartão é dela, pedido na própria biblioteca.</p>
            <div class="lib-list">${libs.slice(0, 20).map((l) => `<button class="lib-item" data-key="${esc(l.key)}" data-name="${esc(l.name)}"><b>${esc(l.name)}</b><small>${esc(l.country)} · ${esc(l.kind)}</small></button>`).join('')}</div>`
          : `<p class="muted">Nada encontrado para “${esc(city)}”. Tente o nome em inglês.</p>`;
        sres.querySelectorAll('[data-key]').forEach((b) => b.onclick = async () => {
          await store.saveSettings({ libraryKey: b.dataset.key, libraryName: b.dataset.name });
          location.hash = '#/lancamentos/biblioteca';
        });
      } catch (err) { sres.innerHTML = `<p class="bad">${esc(err.message)}</p>`; }
    };
    return;
  }

  $('#l-unset')?.addEventListener('click', async (e) => {
    e.preventDefault();
    await store.saveSettings({ libraryKey: '', libraryName: '' });
    location.hash = '#/lancamentos/biblioteca';
  });
  view().querySelectorAll('[data-kind]').forEach((t) => t.onclick = () => {
    location.hash = hrefWith('#/lancamentos/biblioteca', { kind: t.dataset.kind, q });
  });
  const form = $('#lf2');
  form.onsubmit = (e) => { e.preventDefault(); location.hash = hrefWith('#/lancamentos/biblioteca', { kind: qk, q: form.q.value.trim() }); };

  const grid = $('#lgrid');
  (async () => {
    try {
      const res = q
        ? await X.librarySearchComics(libKey, q, 1)
        : { items: await X.libraryNew(libKey, qk), total: null };
      if (!grid.isConnected) return;
      const shelf = shelfIndex();
      if (!res.items.length) { grid.innerHTML = empty('Nada encontrado', 'Tente outro título ou veja as novidades da sua biblioteca.'); return; }
      grid.innerHTML = res.items.map((e) => libCard(e, shelf)).join('');
    } catch (err) { grid.innerHTML = empty('Não deu para consultar a biblioteca', esc(err.message)); }
  })();
}

function libCard(e, shelf) {
  const mine = shelf?.find(e);
  const flag = mine ? '<span class="flag have">Na estante</span>'
    : e.available ? '<span class="flag done">Disponível</span>' : '<span class="flag want">Em espera</span>';
  return `<a class="card x" href="${esc(e.url)}" target="_blank" rel="noopener">${coverHtml(e)}${flag}<div class="ct">${esc(e.title)}</div><div class="cs">${esc([e.authors?.[0], e.year].filter(Boolean).join(' · '))}</div></a>`;
}

// ---------------------------------------------------------------------------------------
// Webcomics gratuitos (hoje: xkcd)
export function webcomicsPage() {
  view().innerHTML = `<div class="page disc">${discHead('webcomics')}
    <p class="muted small">Tirinhas e webcomics publicados pelos próprios autores de graça e com permissão para leitura e compartilhamento.</p>
    <h3 class="sec">xkcd <small>CC BY-NC 2.5 · Randall Munroe</small></h3>
    <div id="xg" class="grid">${skelCards(12)}</div>
  </div>${credits()}`;
  bindHead();
  (async () => {
    try {
      const list = await X.xkcdRecent(24);
      if (!$('#xg')?.isConnected) return;
      const shelf = shelfIndex();
      $('#xg').innerHTML = list.map((e) => xcard(e, { shelf, sub: fmtDay(e.date) })).join('');
    } catch (err) { $('#xg').innerHTML = empty('Não deu para carregar', esc(err.message)); }
  })();
}


export function matchLine(it, r) {
  const name = esc(it.fileName || it.title);
  if (r.status === 'ok') return `<p class="ok">✓ ${name} → <a href="#/item/${enc(it.id)}">${esc(it.title)}</a> <small class="muted">${esc(SRC[r.best?.src] || '')}</small></p>`;
  if (r.status === 'ambiguous') {
    return `<div class="amb" data-item="${esc(it.id)}"><p>? ${name}: qual destas é a edição?</p><div class="ext-btns">
      ${r.cands.slice(0, 6).map((c) => `<button class="btn ghost small" type="button" data-src="${esc(c.src)}" data-id="${esc(c.id)}">${esc(c.label || c.id)}</button>`).join('')}
      <button class="btn ghost small" type="button" data-none="1">Nenhuma</button></div></div>`;
  }
  if (r.status === 'error') return `<p class="bad">! ${name}: ${esc(r.error)}</p>`;
  return `<p class="muted">– ${name}: não achei no catálogo; ficou com os dados do arquivo. <a href="${hrefWith('#/busca', { q: it.series || it.title })}">Procurar</a></p>`;
}

export function bindMatchChoices(container, onApplied) {
  container.addEventListener('click', async (e) => {
    const b = e.target.closest('.amb button');
    if (!b) return;
    const wrap = b.closest('.amb');
    const it = store.item(wrap.dataset.item);
    if (!it) return;
    if (b.dataset.none) { wrap.outerHTML = `<p class="muted">– ${esc(it.fileName || it.title)}: mantido com os dados do arquivo.</p>`; return; }
    wrap.querySelectorAll('button').forEach((x) => { x.disabled = true; });
    b.textContent = 'Aplicando…';
    try {
      await M.applyCatalog(it, await M.detailFor({ src: b.dataset.src, id: b.dataset.id }));
      wrap.outerHTML = matchLine(it, { status: 'ok', best: { src: b.dataset.src } });
      onApplied?.(it);
    } catch (err) {
      toast(esc(err.message), { kind: 'err' });
      wrap.querySelectorAll('button').forEach((x) => { x.disabled = false; });
    }
  });
}

/** Reconhece itens mostrando o andamento e as escolhas pendentes dentro de "log". */
export async function recognizeInto(items, log, title = 'Reconhecendo no catálogo') {
  const box = document.createElement('div');
  box.className = 'match-log';
  box.innerHTML = `<p class="match-head"><b>${esc(title)}</b> <span class="muted">0 de ${items.length}</span></p><div class="match-lines"></div>`;
  log.appendChild(box);
  const head = box.querySelector('.match-head .muted');
  const lines = box.querySelector('.match-lines');
  bindMatchChoices(box);
  const c = { ok: 0, ambiguous: 0, none: 0, error: 0 };
  let n = 0;
  await M.recognize(items, (it, r) => {
    n++;
    c[r.status] = (c[r.status] || 0) + 1;
    head.textContent = `${n} de ${items.length}`;
    lines.insertAdjacentHTML('beforeend', matchLine(it, r));
  });
  head.textContent = [`${c.ok} de ${items.length} ${c.ok === 1 ? 'reconhecido' : 'reconhecidos'}`, c.ambiguous ? `${c.ambiguous} para você escolher` : '',
    c.none ? `${c.none} sem correspondência` : '', c.error ? `${c.error} com erro` : ''].filter(Boolean).join(' · ');
  return c;
}

// ---------------------------------------------------------------------------------------
// Série da Marvel ou da DC
export async function seriesPage(src, series) {
  if (!D.WIKIS[src]) { location.hash = '#/lancamentos'; return; }
  const p = qs();
  const showAll = p.get('anunciadas') === '1';
  const order = p.get('ord') === 'pub' ? 'pub' : 'rec';
  const t = D.parseWikiTitle(series);
  view().innerHTML = `<div class="page"><a class="crumb" href="#/lancamentos" id="back">← Voltar</a>
    <div class="cat-head" style="--h:${hue(t.seriesName)}"><small class="kicker">${SRC[src]} · Série</small><h1>${esc(t.seriesName)}</h1><p id="ser-sum">Carregando edições…</p><div class="actions" id="ser-act"></div></div>
    <div id="ser-body"><div class="grid">${skelCards(12)}</div></div><div id="ser-more" class="more-wrap"></div></div>${credits()}`;
  $('#back').onclick = (e) => { if (history.length > 1) { e.preventDefault(); history.back(); } };
  const body = $('#ser-body');
  let list;
  try { list = await D.wikiSeries(src, series); } catch (e) { if (body.isConnected) body.innerHTML = empty('Não deu para carregar a série', esc(e.message)); return; }
  if (!body.isConnected) return;
  const today = D.todayISO();
  const released = list.filter((e) => !e.date || e.date <= today);
  const upcoming = list.filter((e) => e.date && e.date > today);
  const last = [...released].reverse().find((e) => e.date);
  $('#ser-sum').textContent = [`Vol. ${t.vol || 1}`, `${released.length} ${released.length === 1 ? 'edição lançada' : 'edições lançadas'}`,
    upcoming.length ? `${upcoming.length} ${upcoming.length === 1 ? 'anunciada' : 'anunciadas'}` : '', last ? `última: ${last.title}, ${fmtDay(last.date)}` : ''].filter(Boolean).join(' · ');
  const followEntry = { key: `${src}-serie:${series}`, src, id: series, type: 'serie', title: `${t.seriesName} (vol. ${t.vol})`, cover: null, publisher: D.WIKIS[src].publisher };
  const link = (patch) => hrefWith(`#/serie/${src}/${enc(series)}`, { ord: order === 'pub' ? 'pub' : '', anunciadas: showAll ? '1' : '', ...patch });
  const following = store.inList('follow', followEntry.key);
  $('#ser-act').innerHTML = `<button class="btn" id="s-follow">${following ? '✓ Acompanhando' : '+ Acompanhar série'}</button>
    <a class="btn ghost" href="${link({ ord: order === 'pub' ? '' : 'pub' })}">${order === 'pub' ? 'Mais recentes primeiro' : 'Ordem de publicação'}</a>
    ${upcoming.length ? `<a class="btn ghost" href="${link({ anunciadas: showAll ? '' : '1' })}">${showAll ? 'Esconder anunciadas' : `Mostrar ${upcoming.length} anunciadas`}</a>` : ''}
    <a class="btn ghost" href="${D.wikiUrl(src, series)}" target="_blank" rel="noopener">${D.WIKIS[src].label} ↗</a>`;
  $('#s-follow').onclick = async (e) => {
    followEntry.cover = list.find((x) => x.cover)?.cover || null;
    const on = await store.toggleList('follow', followEntry);
    e.target.textContent = on ? '✓ Acompanhando' : '+ Acompanhar série';
    toast(on ? 'Novas edições vão aparecer no Início e em Lançamentos.' : 'Você deixou de acompanhar.');
  };
  const shown = showAll ? [...list] : released;
  if (order === 'rec') shown.reverse();
  const shelf = shelfIndex();
  body.innerHTML = '<div class="grid" id="ser-grid"></div>';
  const grid = $('#ser-grid');
  let at = 0;
  const more = async () => {
    const slice = shown.slice(at, at + 48);
    at += slice.length;
    const btn = $('#ser-more button');
    if (btn) { btn.disabled = true; btn.textContent = 'Carregando…'; }
    await D.seriesCovers(src, slice);
    if (!grid.isConnected) return;
    grid.insertAdjacentHTML('beforeend', slice.map((e) => xcard(e, { shelf, sub: e.date ? `${e.date > today ? 'sai ' : ''}${fmtDay(e.date, e.datePrec)}` : '' })).join(''));
    $('#ser-more').innerHTML = at < shown.length ? `<button class="btn ghost">Carregar mais (${shown.length - at})</button>` : '';
    $('#ser-more button')?.addEventListener('click', more);
  };
  if (!shown.length) body.innerHTML = empty('Sem edições lançadas ainda', upcoming.length ? 'Esta série só tem edições anunciadas.' : 'A wiki ainda não lista edições para esta série.');
  else more();
}

// ---------------------------------------------------------------------------------------
// Personagem, autor ou outra categoria das wikis: edições mais recentes até hoje
export async function wikiCatPage(src, cat) {
  if (!D.WIKIS[src]) { location.hash = '#/lancamentos'; return; }
  const p = qs();
  const label = p.get('t') || cat.replace(/\/.*$/, '');
  const role = p.get('r') || 'Categoria';
  view().innerHTML = `<div class="page"><a class="crumb" href="#/lancamentos" id="back">← Voltar</a>
    <div class="cat-head" style="--h:${hue(label)}"><small class="kicker">${SRC[src]} · ${esc(role)}</small><h1>${esc(label)}</h1>
    <p>Edições mais recentes primeiro, só as que já saíram.</p>
    <div class="actions"><a class="btn ghost" href="${D.wikiUrl(src, `Category:${cat}`)}" target="_blank" rel="noopener">${D.WIKIS[src].label} ↗</a></div></div>
    <div class="grid" id="wc-grid">${skelCards(12)}</div><p class="muted small" id="wc-note"></p><div id="wc-more" class="more-wrap"></div></div>${credits()}`;
  $('#back').onclick = (e) => { if (history.length > 1) { e.preventDefault(); history.back(); } };
  const grid = $('#wc-grid');
  const shelf = shelfIndex();
  let cont = null;
  let hidden = 0;
  let shownCount = 0;
  const load = async () => {
    const btn = $('#wc-more button');
    if (btn) { btn.disabled = true; btn.textContent = 'Carregando…'; }
    try {
      const r = await D.wikiCategory(src, cat, cont);
      if (!grid.isConnected) return;
      if (!cont) grid.innerHTML = '';
      cont = r.cont;
      hidden += r.upcoming;
      shownCount += r.items.length;
      grid.insertAdjacentHTML('beforeend', r.items.map((e) => xcard(e, { shelf, sub: e.date ? fmtDay(e.date, e.datePrec) : '' })).join(''));
      if (!shownCount && !cont) grid.innerHTML = empty('Nada por aqui', 'A wiki não lista edições lançadas nesta categoria.');
      $('#wc-note').textContent = hidden ? `${hidden} ${hidden === 1 ? 'edição anunciada fica' : 'edições anunciadas ficam'} de fora até a data de lançamento.` : '';
      $('#wc-more').innerHTML = cont ? '<button class="btn ghost">Carregar mais</button>' : '';
      $('#wc-more button')?.addEventListener('click', load);
    } catch (e) {
      if (grid.isConnected && !cont) grid.innerHTML = empty('Não deu para carregar', esc(e.message));
      else toast(esc(e.message), { kind: 'err' });
    }
  };
  load();
}
