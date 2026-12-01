import { store } from './store.js';
import { requestPersistence, storageEstimate } from './db.js';
import { DIMS, dimByKey, buildIndex, itemsIn, readingOrder } from './segments.js';
import { importFiles, addLink, searchArchive, addArchiveItem, saveOffline, dropOffline } from './sources.js';
import { openReader } from './reader.js';
import { checkAchievements, levelInfo, GROUPS } from './achievements.js';
import { enrich, displayTitle, SAGAS, norm } from './metadata.js';
import { matchItem, applyCatalog, detailFor } from './match.js';
import { esc, toast, row, card, chips, coverHtml, empty, catHref, enc, fmtBytes, fmtDate, pct, hue } from './ui.js';
import * as DV from './discover-views.js';
import { pruneCache } from './discover.js';
import * as Cloud from './cloud.js';

const view = document.getElementById('view');
const $ = (s, r = document) => r.querySelector(s);

// ---------------------------------------------------------------------------------------
// Roteamento
const routes = [
  [/^#?\/?$/, home],
  [/^#\/explorar(?:\/([^/]+))?$/, explore],
  [/^#\/c\/([^/]+)\/(.+)$/, category],
  [/^#\/item\/([^/]+)$/, itemPage],
  [/^#\/ler\/([^/]+)$/, readRoute],
  [/^#\/adicionar(?:\?.*)?$/, addPage],
  [/^#\/conquistas$/, achievementsPage],
  [/^#\/biblioteca$/, libraryPage],
  [/^#\/biblioteca\/plana$/, libraryFlatPage],
  [/^#\/pilha\/([^/]+)\/(.+)$/, stackPage],
  [/^#\/recentes$/, recentPage],
  [/^#\/ajustes$/, settingsPage],
  // Catálogo além da estante
  [/^#\/lancamentos(?:\?.*)?$/, DV.releasesHub],
  [/^#\/lancamentos\/hqs(?:\?.*)?$/, DV.comicsWeekPage],
  [/^#\/lancamentos\/mangas(?:\?.*)?$/, DV.mangaPage],
  [/^#\/lancamentos\/livros(?:\?.*)?$/, DV.booksPage],
  [/^#\/lancamentos\/gratis(?:\?.*)?$/, DV.freePage],
  [/^#\/lancamentos\/biblioteca(?:\?.*)?$/, DV.libraryPage],
  [/^#\/lancamentos\/webcomics$/, DV.webcomicsPage],
  [/^#\/webcomic\/xkcd\/(\d+)$/, (n) => DV.xkcdPage(+n)],
  [/^#\/busca(?:\?.*)?$/, DV.searchPage],
  [/^#\/lista$/, DV.listPage],
  [/^#\/obra\/([^/?]+)\/([^?]+)(?:\?.*)?$/, DV.workPage],
  [/^#\/serie\/([^/?]+)\/([^?]+)(?:\?.*)?$/, DV.seriesPage],
  [/^#\/wcat\/([^/?]+)\/([^?]+)(?:\?.*)?$/, DV.wikiCatPage],
];

// Item de navegação ativo: o próprio endereço ou os prefixos listados em data-also.
function navActive(a, h) {
  const href = a.getAttribute('href');
  if (href === '#/') return h === '#/' || h === '#' || h === '';
  const prefixes = [href, ...(a.dataset.also || '').split(' ').filter(Boolean)];
  return prefixes.some((p) => h === p || h.startsWith(`${p}/`) || h.startsWith(`${p}?`));
}

function route() {
  const h = location.hash || '#/';
  for (const [re, fn] of routes) {
    const m = h.match(re);
    if (m) {
      const args = m.slice(1).map((x) => (x ? decodeURIComponent(x) : x));
      document.querySelectorAll('[data-nav]').forEach((a) => a.classList.toggle('on', navActive(a, h)));
      fn(...args);
      if (!h.startsWith('#/ler/')) window.scrollTo(0, 0);
      return;
    }
  }
  location.hash = '#/';
}

function updateLevelChip() {
  const L = levelInfo();
  $('#lvl').innerHTML = `<span class="lv">Nv ${L.level}</span><span class="lvbar"><i style="width:${L.pct}%"></i></span>${L.streak ? `<span class="streak" title="Dias seguidos">🔥${L.streak}</span>` : ''}`;
}

async function celebrate(list) {
  for (const a of list.slice(0, 4)) {
    toast(`<div class="ach-toast"><span class="ai">${a.icon}</span><div><small>Conquista ${esc(a.tierLabel)} · +${a.pts} XP</small><b>${esc(a.title)}</b></div></div>`, { kind: `t-${a.tier}`, timeout: 5200 });
  }
  if (list.length > 4) toast(`+${list.length - 4} conquistas desbloqueadas`);
}

// Contador da "Minha lista" no menu (itens "Quero ler" ainda não lidos).
function updateWantCount() {
  const n = DV.wantPendingCount();
  document.querySelectorAll('.navcount').forEach((el) => { el.textContent = n; el.hidden = !n; });
}

store.on(async (type) => {
  if (type === 'lists' || type === 'items' || type === 'progress') updateWantCount();
  if (type === 'progress' || type === 'items') {
    const fresh = await checkAchievements();
    if (fresh.length) celebrate(fresh);
    updateLevelChip();
  }
});

// ---------------------------------------------------------------------------------------
// Início
function home() {
  const items = store.items();
  if (!items.length) {
    view.innerHTML = `<div class="welcome">
      <h1>Sua gibiteca começa aqui</h1>
      <p>Adicione HQs e mangás que você tem no aparelho (CBZ, CBR, PDF), cole um link direto ou um magnet, ou garimpe o acervo do Internet Archive.
      Tudo fica organizado por herói, saga, arco, editora e era, e cada leitura conta para suas conquistas.</p>
      <div class="actions"><a class="btn" href="#/adicionar">Adicionar quadrinhos</a><a class="btn ghost" href="#/lancamentos">Ver lançamentos</a><a class="btn ghost" href="#/adicionar?ia">Explorar Internet Archive</a></div>
    </div>${DV.wantRow()}<div id="home-rel"></div>`;
    DV.homeReleaseRows($('#home-rel'));
    return;
  }
  const P = store.progressMap();
  const reading = items.filter((i) => { const p = P.get(i.id); return p && !p.finished && p.maxPage >= 0; })
    .sort((a, b) => P.get(b.id).lastReadAt - P.get(a.id).lastReadAt);
  const recent = [...items].sort((a, b) => b.addedAt - a.addedAt).slice(0, 20);
  const unread = items.filter((i) => !P.get(i.id)).sort(readingOrder).slice(0, 20);

  // "Próximo da fila": próxima edição de séries que você terminou recentemente.
  const nextUp = [];
  const finishedRecent = items.filter((i) => P.get(i.id)?.finished).sort((a, b) => P.get(b.id).finishedAt - P.get(a.id).finishedAt);
  const seen = new Set();
  for (const f of finishedRecent) {
    if (seen.has(norm(f.series))) continue;
    seen.add(norm(f.series));
    const same = items.filter((i) => norm(i.series) === norm(f.series)).sort(readingOrder);
    const nx = same.find((i) => readingOrder(i, f) > 0 && !P.get(i.id)?.finished);
    if (nx && !reading.includes(nx)) nextUp.push(nx);
    if (nextUp.length >= 15) break;
  }

  const hero = reading[0] || recent[0];
  const hp = P.get(hero.id);
  let html = `<section class="hero" style="--h:${hue(hero.series)}">
    ${hero.cover ? `<div class="hero-bg" style="background-image:url('${esc(hero.cover)}')"></div>` : '<div class="hero-bg"></div>'}
    <div class="hero-in">
      ${coverHtml(hero, 'hero-cover')}
      <div class="hero-txt">
        <small>${hp ? 'Continue de onde parou' : 'Recém-chegado'}</small>
        <h1>${esc(hero.title)}</h1>
        <div class="chips">${chips('publisher', [hero.publisher].filter(Boolean))}${chips('characters', (hero.characters || []).slice(0, 3))}</div>
        ${hp ? `<div class="pbar big"><i style="width:${pct(hero)}%"></i></div><p class="muted">Página ${hp.page + 1} de ${hp.pageCount || hero.pageCount || '?'}</p>` : ''}
        <div class="actions"><a class="btn" href="#/ler/${enc(hero.id)}">▶ ${hp ? 'Continuar' : 'Ler agora'}</a><a class="btn ghost" href="#/item/${enc(hero.id)}">Detalhes</a></div>
      </div>
    </div>
  </section>`;

  html += row('Continuar lendo', reading.slice(0, 20), { sub: (i) => `${pct(i)}% lido` });
  html += DV.wantRow();
  html += row('Próximos da fila', nextUp);
  html += row('Últimos adicionados', recent, { href: '#/recentes' });
  html += '<div id="home-rel"></div>';

  // Fileiras por segmentação: sagas, heróis, equipes, editoras, formatos
  const segRows = [
    ['sagas', 2, (v) => `Saga: ${v}`], ['storyArcs', 2, (v) => `Arco: ${v}`], ['characters', 4, (v) => `Com ${v}`],
    ['teams', 2, (v) => v], ['kind', 3, (v) => v], ['publisher', 3, (v) => v], ['era', 2, (v) => v],
  ];
  for (const [dim, n, label] of segRows) {
    for (const { value, items: its } of buildIndex(items, dim, P).slice(0, n)) {
      if (its.length < 2) continue;
      html += row(label(value), [...its].sort(readingOrder).slice(0, 24), { href: catHref(dim, value) });
    }
  }
  html += row('Ainda não lidos', unread, { href: catHref('status', 'Não lidos') });
  view.innerHTML = html;
  DV.homeReleaseRows($('#home-rel'));
}

// ---------------------------------------------------------------------------------------
// Explorar por segmentação
function explore(dimKey = 'characters') {
  const dim = dimByKey[dimKey] || DIMS[0];
  const items = store.items();
  const P = store.progressMap();
  const idx = buildIndex(items, dim.key, P);
  const tabs = DIMS.map((d) => `<a class="tab ${d.key === dim.key ? 'on' : ''}" href="#/explorar/${d.key}">${esc(d.short)}</a>`).join('');
  const tiles = idx.map(({ value, items: its }) => {
    const done = its.filter((i) => P.get(i.id)?.finished).length;
    const covers = [...its].sort(readingOrder).slice(0, 3);
    return `<a class="tile" href="${catHref(dim.key, value)}" style="--h:${hue(value)}">
      <div class="mosaic">${covers.map((c) => coverHtml(c)).join('')}</div>
      <div class="tile-txt"><b>${esc(value)}</b><span>${its.length} ${its.length === 1 ? 'item' : 'itens'} · ${done} lidos</span>
      <div class="pbar"><i style="width:${Math.round((done / its.length) * 100)}%"></i></div></div>
    </a>`;
  }).join('');
  // Sagas do catálogo que você ainda não tem: vitrine para descobrir.
  let extra = '';
  if (dim.key === 'sagas' || dim.key === 'storyArcs') {
    const have = new Set(idx.map((x) => norm(x.value)));
    const missing = SAGAS.filter((s) => (dim.key === 'sagas' ? s.type !== 'arco' : s.type === 'arco') && !have.has(norm(s.name)));
    if (missing.length) {
      extra = `<h3 class="sec">Clássicos reconhecidos automaticamente</h3><p class="muted">Ao adicionar as edições destas histórias, elas entram aqui e viram conquistas.</p>
      <div class="pills">${missing.map((s) => `<span class="pill">${esc(s.name)} <small>${s.parts.map((p) => `${p.series[0]} ${p.from}–${p.to}`).join(' + ')}</small></span>`).join('')}</div>`;
    }
  }
  view.innerHTML = `<div class="page">
    <h1>Explorar a estante</h1>
    ${shelfTabs('exp')}
    <div class="tabs">${tabs}</div>
    <p class="muted">${esc(dim.label)} · ${idx.length} ${idx.length === 1 ? 'grupo' : 'grupos'}</p>
    ${idx.length ? `<div class="tiles">${tiles}</div>` : empty('Nada por aqui ainda', 'Adicione quadrinhos ou edite os metadados de um item para preencher esta segmentação.')}
    ${extra}
  </div>`;
}

// ---------------------------------------------------------------------------------------
// Página de categoria (um herói, uma saga, uma editora…)
function category(dimKey, value) {
  const dim = dimByKey[dimKey];
  const P = store.progressMap();
  const its = itemsIn(store.items(), dimKey, value, P).sort(readingOrder);
  const done = its.filter((i) => P.get(i.id)?.finished).length;
  const next = its.find((i) => !P.get(i.id)?.finished);
  const ach = levelInfo().list.filter((a) => a.dim === dimKey && norm(a.dimValue) === norm(value));

  // Checklist da saga do catálogo (mostra o que falta na biblioteca).
  let checklist = '';
  const saga = (dimKey === 'sagas' || dimKey === 'storyArcs') && SAGAS.find((s) => norm(s.name) === norm(value));
  if (saga) {
    const rowsHtml = saga.parts.flatMap((p) => Array.from({ length: p.to - p.from + 1 }, (_, k) => {
      const n = p.from + k;
      const it = its.find((i) => p.series.includes(norm(i.series)) && ((i.number ?? i.volume) === n || (saga.manga && (i.volume ?? i.number) === n)));
      const st = it ? (P.get(it.id)?.finished ? 'done' : 'have') : 'miss';
      const label = p.series[0].replace(/\b\w/g, (c) => c.toUpperCase()).replace(/\bX Men\b/, 'X-Men').replace(/\bSpider Man\b/, 'Spider-Man');
      return `<li class="${st}">${it ? `<a href="#/item/${enc(it.id)}">` : ''}<span>${esc(label)} ${saga.manga ? 'vol.' : '#'}${n}</span><em>${st === 'done' ? 'lido' : st === 'have' ? 'na estante' : 'falta'}</em>${it ? '</a>' : ''}</li>`;
    })).join('');
    checklist = `<h3 class="sec">Ordem de leitura</h3><ol class="checklist">${rowsHtml}</ol>`;
  }

  view.innerHTML = `<div class="page">
    <a class="crumb" href="#/explorar/${enc(dimKey)}">← ${esc(dim?.label || dimKey)}</a>
    <div class="cat-head" style="--h:${hue(value)}">
      <h1>${esc(value)}</h1>
      <p>${its.length} ${its.length === 1 ? 'item' : 'itens'} · ${done} concluídos</p>
      <div class="pbar big"><i style="width:${its.length ? Math.round((done / its.length) * 100) : 0}%"></i></div>
      ${next ? `<div class="actions"><a class="btn" href="#/ler/${enc(next.id)}">▶ Ler próximo: ${esc(next.title)}</a></div>` : ''}
    </div>
    ${ach.length ? `<div class="ach-mini">${ach.map(achCard).join('')}</div>` : ''}
    ${checklist}
    <div class="grid">${its.map((i) => card(i)).join('')}</div>
  </div>`;
}

// ---------------------------------------------------------------------------------------
// Biblioteca completa
// Filtros compartilhados: texto, período de publicação, formato e ordenação.
const SORTS = {
  added: ['Adicionados recentemente', (a, b) => (b.addedAt || 0) - (a.addedAt || 0)],
  pubNew: ['Publicação: mais recentes', (a, b) => (b.year || -1) - (a.year || -1) || readingOrder(a, b)],
  pubOld: ['Publicação: mais antigos', (a, b) => (a.year || 9999) - (b.year || 9999) || readingOrder(a, b)],
  order: ['Ordem de leitura', readingOrder],
  read: ['Lidos recentemente', (a, b) => (store.progress(b.id)?.lastReadAt || 0) - (store.progress(a.id)?.lastReadAt || 0)],
};
const DECADES = [1930, 1940, 1950, 1960, 1970, 1980, 1990, 2000, 2010, 2020];

function loadFilters(key, defaults) {
  try { return { ...defaults, ...JSON.parse(sessionStorage.getItem(key) || '{}') }; } catch { return { ...defaults }; }
}

function filterBar(f) {
  const kinds = [...new Set(store.items().map((i) => i.kind).filter(Boolean))].sort();
  return `<div class="filters">
    <input id="f-q" type="search" placeholder="Título, herói, autor, editora…" value="${esc(f.q)}">
    <div class="frow">
      <label>Publicado de <input id="f-from" type="number" inputmode="numeric" placeholder="ano" value="${esc(f.from)}"></label>
      <label>até <input id="f-to" type="number" inputmode="numeric" placeholder="ano" value="${esc(f.to)}"></label>
      <select id="f-kind"><option value="">Todos os formatos</option>${kinds.map((k) => `<option ${k === f.kind ? 'selected' : ''}>${esc(k)}</option>`).join('')}</select>
      <select id="f-sort">${Object.entries(SORTS).map(([k, [label]]) => `<option value="${k}" ${k === f.sort ? 'selected' : ''}>${label}</option>`).join('')}</select>
    </div>
    <div class="tabs decades">${DECADES.map((d) => `<a class="tab ${+f.from === d && +f.to === d + 9 ? 'on' : ''}" data-dec="${d}">Anos ${String(d).slice(2)}</a>`).join('')}<a class="tab" data-dec="clear">Limpar</a></div>
  </div>`;
}

function applyFilters(items, f) {
  const nq = norm(f.q);
  const from = f.from ? +f.from : null;
  const to = f.to ? +f.to : null;
  return items.filter((i) => {
    if (nq && !norm(`${i.title} ${i.publisher} ${(i.characters || []).join(' ')} ${(i.teams || []).join(' ')} ${(i.writers || []).join(' ')} ${(i.artists || []).join(' ')}`).includes(nq)) return false;
    if ((from || to) && !i.year) return false;
    if (from && i.year < from) return false;
    if (to && i.year > to) return false;
    if (f.kind && i.kind !== f.kind) return false;
    return true;
  }).sort(SORTS[f.sort]?.[1] || readingOrder);
}

function bindFilters(key, f, render) {
  const save = () => { sessionStorage.setItem(key, JSON.stringify(f)); render(); };
  $('#f-q').addEventListener('input', (e) => { f.q = e.target.value; save(); });
  $('#f-from').addEventListener('change', (e) => { f.from = e.target.value; save(); });
  $('#f-to').addEventListener('change', (e) => { f.to = e.target.value; save(); });
  $('#f-kind').addEventListener('change', (e) => { f.kind = e.target.value; save(); });
  $('#f-sort').addEventListener('change', (e) => { f.sort = e.target.value; save(); });
  view.querySelectorAll('[data-dec]').forEach((t) => {
    t.onclick = () => {
      if (t.dataset.dec === 'clear') { f.from = ''; f.to = ''; } else { f.from = t.dataset.dec; f.to = String(+t.dataset.dec + 9); }
      $('#f-from').value = f.from;
      $('#f-to').value = f.to;
      view.querySelectorAll('[data-dec]').forEach((x) => x.classList.toggle('on', x === t && t.dataset.dec !== 'clear'));
      save();
    };
  });
}

const shelfTabs = (on) => `<div class="tabs">
  <a class="tab ${on === 'stk' ? 'on' : ''}" href="#/biblioteca">Por herói e série</a>
  <a class="tab ${on === 'lib' ? 'on' : ''}" href="#/biblioteca/plana">Toda a estante</a>
  <a class="tab ${on === 'rec' ? 'on' : ''}" href="#/recentes">Últimos adicionados</a>
  <a class="tab ${on === 'exp' ? 'on' : ''}" href="#/explorar">Por categoria</a>
  <a class="tab" href="#/lista">Quero ler${DV.wantPendingCount() ? ` (${DV.wantPendingCount()})` : ''}</a>
</div>`;

// "Pilha" de um grupo: herói de uma HQ ou série de um mangá. Define como agrupar a estante.
function groupsOf(items) {
  const bySlug = new Map();
  const slug = (label, kind) => `${kind}:${norm(label)}`;
  const add = (label, kind, it) => {
    const k = slug(label, kind);
    let g = bySlug.get(k);
    if (!g) { g = { key: k, label, kind, items: [] }; bySlug.set(k, g); }
    g.items.push(it);
  };
  for (const it of items) {
    const isManga = it.kind === 'Mangá' || it.kind === 'Manhwa/Webtoon';
    if (isManga) {
      // Mangá/manhwa: agrupa pela série (um nome só)
      add(it.series || it.title, 'serie', it);
      continue;
    }
    const heroes = it.characters || [];
    if (heroes.length) {
      // HQ pode entrar em mais de uma pilha; o personagem principal fica em cima.
      const main = it.mainCharacter || heroes[0];
      add(main, 'heroi', it);
      for (const h of heroes.slice(0, 3)) if (h !== main) add(h, 'heroi', it);
    } else if (it.series) {
      add(it.series, 'serie', it);
    } else {
      add('Avulsos', 'avulso', it);
    }
  }
  return [...bySlug.values()];
}

// Estante agrupada: cada pilha é um herói ou uma série.
function libraryPage() {
  const f = loadFilters('stkf', { q: '', from: '', to: '', kind: '', sort: 'order' });
  view.innerHTML = `<div class="page"><h1>Estante</h1>${shelfTabs('stk')}${filterBar(f)}
    <p id="stkcount" class="muted"></p>
    <div id="stktiles" class="tiles"></div>
  </div>`;
  const render = () => {
    const its = applyFilters(store.items(), f);
    const P = store.progressMap();
    const groups = groupsOf(its).sort((a, b) => b.items.length - a.items.length || a.label.localeCompare(b.label, 'pt-BR'));
    $('#stkcount').textContent = `${groups.length} ${groups.length === 1 ? 'pilha' : 'pilhas'} · ${its.length} ${its.length === 1 ? 'item' : 'itens'}`;
    $('#stktiles').innerHTML = groups.map((g) => {
      const sorted = [...g.items].sort(readingOrder);
      const covers = sorted.slice(0, 3);
      const done = g.items.filter((i) => P.get(i.id)?.finished).length;
      const href = `#/pilha/${enc(g.kind)}/${enc(g.label)}`;
      return `<a class="tile" href="${href}" style="--h:${hue(g.label)}">
        <div class="mosaic">${covers.map((c) => coverHtml(c)).join('')}</div>
        <div class="tile-txt">
          <b>${esc(g.label)}</b>
          <span>${g.items.length} ${g.items.length === 1 ? 'item' : 'itens'} · ${done} lidos · ${esc({ heroi: 'herói', serie: 'série', avulso: 'avulsos' }[g.kind] || '')}</span>
          <div class="pbar"><i style="width:${Math.round((done / g.items.length) * 100)}%"></i></div>
        </div>
      </a>`;
    }).join('') || empty('Nada por aqui', 'Adicione quadrinhos para formar suas pilhas.');
  };
  bindFilters('stkf', f, render);
  render();
}

// Página da pilha: sagas e arcos primeiro; depois os avulsos.
function stackPage(kind, label) {
  const lblN = norm(label);
  const its = store.items().filter((it) => {
    if (kind === 'heroi') return (it.characters || []).some((h) => norm(h) === lblN);
    if (kind === 'serie') return norm(it.series || it.title) === lblN;
    return !(it.characters || []).length && !it.series;
  });
  const P = store.progressMap();
  const sortedAll = [...its].sort(readingOrder);
  // Sagas e arcos presentes nos itens desta pilha.
  const bySaga = new Map();
  const byArc = new Map();
  const bySeries = new Map();
  const loose = [];
  for (const it of its) {
    let placed = false;
    for (const s of it.sagas || []) { if (!bySaga.has(s)) bySaga.set(s, []); bySaga.get(s).push(it); placed = true; }
    for (const a of it.storyArcs || []) { if (!byArc.has(a)) byArc.set(a, []); byArc.get(a).push(it); placed = true; }
    if (!placed) {
      if (it.series) { if (!bySeries.has(it.series)) bySeries.set(it.series, []); bySeries.get(it.series).push(it); }
      else loose.push(it);
    }
  }
  const done = its.filter((i) => P.get(i.id)?.finished).length;
  const next = sortedAll.find((i) => !P.get(i.id)?.finished);
  const block = (title, items, { dim, href }) => `<section class="stk-block">
    <div class="stk-head"><h3 class="sec">${esc(title)}${dim ? ` <small>${items.length}</small>` : ''}</h3>${href ? `<a class="more" href="${href}">Ver no catálogo</a>` : ''}</div>
    <div class="grid">${[...items].sort(readingOrder).map((i) => card(i, { sub: i.year ? String(i.year) : '' })).join('')}</div>
  </section>`;
  const sagaBlocks = [...bySaga.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([name, items]) => block(`Saga: ${name}`, items, { dim: true, href: catHref('sagas', name) })).join('');
  const arcBlocks = [...byArc.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([name, items]) => block(`Arco: ${name}`, items, { dim: true, href: catHref('storyArcs', name) })).join('');
  const seriesBlocks = [...bySeries.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([name, items]) => block(`Série: ${name}`, items, { dim: true })).join('');
  const looseBlock = loose.length ? block(kind === 'serie' ? 'Edições' : 'Avulsos (sem saga nem arco)', loose, { dim: true }) : '';
  view.innerHTML = `<div class="page">
    <a class="crumb" href="#/biblioteca">← Estante</a>
    <div class="cat-head" style="--h:${hue(label)}">
      <small class="kicker">${kind === 'heroi' ? 'Herói' : kind === 'serie' ? 'Série' : 'Avulsos'}</small>
      <h1>${esc(label)}</h1>
      <p>${its.length} ${its.length === 1 ? 'item' : 'itens'} · ${done} concluídos</p>
      <div class="pbar big"><i style="width:${its.length ? Math.round((done / its.length) * 100) : 0}%"></i></div>
      ${next ? `<div class="actions"><a class="btn" href="#/ler/${enc(next.id)}">▶ Ler próximo: ${esc(next.title)}</a>${kind === 'heroi' ? `<a class="btn ghost" href="${catHref('characters', label)}">Ver tudo deste herói</a>` : ''}</div>` : ''}
    </div>
    ${sagaBlocks}${arcBlocks}${seriesBlocks}${looseBlock}
  </div>`;
}

// Estante plana (mantém o modo antigo para quem gosta da visão corrida).
function libraryFlatPage() {
  const f = loadFilters('libf', { q: '', from: '', to: '', kind: '', sort: 'order' });
  view.innerHTML = `<div class="page"><h1>Estante</h1>${shelfTabs('lib')}${filterBar(f)}<p id="libcount" class="muted"></p><div class="grid" id="libgrid"></div></div>`;
  const render = () => {
    const its = applyFilters(store.items(), f);
    $('#libgrid').innerHTML = its.map((i) => card(i, { sub: i.year ? String(i.year) : '' })).join('') || '<p class="muted">Nada encontrado com esses filtros. Itens sem ano de publicação não aparecem quando há período definido.</p>';
    $('#libcount').textContent = `${its.length} de ${store.items().length} itens`;
  };
  bindFilters('libf', f, render);
  render();
}

// Últimos adicionados, agrupados por data de chegada.
function recentPage() {
  const f = loadFilters('recf', { q: '', from: '', to: '', kind: '', sort: 'added' });
  view.innerHTML = `<div class="page"><h1>Últimos adicionados</h1>${shelfTabs('rec')}${filterBar(f)}<div id="recent"></div></div>`;
  const render = () => {
    const its = applyFilters(store.items(), f);
    const startOfDay = new Date(); startOfDay.setHours(0, 0, 0, 0);
    const t0 = startOfDay.getTime();
    const buckets = [
      ['Hoje', (t) => t >= t0], ['Ontem', (t) => t >= t0 - 864e5], ['Últimos 7 dias', (t) => t >= t0 - 7 * 864e5],
      ['Últimos 30 dias', (t) => t >= t0 - 30 * 864e5], ['Mais antigos', () => true],
    ];
    const groups = buckets.map(([label]) => ({ label, items: [] }));
    for (const it of its) {
      const k = buckets.findIndex(([, test]) => test(it.addedAt || 0));
      groups[k].items.push(it);
    }
    $('#recent').innerHTML = groups.filter((g) => g.items.length).map((g) => `<h3 class="sec">${g.label} <small>${g.items.length}</small></h3>
      <div class="grid">${g.items.map((i) => card(i, { sub: `${i.year ? `${i.year} · ` : ''}chegou ${fmtDate(i.addedAt)}` })).join('')}</div>`).join('')
      || empty('Nada por aqui', 'Nenhum item corresponde aos filtros.');
  };
  bindFilters('recf', f, render);
  render();
}

// ---------------------------------------------------------------------------------------
// Detalhe do item
const EDIT_FIELDS = [
  ['customTitle', 'Título exibido (opcional)'], ['series', 'Série'], ['number', 'Número', 'number'], ['volume', 'Volume', 'number'],
  ['year', 'Ano', 'number'], ['publisher', 'Editora'], ['universe', 'Universo'],
  ['kind', 'Formato', 'select', ['HQ', 'Mangá', 'Manhwa/Webtoon', 'BD europeia', 'Nacional']],
  ['direction', 'Leitura', 'select', [['ltr', 'Esquerda → direita'], ['rtl', 'Direita → esquerda (mangá)'], ['vertical', 'Rolagem vertical']]],
  ['demographic', 'Demografia', 'select', ['', 'Shōnen', 'Seinen', 'Shōjo', 'Josei', 'Kodomo']],
  ['characters', 'Heróis / personagens', 'list'], ['teams', 'Equipes', 'list'], ['sagas', 'Sagas / eventos', 'list'],
  ['storyArcs', 'Arcos', 'list'], ['writers', 'Roteiro', 'list'], ['artists', 'Arte', 'list'], ['genres', 'Gêneros', 'list'],
  ['summary', 'Sinopse', 'textarea'],
];

function itemPage(id) {
  const it = store.item(id);
  if (!it) { view.innerHTML = empty('Item não encontrado', 'Ele pode ter sido removido.'); return; }
  const p = store.progress(id);
  const meta = [
    ['Editora', 'publisher', [it.publisher]], ['Universo', 'universe', [it.universe]], ['Formato', 'kind', [it.kind]],
    ['Heróis', 'characters', it.characters], ['Equipes', 'teams', it.teams], ['Sagas', 'sagas', it.sagas],
    ['Arcos', 'storyArcs', it.storyArcs], ['Série', 'series', [it.series]], ['Roteiro', 'creators', it.writers],
    ['Arte', 'creators', it.artists], ['Gêneros', 'genres', it.genres], ['Era', 'era', [it.era]],
    ['Demografia', 'demographic', [it.demographic]],
  ].filter(([, , v]) => v && v.filter(Boolean).length);
  const urlLabel = { archive: 'Internet Archive (streaming)', commons: `Wikimedia Commons · ${it.license || 'licença livre'}` }[it.source.origin] || 'Link direto (streaming)';
  const srcLabel = { file: 'Arquivo no aparelho', url: urlLabel, magnet: 'Magnet (torrent)', torrent: 'Arquivo .torrent' }[it.source.type];
  const [catSrc, ...catRest] = (it.catalogKey || '').split(':');
  const catHrefItem = it.catalogKey ? `#/obra/${catSrc}/${enc(catRest.join(':'))}` : null;
  const remote = it.source.type !== 'file';
  const wantKey = `item:${it.id}`;
  const wanted = store.inList('want', wantKey) || !!(it.catalogKey && store.inList('want', it.catalogKey));

  view.innerHTML = `<div class="page item">
    <div class="item-top" style="--h:${hue(it.series)}">
      ${coverHtml(it, 'big')}
      <div class="item-info">
        <h1>${esc(it.title)}</h1>
        ${it.issueTitle ? `<p class="sub">${esc(it.issueTitle)}</p>` : ''}
        <p class="muted">${[it.year, it.pageCount ? `${it.pageCount} páginas` : null, srcLabel, it.offline ? 'disponível offline' : null, it.size ? fmtBytes(it.size) : null].filter(Boolean).map(esc).join(' · ')}</p>
        ${p ? `<div class="pbar big"><i style="width:${pct(it)}%"></i></div><p class="muted">${p.finished ? `Concluído em ${fmtDate(p.finishedAt)}` : `Página ${p.page + 1} de ${p.pageCount || '?'}`}</p>` : ''}
        <div class="actions">
          <a class="btn" href="#/ler/${enc(it.id)}">▶ ${p && !p.finished ? 'Continuar' : p?.finished ? 'Ler de novo' : 'Ler'}</a>
          <button class="btn ghost" id="b-done">${p?.finished ? 'Marcar como não lido' : 'Marcar como lido'}</button>
          <button class="btn ghost" id="b-want" aria-pressed="${wanted}">${wanted ? '★ Na lista Quero ler' : '☆ Quero ler'}</button>
          ${remote ? `<button class="btn ghost" id="b-off">${it.offline ? 'Remover do offline' : 'Guardar offline'}</button>` : ''}
          <button class="btn ghost" id="b-edit">Editar metadados</button>
          ${catHrefItem ? `<a class="btn ghost" href="${catHrefItem}">Ver no catálogo</a>` : '<button class="btn ghost" id="b-match">Reconhecer no catálogo</button>'}
        </div>
        <div id="match-box" class="log"></div>
        <dl class="meta">${meta.map(([label, dim, vals]) => `<dt>${label}</dt><dd>${chips(dim, vals.filter(Boolean))}</dd>`).join('')}</dl>
        ${it.summary ? `<p class="summary">${esc(it.summary)}</p>` : ''}
      </div>
    </div>
    <form id="edit" class="edit hidden">
      <h3>Metadados</h3>
      <p class="muted">Listas separadas por vírgula. Estes campos alimentam as segmentações e as conquistas.</p>
      <div class="fields">${EDIT_FIELDS.map(([k, label, type, opts]) => field(it, k, label, type, opts)).join('')}</div>
      <div class="actions">
        <button class="btn" type="submit">Salvar</button>
        <button class="btn ghost" type="button" id="b-rematch">Reconhecer de novo no catálogo</button>
        <button class="btn ghost" type="button" id="b-series">Aplicar à série inteira</button>
        <button class="btn danger" type="button" id="b-del">Remover da biblioteca</button>
      </div>
      <p class="muted small">Arquivo: ${esc(it.fileName || '')}</p>
    </form>
  </div>`;

  $('#b-done').onclick = async () => { await store.setFinished(id, !p?.finished); itemPage(id); };
  $('#b-want').onclick = async () => {
    const on = !wanted;
    // A entrada da estante usa a chave item:ID; se a mesma obra estava na lista pelo catálogo, sai junto.
    await store.toggleList('want', { key: wantKey, src: 'item', id: it.id, title: it.title, year: it.year, kind: it.kind, publisher: it.publisher, series: it.series, number: it.number }, on);
    if (!on && it.catalogKey && store.inList('want', it.catalogKey)) await store.toggleList('want', store.lists().want[it.catalogKey], false);
    it.wanted = on;
    await store.saveItem(it);
    toast(on ? 'Guardado em <a class="tlink" href="#/lista">Minha lista</a>.' : 'Saiu da Minha lista.');
    itemPage(id);
  };
  $('#b-edit').onclick = () => { $('#edit').classList.toggle('hidden'); $('#edit').scrollIntoView({ behavior: 'smooth' }); };
  if (remote) {
    $('#b-off').onclick = async (e) => {
      const b = e.target;
      b.disabled = true;
      try {
        if (it.offline) await dropOffline(it);
        else await saveOffline(it, (got, total) => { b.textContent = `Baixando ${total ? Math.round((got / total) * 100) + '%' : fmtBytes(got)}`; });
        toast(it.offline ? 'Guardado no aparelho para ler offline.' : 'Removido do armazenamento offline.');
      } catch (err) { toast(esc(err.message), { kind: 'err' }); }
      itemPage(id);
    };
  }
  const readForm = () => {
    const f = $('#edit');
    const out = {};
    for (const [k, , type] of EDIT_FIELDS) {
      const v = f.elements[k].value.trim();
      if (type === 'list') out[k] = v ? v.split(',').map((x) => x.trim()).filter(Boolean) : [];
      else if (type === 'number') out[k] = v === '' ? null : +v;
      else out[k] = v || null;
    }
    return out;
  };
  $('#edit').onsubmit = async (e) => {
    e.preventDefault();
    Object.assign(it, readForm());
    it.title = displayTitle(it);
    enrich(it);
    await store.saveItem(it);
    toast('Metadados salvos.');
    itemPage(id);
  };
  $('#b-series').onclick = async () => {
    const data = readForm();
    const shared = ['publisher', 'universe', 'kind', 'direction', 'demographic', 'characters', 'teams', 'writers', 'artists', 'genres'];
    const same = store.items().filter((x) => norm(x.series) === norm(it.series));
    for (const x of same) {
      for (const k of shared) x[k] = Array.isArray(data[k]) ? [...data[k]] : data[k];
      enrich(x);
      await store.saveItem(x);
    }
    toast(`Aplicado a ${same.length} itens de ${esc(it.series)}.`);
    itemPage(id);
  };
  // Reconhecimento pelo catálogo (Marvel, DC, AniList): aplica direto ou pede para escolher.
  const runMatch = async (b) => {
    const label = b.textContent;
    b.disabled = true;
    b.textContent = 'Procurando…';
    try {
      const r = await matchItem(it);
      if (r.status === 'ok') {
        await applyCatalog(it, await detailFor(r.best));
        toast('Reconhecido no catálogo.');
        itemPage(id);
        return;
      }
      $('#match-box').innerHTML = DV.matchLine(it, r);
      $('#match-box').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    } catch (err) { toast(esc(err.message), { kind: 'err' }); }
    b.disabled = false;
    b.textContent = label;
  };
  DV.bindMatchChoices($('#match-box'), () => itemPage(id));
  $('#b-match')?.addEventListener('click', (e) => runMatch(e.target));
  $('#b-rematch').onclick = (e) => runMatch(e.target);
  $('#b-del').onclick = async () => {
    if (!confirm(`Remover “${it.title}” da biblioteca?`)) return;
    await store.removeItem(id);
    location.hash = '#/';
  };
}

function field(it, k, label, type, opts) {
  const v = it[k];
  if (type === 'select') {
    return `<label><span>${label}</span><select name="${k}">${opts.map((o) => {
      const [val, txt] = Array.isArray(o) ? o : [o, o || '—'];
      return `<option value="${esc(val)}" ${val === (v || '') ? 'selected' : ''}>${esc(txt)}</option>`;
    }).join('')}</select></label>`;
  }
  if (type === 'textarea') return `<label class="wide"><span>${label}</span><textarea name="${k}" rows="4">${esc(v || '')}</textarea></label>`;
  const val = type === 'list' ? (v || []).join(', ') : v ?? '';
  return `<label class="${type === 'list' ? 'wide' : ''}"><span>${label}</span><input name="${k}" ${type === 'number' ? 'type="number" step="any"' : ''} value="${esc(val)}"></label>`;
}

// ---------------------------------------------------------------------------------------
// Leitura
function readRoute(id) {
  const it = store.item(id);
  if (!it) { location.hash = '#/'; return; }
  const back = sessionStorage.getItem('beforeRead') || `#/item/${enc(id)}`;
  const nextOf = (done) => {
    const P = store.progressMap();
    return store.items().filter((i) => norm(i.series) === norm(done.series) && readingOrder(i, done) > 0 && !P.get(i.id)?.finished).sort(readingOrder)[0];
  };
  openReader(it, {
    onClose: () => { if (location.hash.startsWith('#/ler/')) location.hash = back; },
    getNext: () => nextOf(it),
    onNext: (next) => { location.replace(`#/ler/${enc(next.id)}`); },
    onFinished: (done) => {
      toast(`Concluído: <b>${esc(done.title)}</b>`, { timeout: 3500 });
    },
  });
}
window.addEventListener('hashchange', (e) => {
  const old = new URL(e.oldURL).hash;
  if (!location.hash.startsWith('#/ler/')) {
    document.querySelectorAll('.reader').forEach((r) => (r.closeReader ? r.closeReader() : r.remove()));
  }
  if (location.hash.startsWith('#/ler/') && old && !old.startsWith('#/ler/')) sessionStorage.setItem('beforeRead', old);
});

// ---------------------------------------------------------------------------------------
// Adicionar
function addPage() {
  view.innerHTML = `<div class="page">
    <h1>Adicionar</h1>
    <section class="panel">
      <h2>Arquivos do aparelho</h2>
      <p class="muted">CBZ, CBR, CB7, ZIP, RAR, PDF, imagens ou <code>.torrent</code>. No iPhone, o seletor abre o app Arquivos, onde aparecem também o iCloud e o Google Drive.</p>
      <label class="drop" id="drop"><input type="file" id="files" multiple accept=".cbz,.cbr,.cb7,.zip,.rar,.7z,.pdf,.jpg,.jpeg,.png,.webp,.torrent,application/pdf,application/zip,application/x-bittorrent"><span>Escolher arquivos ou arrastar para cá (pastas também)</span></label>
      <div class="add-opts">
        <label class="btn ghost small fine-only"><span>Escolher uma pasta inteira</span><input type="file" id="folder" webkitdirectory multiple hidden></label>
        <label class="check"><input type="checkbox" id="autocat" ${store.settings().autoCatalog !== false ? 'checked' : ''}> Reconhecer no catálogo (Marvel, DC, AniList) e completar série, número, data, autores e personagens</label>
      </div>
      <div id="imp-log" class="log"></div>
    </section>
    <section class="panel" id="cloud-sec">
      <h2>Pasta vinculada (Google Drive, OneDrive, pasta local)</h2>
      <p class="muted">Aponte para a pasta onde você guarda seus quadrinhos. No PC, aponte para a pasta que o <b>Google Drive para Desktop</b> ou o <b>OneDrive</b> sincronizam: todo arquivo que chegar lá entra na estante automaticamente, já reconhecido no catálogo.</p>
      <div id="cloud-ui"></div>
      <div id="cloud-log" class="log"></div>
    </section>
    <section class="panel">
      <h2>Reconhecer a estante</h2>
      <p class="muted">Liga os itens que já estão na estante às páginas da Marvel, da DC e do AniList. Quando houver mais de uma edição possível, você escolhe. <span id="rec-count"></span></p>
      <button class="btn ghost" id="rec-btn">Reconhecer itens sem ligação</button>
      <div id="rec-log" class="log"></div>
    </section>
    <section class="panel">
      <h2>Grátis e livres</h2>
      <p class="muted">Gibis em domínio público ou com licença livre, do Wikimedia Commons. Lê na hora ou baixa para a estante, sem restrição.</p>
      <a class="btn ghost" href="#/lancamentos/gratis">Abrir o acervo livre</a>
    </section>
    <section class="panel">
      <h2>Link direto ou magnet</h2>
      <p class="muted">Link http(s) para um arquivo de quadrinho ou um magnet. O conteúdo é lido por streaming e só fica no aparelho se você pedir “Guardar offline”.</p>
      <form id="linkform" class="inline"><input id="link" placeholder="https://…/edicao.cbz ou magnet:?xt=…" autocomplete="off"><button class="btn">Adicionar</button></form>
      <p class="muted small">Torrent no navegador conecta só a peers WebRTC e WebSeeds. Se não houver nenhum, ele não inicia.</p>
    </section>
    <section class="panel" id="ia">
      <h2>Internet Archive</h2>
      <p class="muted">Acervo com quadrinhos da Era de Ouro, revistas antigas e muito material em domínio público. Leitura por streaming.</p>
      <form id="iaform" class="inline"><input id="iaq" type="search" placeholder="Ex.: Captain Marvel Adventures, Tarzan, Fawcett, gibi…"><button class="btn">Buscar</button></form>
      <div class="frow ia-years">
        <label>Publicado de <input id="iafrom" type="number" inputmode="numeric" placeholder="ano"></label>
        <label>até <input id="iato" type="number" inputmode="numeric" placeholder="ano"></label>
      </div>
      <div id="iares" class="grid"></div>
      <div id="iamore"></div>
    </section>
  </div>`;

  const log = $('#imp-log');
  const ARCHIVE_EXT = /\.(cbz|cbr|cb7|zip|rar|7z|pdf|torrent)$/i;
  const handleFiles = async (files, { folder = false } = {}) => {
    // De uma pasta, só os arquivos de quadrinho (páginas soltas viram itens separados se entrarem).
    if (folder) {
      files = files.filter((f) => ARCHIVE_EXT.test(f.name))
        .sort((a, b) => (a.webkitRelativePath || a.name).localeCompare(b.webkitRelativePath || b.name, undefined, { numeric: true }));
      if (!files.length) { toast('Nenhum CBZ, CBR, CB7 ou PDF nessa pasta.', { kind: 'err' }); return; }
    }
    if (!files.length) return;
    log.innerHTML = `<p>Importando ${files.length} arquivo(s)…</p>`;
    const items = await importFiles(files, (name, status) => {
      log.insertAdjacentHTML('beforeend', `<p class="${status === 'ok' ? 'ok' : 'bad'}">${status === 'ok' ? '✓' : '✗'} ${esc(name)}${status === 'ok' ? '' : ` — ${esc(status)}`}</p>`);
    }).catch((e) => { toast(esc(e.message), { kind: 'err' }); return []; });
    if (items.length) {
      log.insertAdjacentHTML('beforeend', `<p><a href="#/item/${enc(items[0].id)}">Abrir ${esc(items[0].title)}</a>${items.length > 1 ? ` e mais ${items.length - 1}` : ''}</p>`);
      toast(`${items.length} item(ns) adicionados.`);
      const pending = items.filter((i) => !i.catalogKey);
      if ($('#autocat')?.checked && pending.length) {
        await DV.recognizeInto(pending, log);
        updateRecCount();
      }
    }
  };
  $('#files').onchange = (e) => handleFiles([...e.target.files]);
  $('#folder').onchange = (e) => handleFiles([...e.target.files], { folder: true });
  $('#autocat').onchange = (e) => store.saveSettings({ autoCatalog: e.target.checked });
  const drop = $('#drop');
  drop.addEventListener('dragover', (e) => { e.preventDefault(); drop.classList.add('over'); });
  drop.addEventListener('dragleave', () => drop.classList.remove('over'));
  drop.addEventListener('drop', async (e) => {
    e.preventDefault();
    drop.classList.remove('over');
    // As entradas precisam ser lidas agora: depois do evento o DataTransfer deixa de valer.
    const entries = [...(e.dataTransfer.items || [])].map((i) => i.webkitGetAsEntry?.()).filter(Boolean);
    if (!entries.some((en) => en.isDirectory)) { handleFiles([...e.dataTransfer.files]); return; }
    const files = [];
    const walk = async (entry) => {
      if (entry.isFile) { files.push(await new Promise((res, rej) => entry.file(res, rej))); return; }
      const reader = entry.createReader();
      for (;;) {
        const batch = await new Promise((res, rej) => reader.readEntries(res, rej));
        if (!batch.length) break;
        for (const b of batch) await walk(b);
      }
    };
    for (const en of entries) await walk(en);
    handleFiles(files, { folder: true });
  });
  if (!window.matchMedia('(pointer: fine)').matches) view.querySelector('.fine-only')?.classList.add('hidden');

  // Pasta vinculada: usa a File System Access API (Chrome/Edge no PC).
  const cloudUi = $('#cloud-ui');
  const cloudLog = $('#cloud-log');
  async function renderCloud() {
    if (!Cloud.hasFsAccess()) {
      cloudUi.innerHTML = '<p class="muted small">Esse navegador não aceita pasta vinculada (Safari no iPhone). No iPhone, o botão de arquivos já mostra o iCloud, o Google Drive e o OneDrive através do app Arquivos — use por lá quando chegarem novidades.</p>';
      return;
    }
    const rec = await Cloud.getLinkedFolder();
    if (!rec) {
      cloudUi.innerHTML = `<button class="btn" id="cloud-link">Vincular pasta</button>
        <p class="muted small">Clique e escolha a pasta. O navegador vai lembrar dela e, toda vez que você abrir o app, ele importa o que é novo.</p>`;
      $('#cloud-link').onclick = async () => {
        try { await Cloud.linkFolder(); await renderCloud(); scanCloud(); }
        catch (e) { toast(esc(e.message), { kind: 'err' }); }
      };
      return;
    }
    const when = rec.lastScanAt ? fmtDate(rec.lastScanAt) : 'ainda não escaneada';
    cloudUi.innerHTML = `<p>Pasta vinculada: <b>${esc(rec.name)}</b> <small class="muted">(último escaneamento: ${esc(when)})</small></p>
      <div class="actions">
        <button class="btn" id="cloud-scan">Procurar novidades agora</button>
        <label class="check"><input type="checkbox" id="cloud-auto" ${store.settings().cloudAutoScan !== false ? 'checked' : ''}> Procurar novidades sempre que o app abrir</label>
        <button class="btn danger" id="cloud-unlink">Desvincular</button>
      </div>`;
    $('#cloud-scan').onclick = () => scanCloud();
    $('#cloud-auto').onchange = (e) => store.saveSettings({ cloudAutoScan: e.target.checked });
    $('#cloud-unlink').onclick = async () => {
      if (!confirm('Desvincular esta pasta?')) return;
      await Cloud.unlinkFolder(); await renderCloud(); cloudLog.innerHTML = '';
    };
  }
  async function scanCloud() {
    cloudLog.innerHTML = '<p>Procurando novos arquivos…</p>';
    const counts = { file: 0, recognized: 0 };
    try {
      const r = await Cloud.scanLinkedFolder({ onProgress: (stage, data) => {
        if (stage === 'scanned') cloudLog.innerHTML = `<p>Encontrados ${data.found} novos de ${data.visited} arquivos na pasta.</p>`;
        else if (stage === 'importing') cloudLog.insertAdjacentHTML('beforeend', `<p>Importando ${data.n}…</p>`);
        else if (stage === 'file') { counts.file += 1; if (data.status === 'ok') cloudLog.insertAdjacentHTML('beforeend', `<p class="ok">✓ ${esc(data.name)}</p>`); else cloudLog.insertAdjacentHTML('beforeend', `<p class="bad">✗ ${esc(data.name)} — ${esc(data.status)}</p>`); }
        else if (stage === 'recognizing') cloudLog.insertAdjacentHTML('beforeend', `<p>Reconhecendo ${data.n} no catálogo…</p>`);
        else if (stage === 'recognized' && data.status === 'ok') counts.recognized += 1;
      } });
      cloudLog.insertAdjacentHTML('beforeend', `<p class="ok"><b>Pronto.</b> ${r.imported} ${r.imported === 1 ? 'item importado' : 'itens importados'}${counts.recognized ? `, ${counts.recognized} reconhecido${counts.recognized === 1 ? '' : 's'} no catálogo` : ''}.</p>`);
      await renderCloud();
    } catch (e) { cloudLog.insertAdjacentHTML('beforeend', `<p class="bad">${esc(e.message)}</p>`); }
  }
  renderCloud();

  const unlinked = () => store.items().filter((i) => !i.catalogKey);
  const updateRecCount = () => {
    const n = unlinked().length;
    $('#rec-count').textContent = n ? `${n} ${n === 1 ? 'item ainda sem ligação' : 'itens ainda sem ligação'}.` : 'Todos os itens já estão ligados ao catálogo.';
    $('#rec-btn').disabled = !n;
  };
  updateRecCount();
  $('#rec-btn').onclick = async (e) => {
    e.target.disabled = true;
    $('#rec-log').innerHTML = '';
    await DV.recognizeInto(unlinked(), $('#rec-log'), 'Reconhecendo a estante');
    updateRecCount();
  };

  $('#linkform').onsubmit = async (e) => {
    e.preventDefault();
    const b = e.target.querySelector('button');
    b.disabled = true;
    b.textContent = 'Conectando…';
    try {
      const items = await addLink($('#link').value);
      toast(`${items.length} item(ns) adicionados.`);
      location.hash = items.length === 1 ? `#/item/${enc(items[0].id)}` : '#/biblioteca';
    } catch (err) {
      toast(esc(err.message), { kind: 'err', timeout: 8000 });
    } finally { b.disabled = false; b.textContent = 'Adicionar'; }
  };

  let page = 1;
  const runSearch = async (append = false) => {
    const q = $('#iaq').value;
    const res = $('#iares');
    if (!append) { page = 1; res.innerHTML = '<p class="muted">Buscando…</p>'; }
    try {
      const { total, docs } = await searchArchive(q, page, { yearFrom: +$('#iafrom').value || null, yearTo: +$('#iato').value || null });
      const html = DV.iaCards(docs);
      if (append) res.insertAdjacentHTML('beforeend', html); else res.innerHTML = html || '<p class="muted">Nada encontrado.</p>';
      $('#iamore').innerHTML = page * 36 < total ? '<button class="btn ghost" id="iamorebtn">Carregar mais</button>' : '';
      $('#iamorebtn')?.addEventListener('click', () => { page++; runSearch(true); });
    } catch (err) { res.innerHTML = `<p class="bad">${esc(err.message)}</p>`; }
  };
  $('#iaform').onsubmit = (e) => { e.preventDefault(); runSearch(); };
  DV.bindIaActions($('#iares'));
  runSearch();
  if (location.hash.includes('?ia')) $('#ia').scrollIntoView();
}

// ---------------------------------------------------------------------------------------
// Conquistas
function achCard(a) {
  const progress = Math.min(100, Math.round((a.value / a.target) * 100));
  const unlocked = !!a.unlockedAt;
  return `<div class="ach ${unlocked ? 'got' : ''} t-${a.tier}">
    <div class="ach-icon">${a.icon}</div>
    <div class="ach-body">
      <div class="ach-title">${esc(a.title)}</div>
      <div class="ach-desc">${esc(a.desc)}</div>
      ${unlocked ? `<div class="ach-meta">${esc(a.tierLabel)} · +${a.pts} XP · ${fmtDate(a.unlockedAt)}</div>`
        : `<div class="pbar"><i style="width:${progress}%"></i></div><div class="ach-meta">${Math.min(a.value, a.target)} / ${a.target} · ${esc(a.tierLabel)}</div>`}
    </div>
  </div>`;
}

function achievementsPage() {
  const L = levelInfo();
  const filter = sessionStorage.getItem('achf') || 'todas';
  const s = store.stats();
  const list = L.list.filter((a) => (filter === 'todas' ? true : filter === 'desbloqueadas' ? a.unlockedAt : !a.unlockedAt && a.value > 0));
  const groups = GROUPS.map(([key, label]) => {
    const g = list.filter((a) => a.group === key).sort((a, b) => !!b.unlockedAt - !!a.unlockedAt || b.value / b.target - a.value / a.target);
    if (!g.length) return '';
    const got = L.list.filter((a) => a.group === key && a.unlockedAt).length;
    const all = L.list.filter((a) => a.group === key).length;
    return `<section><h3 class="sec">${esc(label)} <small>${got}/${all}</small></h3><div class="achs">${g.map(achCard).join('')}</div></section>`;
  }).join('');
  view.innerHTML = `<div class="page">
    <div class="level-card">
      <div class="lv-big">${L.level}</div>
      <div class="lv-info"><small>Nível</small><h2>${esc(L.title)}</h2>
        <div class="pbar big"><i style="width:${L.pct}%"></i></div>
        <p class="muted">${L.xp} XP · faltam ${L.nextXp - L.xp} para o nível ${L.level + 1}</p></div>
      <div class="lv-stats">
        <div><b>${s.pagesRead}</b><span>páginas</span></div>
        <div><b>${s.finished}</b><span>concluídos</span></div>
        <div><b>${L.unlockedCount}</b><span>conquistas</span></div>
        <div><b>${L.streak}</b><span>dias seguidos</span></div>
      </div>
    </div>
    <div class="tabs">${['todas', 'desbloqueadas', 'em andamento'].map((f) => `<a class="tab ${f === filter ? 'on' : ''}" data-f="${f}">${f[0].toUpperCase() + f.slice(1)}</a>`).join('')}</div>
    ${groups || empty('Nada aqui ainda', 'Comece a ler para destravar conquistas.')}
  </div>`;
  view.querySelectorAll('[data-f]').forEach((t) => { t.onclick = () => { sessionStorage.setItem('achf', t.dataset.f); achievementsPage(); }; });
}

// ---------------------------------------------------------------------------------------
// Ajustes e backup
async function settingsPage() {
  const est = await storageEstimate();
  const st = store.settings();
  view.innerHTML = `<div class="page">
    <h1>Ajustes</h1>
    <section class="panel">
      <h2>Leitura</h2>
      <label class="check"><input type="checkbox" id="s-double" ${st.doublePage ? 'checked' : ''}> Página dupla quando a tela estiver na horizontal</label>
      <label class="check"><input type="checkbox" id="s-meta" ${st.autoMeta ? 'checked' : ''}> Completar mangás e manhwas automaticamente pelo AniList ao adicionar</label>
    </section>
    <section class="panel">
      <h2>Comic Vine</h2>
      <p class="muted">Base de dados gigante de HQs americanas (Marvel, DC, Image, Dark Horse, IDW, Valiant, Boom, Dynamite). Com a sua chave, o "Reconhecer no catálogo" encontra séries que ficam de fora das wikis. <a href="https://comicvine.gamespot.com/api/" target="_blank" rel="noopener">Pegar chave grátis ↗</a></p>
      <input id="s-cv" type="text" placeholder="Cole a chave aqui" value="${esc(st.comicVineKey || '')}" autocomplete="off" spellcheck="false" style="font-family:monospace;max-width:520px">
    </section>
    <section class="panel">
      <h2>Backup e sincronização</h2>
      <p class="muted">A biblioteca fica guardada em cada aparelho. Para levar metadados, progresso e conquistas do computador para o iPhone (ou o contrário), exporte aqui e importe no outro. Arquivos locais não vão no backup; itens por link, Internet Archive e magnet funcionam direto.</p>
      <div class="actions"><button class="btn" id="exp">Exportar backup</button><label class="btn ghost">Importar backup<input type="file" id="imp" accept="application/json,.json" hidden></label></div>
    </section>
    <section class="panel">
      <h2>Armazenamento</h2>
      <p class="muted">${est ? `Usando ${fmtBytes(est.usage)} de ${fmtBytes(est.quota)} disponíveis neste navegador.` : 'Informação indisponível neste navegador.'}</p>
      <button class="btn danger" id="wipe">Apagar tudo deste aparelho</button>
    </section>
    <p class="muted small">Gibiteca · app pessoal, sem servidor. Os dados ficam no seu navegador.</p>
  </div>`;
  $('#s-double').onchange = (e) => store.saveSettings({ doublePage: e.target.checked });
  $('#s-meta').onchange = (e) => store.saveSettings({ autoMeta: e.target.checked });
  $('#s-cv').onchange = (e) => { store.saveSettings({ comicVineKey: e.target.value.trim() }); toast(e.target.value.trim() ? 'Chave do Comic Vine guardada.' : 'Chave do Comic Vine removida.'); };
  $('#exp').onclick = () => {
    const blob = new Blob([JSON.stringify(store.exportData())], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `gibiteca-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };
  $('#imp').onchange = async (e) => {
    try {
      await store.importData(JSON.parse(await e.target.files[0].text()));
      toast('Backup importado.');
    } catch (err) { toast(esc(err.message), { kind: 'err' }); }
  };
  $('#wipe').onclick = async () => {
    if (!confirm('Apagar biblioteca, progresso e conquistas deste aparelho?')) return;
    await store.wipe();
    toast('Tudo apagado.');
    location.hash = '#/';
  };
}

// ---------------------------------------------------------------------------------------
async function boot() {
  await store.init();
  requestPersistence();
  pruneCache();
  await checkAchievements({ silent: !store.ach().seeded });
  updateLevelChip();
  updateWantCount();
  window.addEventListener('hashchange', route);
  route();
  // Reescaneia a pasta vinculada (se houver) ao abrir — em silêncio.
  if (store.settings().cloudAutoScan !== false) {
    Cloud.getLinkedFolder().then((rec) => {
      if (!rec) return;
      // Só escaneia se já tem permissão sem precisar pedir — para não interromper o usuário.
      Cloud.folderPermission(rec.handle).then((p) => {
        if (p === 'granted') Cloud.scanLinkedFolder({ onProgress: () => {} }).catch(() => {});
      });
    }).catch(() => {});
  }
  if ('serviceWorker' in navigator && window.isSecureContext) {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
}
boot().catch((e) => { view.innerHTML = `<div class="page">${empty('Erro ao iniciar', esc(e.message))}</div>`; });
