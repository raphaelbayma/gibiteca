// Catálogo além da estante: lançamentos, busca e navegação.
// Fontes abertas, sem chave e com CORS liberado:
//   - Marvel Database e DC Database (wikis Fandom, MediaWiki): edições por data de lançamento.
//   - AniList (GraphQL): mangás, manhwas e manhuas.
//   - Open Library: volumes, encadernados e graphic novels publicados.
// Respostas ficam em cache no IndexedDB para abrir rápido e funcionar sem rede.
import { db } from './db.js';
import { norm } from './metadata.js';

const HOUR = 36e5;
const DAY = 24 * HOUR;
const pad = (n) => String(n).padStart(2, '0');
// Hash curto e estável para chaves de cache feitas de listas longas.
const hash = (s) => { let h = 5381; for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0; return (h >>> 0).toString(36) + s.length.toString(36); };

// ---------------------------------------------------------------------------------------
// Datas
export const isoDate = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const todayISO = () => isoDate(new Date());
export const MONTHS_EN = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** Aceita "2026-11-25", "November 25, 2026", "Nov 25, 2026", "25 November 2026", "November 2026" e "2026". */
export function parseLooseDate(s) {
  s = String(s || '').trim();
  if (!s) return null;
  let m = s.match(/^(\d{4})-(\d{2})(?:-(\d{2}))?/);
  if (m) return m[3] ? { iso: `${m[1]}-${m[2]}-${m[3]}`, year: +m[1], prec: 'day' } : { iso: `${m[1]}-${m[2]}-01`, year: +m[1], prec: 'month' };
  const mon = (name) => MONTHS_EN.findIndex((x) => x.toLowerCase().startsWith(name.toLowerCase().slice(0, 3)));
  m = s.match(/^([A-Za-z]{3,})\.?\s+(\d{1,2}),?\s+(\d{4})/);
  if (m && mon(m[1]) >= 0) return { iso: `${m[3]}-${pad(mon(m[1]) + 1)}-${pad(+m[2])}`, year: +m[3], prec: 'day' };
  m = s.match(/^(\d{1,2})\s+([A-Za-z]{3,})\.?,?\s+(\d{4})/);
  if (m && mon(m[2]) >= 0) return { iso: `${m[3]}-${pad(mon(m[2]) + 1)}-${pad(+m[1])}`, year: +m[3], prec: 'day' };
  m = s.match(/^([A-Za-z]{3,})\.?,?\s+(\d{4})/);
  if (m && mon(m[1]) >= 0) return { iso: `${m[2]}-${pad(mon(m[1]) + 1)}-01`, year: +m[2], prec: 'month' };
  m = s.match(/\b(1[89]\d\d|20\d\d)\b/);
  if (m) return { iso: `${m[1]}-01-01`, year: +m[1], prec: 'year' };
  return null;
}

/** Semana ISO (segunda a domingo), a mesma numeração das categorias "Week NN, AAAA" da Marvel Database. */
export function isoWeek(d = new Date()) {
  const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  const day = t.getUTCDay() || 7;
  t.setUTCDate(t.getUTCDate() + 4 - day);
  const year = t.getUTCFullYear();
  return { year, week: Math.ceil(((t - Date.UTC(year, 0, 1)) / DAY + 1) / 7) };
}
export function weekStart({ year, week }) {
  const jan4 = new Date(Date.UTC(year, 0, 4));
  const mon = new Date(jan4);
  mon.setUTCDate(jan4.getUTCDate() - (jan4.getUTCDay() || 7) + 1 + (week - 1) * 7);
  return new Date(mon.getUTCFullYear(), mon.getUTCMonth(), mon.getUTCDate());
}
export const weekDays = (wk) => Array.from({ length: 7 }, (_, i) => { const d = weekStart(wk); d.setDate(d.getDate() + i); return d; });
export const weekKey = (wk) => `${wk.year}-W${pad(wk.week)}`;
export function parseWeekKey(k) { const m = /^(\d{4})-W(\d{1,2})$/.exec(k || ''); return m ? { year: +m[1], week: +m[2] } : null; }
export function shiftWeek(wk, n) { const d = weekStart(wk); d.setDate(d.getDate() + 7 * n); return isoWeek(d); }
export const sameWeek = (a, b) => a.year === b.year && a.week === b.week;

// ---------------------------------------------------------------------------------------
// Rede e cache
const MEM = new Map();
const PENDING = new Map();

/** Cache em memória + IndexedDB. Sem rede, devolve a última versão guardada (mesmo vencida). */
export async function cached(key, ttl, fn) {
  const now = Date.now();
  const hit = MEM.get(key);
  if (hit && now - hit.t < ttl) return hit.v;
  if (PENDING.has(key)) return PENDING.get(key);
  const p = (async () => {
    let rec = hit || await db.get('meta', `c:${key}`).catch(() => null);
    if (rec && now - rec.t < ttl) { MEM.set(key, rec); return rec.v; }
    try {
      const v = await fn();
      rec = { key: `c:${key}`, t: Date.now(), v };
      MEM.set(key, rec);
      db.put('meta', rec).catch(() => {});
      return v;
    } catch (e) {
      if (rec) return rec.v;
      throw e;
    }
  })();
  PENDING.set(key, p);
  try { return await p; } finally { PENDING.delete(key); }
}

/** Evita que o cache cresça sem limite: acima de 400 respostas guardadas, começa do zero. */
export async function pruneCache() {
  try {
    const keys = (await db.keys('meta')).filter((k) => String(k).startsWith('c:'));
    if (keys.length > 400) await Promise.all(keys.map((k) => db.del('meta', k)));
  } catch { /* sem IndexedDB: ignora */ }
}

async function getJSON(url, opts = {}, timeout = 25000) {
  const host = new URL(url).hostname;
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeout);
  try {
    const res = await fetch(url, { ...opts, signal: ctl.signal });
    if (res.status === 429) throw new Error(`${host} pediu uma pausa (limite de consultas). Tente de novo em um minuto.`);
    if (!res.ok) throw new Error(`${host} respondeu ${res.status}.`);
    return await res.json();
  } catch (e) {
    if (e.name === 'AbortError') throw new Error(`${host} demorou demais para responder.`);
    if (e instanceof TypeError) throw new Error(`Sem conexão com ${host}.`);
    throw e;
  } finally {
    clearTimeout(timer);
  }
}

export async function pool(list, n, fn) {
  const out = [];
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, list.length) }, async () => {
    while (i < list.length) { const k = i++; out[k] = await fn(list[k], k).catch(() => null); }
  }));
  return out;
}

// ---------------------------------------------------------------------------------------
// Wikis Marvel e DC (MediaWiki)
export const WIKIS = {
  marvel: { name: 'Marvel', label: 'Marvel Database', host: 'https://marvel.fandom.com', publisher: 'Marvel Comics' },
  dc: { name: 'DC', label: 'DC Database', host: 'https://dc.fandom.com', publisher: 'DC Comics' },
};
export const wikiUrl = (src, title) => `${WIKIS[src].host}/wiki/${encodeURIComponent(title.replace(/ /g, '_')).replace(/%2F/g, '/')}`;

async function mw(src, params) {
  const u = new URL(`${WIKIS[src].host}/api.php`);
  for (const [k, v] of Object.entries({ ...params, format: 'json', formatversion: '2', origin: '*' })) {
    if (v != null && v !== '') u.searchParams.set(k, v);
  }
  const d = await getJSON(u.toString());
  if (d.error) throw new Error(`${WIKIS[src].label}: ${d.error.info || d.error.code}`);
  return d;
}

/** Consulta com "continue" juntando as páginas (e as listas de cada página). */
async function mwPages(src, params, max = 1500) {
  const byKey = new Map();
  let cont = {};
  for (let round = 0; round < 15; round++) {
    const d = await mw(src, { ...params, ...cont });
    for (const p of d.query?.pages || []) {
      const k = p.title;
      const cur = byKey.get(k);
      if (!cur) { byKey.set(k, p); continue; }
      for (const [f, v] of Object.entries(p)) {
        if (Array.isArray(v)) cur[f] = [...(cur[f] || []), ...v];
        else if (cur[f] == null) cur[f] = v;
      }
    }
    if (!d.continue || byKey.size >= max) break;
    cont = d.continue;
  }
  return [...byKey.values()];
}

/** "Amazing Spider-Man Vol 7 1004" → série "Amazing Spider-Man Vol 7", nome "Amazing Spider-Man", número "1004". */
export function parseWikiTitle(title) {
  let m = title.match(/^(.*?) Vol (\d+) ([^\s:]+)(?::\s*(.+))?$/);
  if (m) return { series: `${m[1]} Vol ${m[2]}`, seriesName: m[1], vol: +m[2], number: m[3], sub: m[4] || '' };
  m = title.match(/^(.*?) Vol (\d+)$/);
  if (m) return { series: title, seriesName: m[1], vol: +m[2], number: null, isSeries: true };
  return { series: null, seriesName: title.replace(/\s*\(Collected\)$/, ''), number: null };
}

const COLLECTION_RE = /\b(TPB|HC|GN|Omnibus|Epic Collection|Masterworks|Compendium|Collection|Treasury|Library|Deluxe|Absolute Edition)\b|\(Collected\)/i;

function displayWiki(t, collection) {
  if (!t.number) return t.seriesName;
  return collection ? `${t.seriesName} vol. ${t.number}${t.sub ? `: ${t.sub}` : ''}` : `${t.seriesName} #${t.number}${t.sub ? `: ${t.sub}` : ''}`;
}

export const wikiDisplay = (title) => displayWiki(parseWikiTitle(title), COLLECTION_RE.test(title));

/** Entrada mínima a partir só do título (listas de série, buscas, aparições). */
function wikiEntry(src, title, extra = {}) {
  const t = parseWikiTitle(title);
  const collection = COLLECTION_RE.test(title);
  return {
    key: `${src}:${title}`, src, id: title, title: displayWiki(t, collection),
    series: t.series, seriesName: t.seriesName, vol: t.vol, number: t.number,
    publisher: WIKIS[src].publisher, kind: collection ? 'Encadernado' : t.number ? 'Edição' : 'Graphic novel',
    coverFile: `${title}.jpg`, ...extra,
  };
}

// --- leitura do wikitexto
const stripComments = (s) => s.replace(/<!--[\s\S]*?-->/g, '');
function field(c, name) {
  const m = c.match(new RegExp(`\\n\\|\\s*${name}\\s*=([^\\n]*)`));
  return m ? cleanInline(m[1]) : '';
}
function block(c, name) {
  const m = c.match(new RegExp(`\\n\\|\\s*${name}\\s*=([\\s\\S]*?)(?=\\n\\|\\s*[A-Za-z][\\w -]*?\\s*=|\\n\\}\\}|$)`));
  return m ? m[1] : '';
}
function cleanInline(s) {
  return stripComments(s).replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/g, '$2').replace(/\[\[([^\]]+)\]\]/g, '$1')
    .replace(/\{\{[^{}]*\}\}/g, '').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
}
const KEEP_TPL = /^(a|apn|g|1st|1stfull|mentioned|voice|flashonly|recaponly|chronology|mention|cl|w|minor|sic|possesses|flashback|cameo)$/i;
export function wikiToText(s) {
  s = stripComments(s).replace(/<ref[^>]*\/>/g, '').replace(/<ref[\s\S]*?<\/ref>/g, '')
    .replace(/\[\[(?:File|Image):[^\]]*\]\]/gi, '')
    .replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/g, '$2').replace(/\[\[([^\]]+)\]\]/g, '$1')
    .replace(/\[https?:\/\/\S+\s([^\]]+)\]/g, '$1');
  for (let i = 0; i < 5 && /\{\{/.test(s); i++) {
    s = s.replace(/\{\{([^{}|]+)\|([^{}|=]+)(?:\|[^{}]*)?\}\}/g, (all, name, arg) => (KEEP_TPL.test(name.trim()) ? arg : ''))
      .replace(/\{\{[^{}]*\}\}/g, '');
  }
  return s.replace(/'''?/g, '').replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'")
    .replace(/^[*#:]+\s*/gm, '').replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
}
function credits(c, role) {
  const out = [];
  for (const m of c.matchAll(new RegExp(`\\n\\|\\s*${role}\\d*(?:_\\d+)?\\s*=([^\\n]*)`, 'g'))) {
    const v = cleanInline(m[1]);
    if (v && !/^(uncredited|n\/a|-)$/i.test(v) && !out.includes(v)) out.push(v);
  }
  return out;
}
function appearing(c) {
  const groups = { featured: [], supporting: [], villains: [], other: [] };
  const seen = new Set();
  let cur = null;
  for (const line of block(c, 'Appearing1').split('\n')) {
    const h = line.match(/^'''([^']+?):?'''/);
    if (h) {
      const t = h[1].toLowerCase();
      cur = t.startsWith('featured') ? 'featured' : t.startsWith('supporting') ? 'supporting' : /antagonist|villain/.test(t) ? 'villains' : 'other';
      continue;
    }
    if (!cur || !line.trim().startsWith('*')) continue;
    if (cur !== 'featured' && /\{\{(Mentioned|Mention|Voice|FlashOnly|RecapOnly|Picture|Corpse|Illusion|Dream|Vision|Behind the Scenes)/i.test(line)) continue;
    const l = line.match(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/);
    if (!l || seen.has(l[1])) continue;
    seen.add(l[1]);
    groups[cur].push({ page: l[1].trim(), name: (l[2] || l[1]).replace(/\s*\((Earth|Prime Earth|New Earth)[^)]*\)\s*$/i, '').trim() });
  }
  return groups;
}

function issueFromContent(src, title, content, releaseDate) {
  const c = `\n${content}`;
  const e = wikiEntry(src, title);
  const mode = field(c, 'Mode');
  if (/^(tpb|hc)/i.test(mode)) { e.kind = 'Encadernado'; e.title = displayWiki(parseWikiTitle(title), true); }
  const img = field(c, 'Image1') || field(c, 'Image');
  if (img) e.coverFile = img.replace(/^(File|Image):/i, '');
  const rd = releaseDate || parseLooseDate(field(c, 'ReleaseDate'))?.iso || null;
  e.date = rd;
  e.year = rd ? +rd.slice(0, 4) : +field(c, 'Year') || null;
  const pub = field(c, 'Publisher');
  if (pub) e.imprint = pub;
  e.writers = credits(c, 'Writer');
  return e;
}

/** Converte nome de arquivo para a forma que a wiki devolve (espaços, primeira letra maiúscula). */
const fileKey = (f) => f.replace(/_/g, ' ').trim().replace(/^./, (x) => x.toUpperCase());

async function wikiCovers(src, files, width = 320) {
  const out = new Map();
  const list = [...new Set(files.filter(Boolean).map(fileKey))];
  for (let i = 0; i < list.length; i += 50) {
    const chunk = list.slice(i, i + 50);
    const d = await mw(src, { action: 'query', titles: chunk.map((f) => `File:${f}`).join('|'), prop: 'imageinfo', iiprop: 'url', iiurlwidth: width, redirects: 1 });
    const back = new Map((d.query?.redirects || []).map((r) => [r.to, r.from]));
    for (const p of d.query?.pages || []) {
      const ii = p.imageinfo?.[0];
      const url = ii?.thumburl || ii?.url;
      if (!url) continue;
      out.set(p.title.replace(/^File:/, ''), url);
      if (back.has(p.title)) out.set(back.get(p.title).replace(/^File:/, ''), url);
    }
  }
  return out;
}

/** Preenche "cover" nas entradas; se a capa principal faltar, tenta a imagem de destaque da página. */
async function withCovers(src, entries, width = 320) {
  if (!entries.length) return entries;
  const map = await wikiCovers(src, entries.map((e) => e.coverFile), width).catch(() => new Map());
  const missing = [];
  for (const e of entries) {
    e.cover = map.get(fileKey(e.coverFile || '')) || e.cover || null;
    if (!e.cover) missing.push(e);
  }
  for (let i = 0; i < missing.length; i += 50) {
    const chunk = missing.slice(i, i + 50);
    const d = await mw(src, { action: 'query', titles: chunk.map((e) => e.id).join('|'), prop: 'pageimages', piprop: 'thumbnail', pithumbsize: width }).catch(() => null);
    const thumbs = new Map((d?.query?.pages || []).map((p) => [p.title, p.thumbnail?.source]));
    for (const e of chunk) e.cover = thumbs.get(e.id) || null;
  }
  for (const e of entries) delete e.coverFile;
  return entries;
}

async function wikiContent(src, titles) {
  const out = new Map();
  for (let i = 0; i < titles.length; i += 50) {
    const pages = await mwPages(src, { action: 'query', titles: titles.slice(i, i + 50).join('|'), prop: 'revisions', rvprop: 'content', rvslots: 'main' });
    for (const p of pages) out.set(p.title, p.revisions?.[0]?.slots?.main?.content || '');
  }
  return out;
}

// Marvel: categoria semanal "Week 48, 2026" + data exata no campo ReleaseDate.
async function marvelWeek(wk) {
  const pages = await mwPages('marvel', {
    action: 'query', generator: 'categorymembers', gcmtitle: `Category:Week ${pad(wk.week)}, ${wk.year}`,
    gcmlimit: 50, gcmnamespace: 0, prop: 'revisions', rvprop: 'content', rvslots: 'main',
  });
  return pages.map((p) => {
    const c = p.revisions?.[0]?.slots?.main?.content || '';
    return /Comic Template/i.test(c) ? issueFromContent('marvel', p.title, c) : null;
  }).filter(Boolean);
}

// DC: categorias diárias "November 25, 2026 (Publication)"; filtradas a partir da categoria do mês.
const dcDayCat = (d) => `Category:${MONTHS_EN[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()} (Publication)`;
const dcMonthCat = (d) => `Category:${d.getFullYear()}, ${MONTHS_EN[d.getMonth()]} (Publication)`;
async function dcWeek(wk) {
  const days = weekDays(wk);
  const byDay = new Map(days.map((d) => [dcDayCat(d), isoDate(d)]));
  const found = new Map();
  for (const month of new Set(days.map(dcMonthCat))) {
    const pages = await mwPages('dc', {
      action: 'query', generator: 'categorymembers', gcmtitle: month, gcmlimit: 500, gcmnamespace: 0,
      prop: 'categories', clcategories: [...byDay.keys()].join('|'), cllimit: 'max',
    });
    for (const p of pages) for (const c of p.categories || []) if (byDay.has(c.title)) found.set(p.title, byDay.get(c.title));
  }
  if (!found.size) return [];
  const content = await wikiContent('dc', [...found.keys()]);
  return [...found.entries()].map(([t, date]) => issueFromContent('dc', t, content.get(t) || '', date));
}

/** Lançamentos de uma semana (Marvel + DC), só os que já saíram até hoje. */
export async function weekReleases(wk, srcs = ['marvel', 'dc']) {
  const today = todayISO();
  const end = isoDate(weekDays(wk)[6]);
  const old = (Date.parse(today) - Date.parse(end)) / DAY > 10;
  const results = await Promise.all(srcs.map((src) => cached(`wk2:${src}:${weekKey(wk)}`, old ? 7 * DAY : 2 * HOUR, async () => {
    const list = src === 'marvel' ? await marvelWeek(wk) : await dcWeek(wk);
    return withCovers(src, list);
  }).then((items) => ({ src, items })).catch((e) => ({ src, items: [], error: e.message }))));
  const all = results.flatMap((r) => r.items);
  const sorter = (a, b) => (b.date || '').localeCompare(a.date || '') || a.title.localeCompare(b.title, 'en', { numeric: true });
  return {
    items: all.filter((i) => !i.date || i.date <= today).sort(sorter),
    upcoming: all.filter((i) => i.date && i.date > today).length,
    errors: results.filter((r) => r.error).map((r) => `${WIKIS[r.src].label}: ${r.error}`),
  };
}

/** Semana atual + anterior: o que saiu de mais recente até hoje. */
export async function recentComics() {
  const now = isoWeek();
  const [a, b] = await Promise.all([weekReleases(now), weekReleases(shiftWeek(now, -1))]);
  return { items: [...a.items, ...b.items], errors: [...new Set([...a.errors, ...b.errors])] };
}

// --- datas de lançamento por categorias (personagens, autores, séries da DC)
function dateCategories(src) {
  const now = new Date();
  const cats = new Map();
  if (src === 'marvel') {
    for (let k = -30; k <= 4; k++) {
      const d = new Date(now.getFullYear(), now.getMonth() + k, 1);
      cats.set(`Category:Comics Released in ${MONTHS_EN[d.getMonth()]}, ${d.getFullYear()}`, { month: `${d.getFullYear()}-${pad(d.getMonth() + 1)}` });
    }
    for (let k = 0; k <= 6; k++) {
      const wk = shiftWeek(isoWeek(now), k);
      const wed = weekStart(wk);
      wed.setDate(wed.getDate() + 2);
      cats.set(`Category:Week ${pad(wk.week)}, ${wk.year}`, { day: isoDate(wed) });
    }
  } else {
    for (let k = -24; k <= 3; k++) {
      const d = new Date(now.getFullYear(), now.getMonth() + k, 1);
      cats.set(dcMonthCat(d), { month: `${d.getFullYear()}-${pad(d.getMonth() + 1)}` });
    }
    for (let k = -14; k <= 21 && cats.size < 50; k++) {
      const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + k);
      cats.set(dcDayCat(d), { day: isoDate(d) });
    }
  }
  return cats;
}

/** Data (ou mês) de lançamento de várias páginas de uma vez. */
async function wikiDates(src, titles) {
  const cats = dateCategories(src);
  const out = new Map();
  for (let i = 0; i < titles.length; i += 50) {
    const pages = await mwPages(src, { action: 'query', titles: titles.slice(i, i + 50).join('|'), prop: 'categories', clcategories: [...cats.keys()].join('|'), cllimit: 'max' });
    for (const p of pages) {
      let day = null;
      let month = null;
      for (const c of p.categories || []) {
        const v = cats.get(c.title);
        if (v?.day && (!day || v.day > day)) day = v.day;
        if (v?.month && (!month || v.month > month)) month = v.month;
      }
      if (day || month) out.set(p.title, day ? { date: day, prec: 'day' } : { date: `${month}-01`, prec: 'month' });
    }
  }
  return out;
}
const releasedByNow = (d) => {
  if (!d) return true;
  const today = todayISO();
  return d.prec === 'month' ? d.date.slice(0, 7) <= today.slice(0, 7) : d.date <= today;
};

// --- séries
const numVal = (n) => { const v = parseFloat(String(n).replace(/[^\d.]/g, '')); return Number.isFinite(v) ? v : 1e9; };

export async function wikiSeries(src, series) {
  return cached(`ser:${src}:${series}`, 6 * HOUR, async () => {
    const members = [];
    let cont = {};
    for (let i = 0; i < 6; i++) {
      const d = await mw(src, { action: 'query', list: 'categorymembers', cmtitle: `Category:${series}`, cmlimit: 500, cmnamespace: 0, cmprop: 'title|sortkeyprefix', ...cont });
      members.push(...(d.query?.categorymembers || []));
      if (!d.continue) break;
      cont = d.continue;
    }
    const items = members.map((m) => {
      const dm = src === 'marvel' && (m.sortkeyprefix || '').match(/\s(\d{4})(\d{2})(\d{2})\s/);
      const date = dm && dm[1] !== '0000' ? `${dm[1]}-${dm[2]}-${dm[3]}` : null;
      return wikiEntry(src, m.title, { date, year: date ? +date.slice(0, 4) : null });
    }).filter((e) => e.number != null);
    items.sort(src === 'marvel'
      ? (a, b) => (a.date || '').localeCompare(b.date || '') || numVal(a.number) - numVal(b.number)
      : (a, b) => numVal(a.number) - numVal(b.number) || a.id.localeCompare(b.id));
    // DC não traz a data na ordenação: consulta as edições mais novas.
    if (src === 'dc' && items.length) {
      const top = items.slice(-8);
      const dates = await wikiDates('dc', top.map((e) => e.id)).catch(() => new Map());
      for (const e of top) {
        const d = dates.get(e.id);
        if (d) { e.date = d.date; e.datePrec = d.prec; e.year = +d.date.slice(0, 4); }
      }
    }
    return items;
  });
}

export async function seriesCovers(src, entries) {
  const key = `sercov:${src}:${hash(entries.map((e) => e.id).join('|'))}`;
  const covers = await cached(key, 3 * DAY, async () => {
    const copy = entries.map((e) => ({ id: e.id, coverFile: `${e.id}.jpg` }));
    await withCovers(src, copy);
    return Object.fromEntries(copy.map((e) => [e.id, e.cover]));
  }).catch(() => ({}));
  for (const e of entries) e.cover = covers[e.id] || e.cover || null;
  return entries;
}

// --- página de uma edição
export async function wikiIssue(src, title) {
  return cached(`iss:${src}:${title}`, 12 * HOUR, async () => {
    const pages = await mwPages(src, { action: 'query', titles: title, redirects: 1, prop: 'revisions|categories', rvprop: 'content', rvslots: 'main', cllimit: 'max' });
    const p = pages[0];
    if (!p || p.missing) throw new Error('Esta página não existe na wiki.');
    const content = p.revisions?.[0]?.slots?.main?.content || '';
    const c = `\n${content}`;
    let dcDate = null;
    if (src === 'dc') {
      for (const cat of p.categories || []) {
        const m = cat.title.match(/^Category:(\w+ \d{1,2}, \d{4}) \(Publication\)$/);
        if (m) dcDate = parseLooseDate(m[1])?.iso || dcDate;
      }
    }
    const e = issueFromContent(src, p.title, content, dcDate);
    const cats = (p.categories || []).map((x) => x.title.replace(/^Category:/, ''));
    const stories = [];
    for (const m of c.matchAll(/\n\|\s*StoryTitle(\d+)\s*=([^\n]*)/g)) { const v = cleanInline(m[2]); if (v) stories.push(v); }
    let synopsis = wikiToText(block(c, 'Synopsis1'));
    if (!synopsis) synopsis = wikiToText(block(c, 'Solicit') || block(c, 'Synopsis'));
    // Data de capa: Marvel usa o nome do mês em inglês, DC usa o número.
    const cm = field(c, 'Month');
    const coverYear = +field(c, 'Year') || null;
    const mi = /^\d+$/.test(cm) ? +cm - 1 : MONTHS_EN.findIndex((x) => x.toLowerCase() === cm.toLowerCase());
    const variants = (c.match(/\n\|\s*Image\d+_?Text\s*=\s*\S/g) || []).length;
    const big = await wikiCovers(src, [e.coverFile], 640).catch(() => new Map());
    const full = {
      ...e,
      cover: big.get(fileKey(e.coverFile)) || null,
      stories, synopsis: synopsis.slice(0, 2400),
      writers: credits(c, 'Writer'),
      pencilers: credits(c, 'Penciler'),
      inkers: credits(c, 'Inker'),
      colorists: credits(c, 'Colorist'),
      letterers: credits(c, 'Letterer'),
      editors: credits(c, 'Editor'),
      coverArtists: credits(c, 'CoverArtist'),
      appearing: appearing(c),
      pages: +field(c, 'Pages') || null,
      price: field(c, 'OriginalPrice') || null,
      rating: field(c, 'Rating') || null,
      coverDate: coverYear && mi >= 0 && mi < 12 ? `${coverYear}-${pad(mi + 1)}-01` : null,
      variants,
      isCollection: e.kind === 'Encadernado' || cats.includes('Trade Paperbacks') || cats.includes('Hardcovers'),
      url: wikiUrl(src, p.title),
    };
    if (!full.cover) await withCovers(src, [full], 640);
    return full;
  });
}

// --- personagem, autor ou qualquer categoria: itens mais recentes até hoje
export async function wikiCategory(src, cat, cont = null) {
  const d = await cached(`cat:${src}:${cat}:${JSON.stringify(cont)}`, 6 * HOUR, () => mw(src, {
    action: 'query', list: 'categorymembers', cmtitle: `Category:${cat}`, cmlimit: 60, cmnamespace: 0,
    cmsort: 'timestamp', cmdir: 'desc', cmprop: 'title', ...(cont || {}),
  }));
  const titles = (d.query?.categorymembers || []).map((m) => m.title).filter((t) => / Vol \d+ \S/.test(t));
  const items = await cached(`catd:${src}:${hash(titles.join('|'))}`, 6 * HOUR, async () => {
    const dates = await wikiDates(src, titles).catch(() => new Map());
    const list = titles.map((t) => {
      const dt = dates.get(t);
      return wikiEntry(src, t, dt ? { date: dt.date, datePrec: dt.prec, year: +dt.date.slice(0, 4), released: releasedByNow(dt) } : { released: true });
    });
    return withCovers(src, list);
  });
  return {
    items: items.filter((e) => e.released).sort((a, b) => (b.date || '').localeCompare(a.date || '')),
    upcoming: items.filter((e) => !e.released).length,
    cont: d.continue || null,
  };
}

// --- busca nas wikis
export async function wikiSearch(src, q) {
  return cached(`ws:${src}:${norm(q)}`, 6 * HOUR, async () => {
    const d = await mw(src, { action: 'query', list: 'search', srsearch: q, srlimit: 50, srnamespace: 0, srprop: '' });
    const titles = (d.query?.search || []).map((r) => r.title);
    const series = [];
    const issues = [];
    for (const t of titles) {
      const p = parseWikiTitle(t);
      if (p.isSeries) series.push(wikiEntry(src, t, { kind: 'Série', title: `${p.seriesName} (vol. ${p.vol})`, coverFile: `${t} 1.jpg`, isSeries: true }));
      else if (p.number) issues.push(wikiEntry(src, t));
    }
    await withCovers(src, [...series.slice(0, 12), ...issues.slice(0, 24)]);
    return { series: series.slice(0, 12), issues: issues.slice(0, 24) };
  });
}

// ---------------------------------------------------------------------------------------
// AniList: mangás, manhwas, manhuas
const AL = 'https://graphql.anilist.co';
async function al(query, variables) {
  const d = await getJSON(AL, {
    method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ query, variables }),
  });
  if (d.errors?.length) throw new Error(`AniList: ${d.errors[0].message}`);
  return d.data;
}
export const KIND_BY_COUNTRY = { JP: 'Mangá', KR: 'Manhwa', CN: 'Manhua', TW: 'Manhua' };
export const STATUS_PT = { RELEASING: 'Em publicação', FINISHED: 'Concluído', HIATUS: 'Em hiato', CANCELLED: 'Cancelado', NOT_YET_RELEASED: 'Em breve' };
export const MANGA_ORDERS = {
  estreias: ['Estreias recentes', 'START_DATE_DESC'],
  alta: ['Em alta agora', 'TRENDING_DESC'],
  populares: ['Mais populares', 'POPULARITY_DESC'],
  nota: ['Mais bem avaliados', 'SCORE_DESC'],
};
export const AL_GENRES = ['Action', 'Adventure', 'Comedy', 'Drama', 'Ecchi', 'Fantasy', 'Horror', 'Mahou Shoujo', 'Mecha', 'Music', 'Mystery', 'Psychological', 'Romance', 'Sci-Fi', 'Slice of Life', 'Sports', 'Supernatural', 'Thriller'];
const AL_CARD = 'id title{romaji english} coverImage{large color} startDate{year month day} status format countryOfOrigin genres averageScore popularity chapters volumes';

const fuzzyToday = () => +todayISO().replace(/-/g, '');

function alDate(d) {
  if (!d?.year) return null;
  return { iso: `${d.year}-${pad(d.month || 1)}-${pad(d.day || 1)}`, prec: d.day ? 'day' : d.month ? 'month' : 'year' };
}
function alEntry(m) {
  const dt = alDate(m.startDate);
  return {
    key: `anilist:${m.id}`, src: 'anilist', id: String(m.id), title: m.title?.english || m.title?.romaji || 'Sem título',
    alt: [m.title?.romaji, m.title?.english].filter(Boolean),
    cover: m.coverImage?.large || null, color: m.coverImage?.color || null,
    date: dt?.iso || null, datePrec: dt?.prec, year: m.startDate?.year || null,
    kind: KIND_BY_COUNTRY[m.countryOfOrigin] || 'Mangá', status: m.status, genres: m.genres || [],
    score: m.averageScore, chapters: m.chapters, volumes: m.volumes,
  };
}

/** Lista do AniList com filtros. Sempre limitada ao que estreou até hoje. */
export async function mangaList(f = {}, page = 1) {
  const decl = ['$page:Int'];
  const vars = { page };
  const args = ['type:MANGA', 'isAdult:false', 'format_in:[MANGA,ONE_SHOT]'];
  const add = (name, type, val, arg) => {
    if (val == null || val === '' || Number.isNaN(val)) return;
    decl.push(`$${name}:${type}`);
    vars[name] = val;
    args.push(`${arg}:$${name}`);
  };
  const order = MANGA_ORDERS[f.o] ? f.o : 'estreias';
  const sort = f.q ? 'SEARCH_MATCH' : MANGA_ORDERS[order][1];
  add('lt', 'FuzzyDateInt', Math.min(fuzzyToday() + 1, f.ate ? (+f.ate + 1) * 10000 : Infinity), 'startDate_lesser');
  add('gt', 'FuzzyDateInt', f.de ? +f.de * 10000 : (order === 'estreias' && !f.q ? 10000000 : null), 'startDate_greater');
  add('country', 'CountryCode', f.pais || null, 'countryOfOrigin');
  add('genre', 'String', f.g || null, 'genre');
  add('status', 'MediaStatus', f.st || null, 'status');
  add('search', 'String', f.q || null, 'search');
  add('pop', 'Int', !f.todos && !f.q && order === 'estreias' ? 150 : null, 'popularity_greater');
  const query = `query(${decl.join(',')}){Page(page:$page,perPage:30){pageInfo{hasNextPage} media(${args.join(',')},sort:[${sort}]){${AL_CARD}}}}`;
  return cached(`al:${JSON.stringify(vars)}:${sort}`, 3 * HOUR, async () => {
    const d = await al(query, vars);
    return { items: (d.Page?.media || []).map(alEntry), more: !!d.Page?.pageInfo?.hasNextPage };
  });
}

export async function mangaByIds(ids) {
  if (!ids.length) return [];
  return cached(`alids:${ids.join(',')}`, 6 * HOUR, async () => {
    const d = await al(`query($ids:[Int]){Page(perPage:50){media(id_in:$ids,type:MANGA){${AL_CARD}}}}`, { ids: ids.map(Number) });
    return (d.Page?.media || []).map(alEntry);
  });
}

export async function mangaDetail(id) {
  return cached(`ald:${id}`, 12 * HOUR, async () => {
    const d = await al(`query($id:Int){Media(id:$id,type:MANGA){${AL_CARD} siteUrl title{romaji english native} synonyms
      coverImage{extraLarge large color} bannerImage description(asHtml:false) endDate{year month day}
      tags{name rank isMediaSpoiler category}
      staff(perPage:8){edges{role node{name{full}}}}
      characters(perPage:8,sort:[ROLE,RELEVANCE]){edges{role node{name{full}}}}
      externalLinks{site url type language}
      relations{edges{relationType node{${AL_CARD} type}}}
      recommendations(perPage:14,sort:[RATING_DESC]){nodes{mediaRecommendation{${AL_CARD} type}}}}}`, { id: +id });
    const m = d.Media;
    if (!m) throw new Error('Obra não encontrada no AniList.');
    const base = alEntry(m);
    const desc = m.description ? new DOMParser().parseFromString(m.description.replace(/<br\s*\/?>/gi, '\n'), 'text/html').body.textContent : '';
    const staff = m.staff?.edges || [];
    const demo = (m.tags || []).find((t) => t.category === 'Demographic');
    return {
      ...base,
      cover: m.coverImage?.extraLarge || base.cover,
      native: m.title?.native, romaji: m.title?.romaji, banner: m.bannerImage, url: m.siteUrl,
      synopsis: desc.trim().slice(0, 2400),
      endDate: alDate(m.endDate)?.iso || null,
      format: m.format,
      demographic: demo?.name || null,
      tags: (m.tags || []).filter((t) => !t.isMediaSpoiler && t.rank >= 60 && t.category !== 'Demographic').slice(0, 8).map((t) => t.name),
      writers: staff.filter((e) => /story/i.test(e.role)).map((e) => e.node.name.full),
      artists: staff.filter((e) => /art/i.test(e.role)).map((e) => e.node.name.full),
      characters: (m.characters?.edges || []).filter((e) => e.role === 'MAIN').map((e) => e.node.name.full),
      links: (m.externalLinks || []).filter((l) => l.type !== 'SOCIAL').map((l) => ({ site: l.site, url: l.url, type: l.type, language: l.language })),
      relations: (m.relations?.edges || []).filter((e) => e.node?.type === 'MANGA').map((e) => ({ ...alEntry(e.node), relation: e.relationType })),
      recommendations: (m.recommendations?.nodes || []).map((n) => n.mediaRecommendation).filter((x) => x && x.type === 'MANGA').map(alEntry),
    };
  });
}

// ---------------------------------------------------------------------------------------
// Open Library: volumes, encadernados e graphic novels publicados
export const OL_SUBJECTS = {
  todos: ['Quadrinhos, mangás e graphic novels', '"graphic novels" OR comics OR "comic books, strips, etc" OR manga OR mangá OR quadrinhos OR "histórias em quadrinhos"'],
  graphic: ['Graphic novels', '"graphic novels"'],
  manga: ['Mangá', 'manga OR mangá'],
  hq: ['HQs e tiras', 'comics OR "comic books, strips, etc" OR quadrinhos OR "histórias em quadrinhos"'],
};
export const OL_LANGS = { eng: 'Inglês', por: 'Português', spa: 'Espanhol', fre: 'Francês', todas: 'Todos os idiomas' };
const OL_FIELDS = 'key,title,author_name,first_publish_year,publisher,cover_i,language,edition_count,editions,editions.key,editions.title,editions.publish_date,editions.cover_i,editions.language,editions.publisher';

function olEntry(d) {
  const ed = d.editions?.docs?.[0] || {};
  const dt = parseLooseDate(ed.publish_date?.[0]);
  const coverId = ed.cover_i || d.cover_i;
  return {
    key: `ol:${d.key.replace('/works/', '')}`, src: 'ol', id: d.key.replace('/works/', ''), edition: ed.key ? ed.key.replace('/books/', '') : null,
    title: ed.title || d.title, origTitle: d.title, cover: coverId ? `https://covers.openlibrary.org/b/id/${coverId}-M.jpg` : null,
    date: dt?.iso || null, datePrec: dt?.prec, year: dt?.year || d.first_publish_year || null,
    authors: (d.author_name || []).slice(0, 3), publisher: (ed.publisher || d.publisher || [])[0] || null,
    lang: (ed.language || d.language || [])[0] || null, kind: 'Livro',
  };
}

export async function olList(f = {}, page = 1) {
  const cy = new Date().getFullYear();
  const parts = [];
  if (f.q) parts.push(`(${f.q})`);
  parts.push(`subject:(${(OL_SUBJECTS[f.a] || OL_SUBJECTS.todos)[1]})`);
  const lang = f.l || 'eng';
  if (lang !== 'todas') parts.push(`language:${lang}`);
  const from = f.de ? +f.de : f.q ? null : cy - 1;
  const to = Math.min(f.ate ? +f.ate : cy, cy);
  parts.push(`first_publish_year:[${from || '*'} TO ${to}]`);
  const params = new URLSearchParams({ q: parts.join(' '), page: String(page), limit: '30', fields: OL_FIELDS });
  if (!f.q) params.set('sort', 'new');
  return cached(`ol:${params}`, 12 * HOUR, async () => {
    const d = await getJSON(`https://openlibrary.org/search.json?${params}`);
    const today = todayISO();
    const items = (d.docs || []).map(olEntry).filter((e) => !e.date || e.date <= today);
    if (!f.q) items.sort((a, b) => (b.date || `${b.year || 0}`).localeCompare(a.date || `${a.year || 0}`));
    return { items, total: d.numFound || 0, more: page * 30 < (d.numFound || 0) };
  });
}

export async function olWork(id, editionId) {
  return cached(`olw:${id}:${editionId || ''}`, DAY, async () => {
    const [w, eds, s] = await Promise.all([
      getJSON(`https://openlibrary.org/works/${id}.json`),
      getJSON(`https://openlibrary.org/works/${id}/editions.json?limit=20`).catch(() => ({ entries: [] })),
      getJSON(`https://openlibrary.org/search.json?q=key:/works/${id}&fields=${OL_FIELDS}`).catch(() => ({ docs: [] })),
    ]);
    const base = s.docs?.[0] ? olEntry(s.docs[0]) : { key: `ol:${id}`, src: 'ol', id, title: w.title, kind: 'Livro' };
    const editions = (eds.entries || []).map((e) => ({
      id: e.key?.replace('/books/', ''), title: e.title, publisher: (e.publishers || [])[0] || null,
      date: parseLooseDate(e.publish_date)?.iso || null, dateLabel: e.publish_date || '',
      lang: (e.languages || []).map((l) => l.key.replace('/languages/', ''))[0] || null,
      isbn: (e.isbn_13 || e.isbn_10 || [])[0] || null, pages: e.number_of_pages || null,
      cover: e.covers?.[0] > 0 ? `https://covers.openlibrary.org/b/id/${e.covers[0]}-L.jpg` : null,
    })).sort((a, b) => (b.date || '').localeCompare(a.date || ''));
    const ed = editions.find((e) => e.id === editionId) || editions.find((e) => e.id === base.edition) || null;
    const desc = typeof w.description === 'string' ? w.description : w.description?.value || '';
    const workCover = (w.covers || []).find((c) => c > 0);
    return {
      ...base,
      title: ed?.title || base.title || w.title,
      origTitle: w.title,
      cover: ed?.cover || (workCover ? `https://covers.openlibrary.org/b/id/${workCover}-L.jpg` : base.cover?.replace('-M.jpg', '-L.jpg') || null),
      date: ed?.date || base.date, publisher: ed?.publisher || base.publisher, lang: ed?.lang || base.lang,
      isbn: ed?.isbn || null, pages: ed?.pages || null,
      synopsis: desc.replace(/\r/g, '').replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').slice(0, 2400),
      subjects: (w.subjects || []).slice(0, 10),
      editions: editions.slice(0, 12),
      url: `https://openlibrary.org/works/${id}`,
    };
  });
}

// ---------------------------------------------------------------------------------------
// Séries que você acompanha: último lançamento e próximo anunciado.
export async function followUpdates(follows) {
  const series = follows.filter((f) => f.type === 'serie' && WIKIS[f.src]);
  const today = todayISO();
  const res = await pool(series, 3, async (f) => {
    const list = await wikiSeries(f.src, f.id);
    const dated = list.filter((e) => e.date);
    const released = dated.filter((e) => e.date <= today).sort((a, b) => b.date.localeCompare(a.date));
    const next = dated.filter((e) => e.date > today).sort((a, b) => a.date.localeCompare(b.date))[0] || null;
    const latest = released[0] || null;
    return latest ? { ...latest, followKey: f.key, next: next ? { title: next.title, date: next.date } : null } : null;
  });
  const out = res.filter(Boolean);
  for (const src of Object.keys(WIKIS)) {
    const mine = out.filter((e) => e.src === src && !e.cover);
    if (mine.length) await seriesCovers(src, mine);
  }
  return out.sort((a, b) => (b.date || '').localeCompare(a.date || ''));
}

// Para "Tenho o arquivo": metadados do catálogo no formato dos itens da estante.
export function toItemMeta(w) {
  if (w.src === 'anilist') {
    return {
      series: w.title, kind: w.kind === 'Mangá' ? 'Mangá' : 'Manhwa/Webtoon', writers: w.writers, artists: w.artists,
      characters: w.characters, genres: w.genres, summary: w.synopsis || undefined, anilistId: +w.id, anilistUrl: w.url,
      seriesYear: w.year,
    };
  }
  if (w.src === 'ol') {
    return { series: w.title, writers: w.authors, publisher: w.publisher || undefined, year: w.year || undefined, summary: w.synopsis || undefined, releaseDate: w.date || undefined };
  }
  const chars = [...(w.appearing?.featured || []), ...(w.appearing?.supporting || [])].map((c) => c.name).slice(0, 8);
  const num = parseFloat(w.number);
  return {
    series: w.seriesName, number: !w.isCollection && Number.isFinite(num) ? num : undefined,
    volume: w.isCollection && Number.isFinite(num) ? num : undefined,
    // Ano de capa, como em nomes de arquivo e ComicInfo; a data de lançamento fica em releaseDate.
    year: (w.coverDate ? +w.coverDate.slice(0, 4) : null) || w.year || undefined,
    publisher: w.imprint && !/^DC /.test(w.imprint) ? w.imprint : w.publisher,
    issueTitle: w.stories?.[0] || undefined, summary: w.synopsis || undefined,
    writers: w.writers, artists: [...new Set([...(w.pencilers || []), ...(w.inkers || [])])], characters: chars,
    releaseDate: w.date || undefined, kind: 'HQ',
  };
}

// ---------------------------------------------------------------------------------------
// Reconhecimento: de "Batman 404 (1987).cbz" para a página "Batman Vol 1 404" da wiki.
const SMALL_WORDS = new Set(['a', 'an', 'and', 'of', 'the', 'in', 'on', 'vs', 'vs.', 'to', 'for', 'at', 'by', 'or', 'with']);
function titleCaseWiki(s) {
  return s.toLowerCase().split(' ').map((w, i) => (i && SMALL_WORDS.has(w) ? w
    : w.split('-').map((p) => (p ? p[0].toUpperCase() + p.slice(1) : p)).join('-'))).join(' ');
}
function seriesVariants(series) {
  const base = series.replace(/[|#<>[\]{}_]/g, ' ').replace(/\s+/g, ' ').trim();
  if (!base) return [];
  const out = new Set([base, titleCaseWiki(base)]);
  for (const v of [...out]) out.add(/^the /i.test(v) ? v.replace(/^the /i, '') : `The ${v}`);
  return [...out].slice(0, 6);
}

/** Procura a edição nas wikis testando "Série Vol N número" (segue redirecionamentos). */
export async function wikiFind(series, number, { vol = null, publisher = '' } = {}) {
  const n = String(number).replace(/\.0+$/, '');
  const srcs = /marvel/i.test(publisher || '') ? ['marvel'] : /^dc\b|dc comics|vertigo/i.test(publisher || '') ? ['dc'] : ['marvel', 'dc'];
  const vols = vol ? [vol] : [1, 2, 3, 4, 5, 6, 7, 8];
  const titles = [];
  for (const v of seriesVariants(series)) for (const k of vols) titles.push(`${v} Vol ${k} ${n}`);
  const found = [];
  for (const src of srcs) {
    const pages = await cached(`find:${src}:${hash(titles.join('|'))}`, 7 * DAY, async () => {
      const ps = await mwPages(src, { action: 'query', titles: titles.slice(0, 50).join('|'), redirects: 1, prop: 'revisions', rvprop: 'content', rvslots: 'main' });
      return ps.filter((p) => !p.missing && !p.invalid && p.revisions).map((p) => {
        const c = `\n${p.revisions[0].slots.main.content}`;
        return { title: p.title, coverYear: +field(c, 'Year') || null, date: parseLooseDate(field(c, 'ReleaseDate'))?.iso || null, comic: /Comic Template/i.test(c) };
      });
    });
    for (const p of pages) {
      if (!p.comic) continue;
      found.push({ src, id: p.title, coverYear: p.coverYear, date: p.date, label: `${wikiDisplay(p.title)} · ${WIKIS[src].name}${p.coverYear ? ` · capa ${p.coverYear}` : ''}` });
    }
  }
  return found;
}

/** Escolhe a candidata. Com ano no arquivo, desempata pela data de capa; sem certeza, pergunta. */
export function pickCandidate(cands, year) {
  const seen = new Set();
  const list = cands.filter((c) => { const k = `${c.src}:${c.id}`; if (seen.has(k)) return false; seen.add(k); return true; });
  if (!list.length) return { status: 'none' };
  if (year) {
    const scored = list.map((c) => ({ c, d: Math.abs((c.coverYear || +(c.date || '').slice(0, 4) || 9999) - year) })).sort((a, b) => a.d - b.d);
    const [a, b] = scored;
    if ((a.d <= 1 && (!b || b.d > a.d)) || (!b && a.d <= 3)) return { status: 'ok', best: a.c, cands: list };
    return { status: 'ambiguous', cands: scored.map((x) => x.c) };
  }
  return list.length === 1 ? { status: 'ok', best: list[0], cands: list } : { status: 'ambiguous', cands: list };
}

// ---------------------------------------------------------------------------------------
// Grátis e livres: quadrinhos do Wikimedia Commons, que só aceita domínio público e licenças livres.
const COMMONS = 'https://commons.wikimedia.org/w/api.php';
const yearCats = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => `${a + i}_comic_books`).join('|');
export const FREE_DECADES = [1900, 1910, 1920, 1930, 1940, 1950, 1960, 1970, 1980, 1990, 2000, 2010, 2020];
export const FREE_ORDERS = { rel: ['Mais relevantes', 'relevance'], novos: ['Chegaram por último', 'create_timestamp_desc'] };
const COMICS_WORDS = '(comics OR "comic book" OR "comic strip" OR quadrinhos OR "bande dessinée" OR historieta OR fumetti OR manga)';
const stripHtml = (h) => (h ? new DOMParser().parseFromString(String(h), 'text/html').body.textContent.replace(/\s+/g, ' ').trim() : '');
const HIDE_CATS = /^(PD|CC|GFDL|Files|Featured|Media|Images|Pages|Uploaded|Self-published|License|Valued|Quality|Scans|Extracted|With |Text|Documents|PDF)/i;

function commonsEntry(p) {
  const ii = p.imageinfo?.[0] || {};
  const em = ii.extmetadata || {};
  const val = (k) => stripHtml(em[k]?.value);
  const cats = (p.categories || []).map((c) => c.title.replace(/^Category:/, ''));
  const yc = cats.map((c) => c.match(/^(\d{4}) comic (books|strips)$/)).find(Boolean);
  const dt = parseLooseDate(val('DateTimeOriginal'));
  const artist = val('Artist');
  return {
    key: `commons:${p.title}`, src: 'commons', id: p.title, title: p.title.replace(/^File:/, '').replace(/\.pdf$/i, ''),
    cover: ii.thumburl || null, fileUrl: (ii.url || '').split('?')[0], size: ii.size || null,
    license: val('LicenseShortName') || 'Licença livre', year: yc ? +yc[1] : dt?.year || null,
    date: dt?.prec === 'day' ? dt.iso : null, datePrec: dt?.prec,
    authors: artist && !/^unknown/i.test(artist) ? [artist.slice(0, 120)] : [], kind: 'Grátis',
    cats: cats.filter((c) => !HIDE_CATS.test(c) && !/comic (books|strips)$/.test(c)).slice(0, 12),
  };
}

async function commonsQuery(params) {
  const u = new URL(COMMONS);
  for (const [k, v] of Object.entries({ ...params, format: 'json', formatversion: '2', origin: '*' })) if (v != null && v !== '') u.searchParams.set(k, v);
  const d = await getJSON(u.toString());
  if (d.error) throw new Error(`Wikimedia Commons: ${d.error.info || d.error.code}`);
  return d;
}

/** Lista do Commons. Sem busca, mostra o acervo curado pelas categorias de quadrinhos por ano. */
export async function freeComics(f = {}, page = 1) {
  const cy = new Date().getFullYear();
  const dec = FREE_DECADES.includes(+f.dec) ? +f.dec : null;
  const decCats = dec ? `incategory:${yearCats(dec, Math.min(dec + 9, cy))}` : '';
  const q = f.q
    ? `filemime:application/pdf ${f.q} ${decCats || `AND ${COMICS_WORDS}`}`
    // O Commons aceita até 100 categorias por busca: 1905–1999 + 3 temáticas. Décadas recentes vêm pelo filtro.
    : `filemime:application/pdf ${decCats || `incategory:${yearCats(1905, 1999)}|Public_domain_comics|O_Tico-Tico|Comic_strips`}`;
  const sort = FREE_ORDERS[f.ord]?.[1] || 'relevance';
  return cached(`free:${hash(q)}:${sort}:${page}`, 12 * HOUR, async () => {
    const d = await commonsQuery({
      action: 'query', generator: 'search', gsrsearch: q, gsrnamespace: 6, gsrlimit: 30, gsroffset: (page - 1) * 30, gsrsort: sort,
      prop: 'imageinfo|categories', clshow: '!hidden', cllimit: 'max', iiprop: 'url|size|extmetadata', iiurlwidth: 320,
      iiextmetadatafilter: 'LicenseShortName|DateTimeOriginal|Artist',
    });
    const pages = (d.query?.pages || []).sort((a, b) => (a.index || 0) - (b.index || 0));
    return { items: pages.filter((p) => /\.pdf$/i.test(p.title)).map(commonsEntry), more: !!d.continue };
  });
}

export async function commonsFile(title) {
  return cached(`cf:${title}`, DAY, async () => {
    const d = await commonsQuery({
      action: 'query', titles: title, prop: 'imageinfo|categories', clshow: '!hidden', cllimit: 'max',
      iiprop: 'url|size|extmetadata', iiurlwidth: 640, iiextmetadatafilter: 'LicenseShortName|DateTimeOriginal|Artist|ImageDescription|Credit|LicenseUrl',
    });
    const p = d.query?.pages?.[0];
    if (!p || p.missing) throw new Error('Arquivo não encontrado no Wikimedia Commons.');
    const e = commonsEntry(p);
    const em = p.imageinfo?.[0]?.extmetadata || {};
    return {
      ...e,
      synopsis: stripHtml(em.ImageDescription?.value).slice(0, 2000),
      credit: stripHtml(em.Credit?.value).slice(0, 200),
      licenseUrl: em.LicenseUrl?.value || null,
      url: `https://commons.wikimedia.org/wiki/${encodeURIComponent(p.title.replace(/ /g, '_'))}`,
    };
  });
}
