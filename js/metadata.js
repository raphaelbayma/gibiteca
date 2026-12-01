// Extração e enriquecimento de metadados: nome do arquivo, ComicInfo.xml, catálogo e AniList.
import {
  PUBLISHER_ALIASES, UNIVERSE_BY_PUBLISHER, EUROPEAN, BRAZILIAN, HEROES, TEAMS, SAGAS, MANGA_SERIES,
  GENRE_PT, DEMOGRAPHIC_PT,
} from './catalog.js';

export const norm = (s) =>
  (s || '').toString().normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ').trim();

const uniq = (arr) => {
  const seen = new Set();
  return arr.filter((v) => {
    if (!v) return false;
    const k = norm(v);
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
};
const list = (s) => (s || '').split(/[,;]/).map((x) => x.trim()).filter(Boolean);
const hasWord = (hay, needle) => ` ${hay} `.includes(` ${needle} `);

export function parseFilename(fileName) {
  let base = fileName.replace(/^.*[\\/]/, '').replace(/\.[a-z0-9]{2,4}$/i, '').replace(/[_]+/g, ' ').replace(/\s+/g, ' ').trim();
  const out = { rawName: base };
  const ym = base.match(/\((\d{4})\)/) || base.match(/\b(19[3-9]\d|20[0-4]\d)\b/);
  if (ym) out.year = +ym[1];
  let clean = base.replace(/\([^)]*\)|\[[^\]]*\]|\{[^}]*\}/g, ' ').replace(/\s+/g, ' ').trim();
  if (ym && !base.includes(`(${ym[1]})`)) clean = clean.replace(ym[1], ' ').trim();

  const vm = clean.match(/\b(?:v|vol\.?|volume|tomo|t\.)\s*0*(\d{1,3})\b/i);
  if (vm) { out.volume = +vm[1]; clean = clean.replace(vm[0], ' '); }
  const cm = clean.match(/\b(?:ch|cap|chapter|cap[ií]tulo)\.?\s*0*(\d+(?:\.\d+)?)\b/i);
  if (cm) { out.chapter = +cm[1]; clean = clean.replace(cm[0], ' '); }
  clean = clean.replace(/\s+/g, ' ').trim();
  // "Batman 404", "Batman #404", "Whiz Comics no. 2", "Tico-Tico nº 5"
  const nm = clean.match(/(?:\s+(?:no\.?|n[º°o]\.?)\s*|#\s*|\s)0*(\d{1,4}(?:\.\d+)?)(?:\s*(?:of|de)\s*\d+)?\s*$/i);
  if (nm && nm.index > 0) { out.number = +nm[1]; clean = clean.slice(0, nm.index); }
  out.series = clean.replace(/[\s\-–:#.,]+$/, '').trim() || base;
  return out;
}

export function displayTitle(it) {
  if (it.customTitle) return it.customTitle;
  const parts = [it.series || it.title || 'Sem título'];
  if (it.volume != null && it.number == null) parts.push(`vol. ${it.volume}`);
  else if (it.number != null) parts.push(`#${it.number}`);
  if (it.volume != null && it.number != null) parts.push(`(vol. ${it.volume})`);
  if (it.chapter != null) parts.push(`cap. ${it.chapter}`);
  return parts.join(' ');
}

export function parseComicInfo(xml) {
  try {
    const doc = new DOMParser().parseFromString(xml, 'application/xml');
    const g = (tag) => doc.querySelector(tag)?.textContent?.trim() || '';
    const manga = g('Manga');
    return {
      series: g('Series') || undefined,
      number: g('Number') ? parseFloat(g('Number')) : undefined,
      volume: g('Volume') ? parseInt(g('Volume'), 10) : undefined,
      issueTitle: g('Title') || undefined,
      summary: g('Summary') || undefined,
      year: g('Year') ? parseInt(g('Year'), 10) : undefined,
      writers: list(g('Writer')),
      artists: uniq([...list(g('Penciller')), ...list(g('Inker')), ...list(g('Colorist'))]),
      publisher: g('Publisher') || g('Imprint') || undefined,
      genres: list(g('Genre')),
      characters: list(g('Characters')),
      teams: list(g('Teams')),
      storyArcs: list(g('StoryArc')),
      seriesGroup: list(g('SeriesGroup')),
      manga: manga.startsWith('Yes'),
      rtl: manga === 'YesAndRightToLeft',
      language: g('LanguageISO') || undefined,
    };
  } catch {
    return null;
  }
}

function canonicalPublisher(p) {
  if (!p) return p;
  return PUBLISHER_ALIASES[norm(p)] || p;
}

export function eraOf(year) {
  if (!year) return null;
  if (year < 1956) return 'Era de Ouro (até 1955)';
  if (year < 1970) return 'Era de Prata (1956–1969)';
  if (year < 1985) return 'Era de Bronze (1970–1984)';
  if (year < 2011) return 'Era Moderna (1985–2010)';
  return 'Era Atual (2011+)';
}
export const ERA_ORDER = ['Era de Ouro (até 1955)', 'Era de Prata (1956–1969)', 'Era de Bronze (1970–1984)', 'Era Moderna (1985–2010)', 'Era Atual (2011+)'];

/** Funde metadados novos sem apagar o que já existe (listas somam; campos só são preenchidos se vazios). */
export function merge(item, meta, { overwrite = false } = {}) {
  if (!meta) return item;
  for (const [k, v] of Object.entries(meta)) {
    if (v == null || v === '') continue;
    if (Array.isArray(v)) item[k] = uniq([...(item[k] || []), ...v]);
    else if (overwrite || item[k] == null || item[k] === '') item[k] = v;
  }
  return item;
}

export function sagaIssueKey(series, n) { return `${norm(series)}#${n}`; }

/** Nome vindo das wikis ("Spider-Man (Peter Parker)") → nome do catálogo ("Homem-Aranha") quando é um herói conhecido. */
export function canonicalCharacter(label) {
  const m = String(label).match(/^(.*?)\s*\(([^)]*)\)\s*$/);
  const names = m ? [m[1], m[2]] : [label];
  const h = HEROES.find((x) => names.some((n) => x.aliases.includes(norm(n))));
  return h ? h.name : label;
}

export function matchSagas(item) {
  const s = norm(item.series);
  const n = item.kind === 'Mangá' || item.kind === 'Manhwa/Webtoon' ? (item.volume ?? item.number) : (item.number ?? item.volume);
  if (!s || n == null) return [];
  return SAGAS.filter((saga) => {
    if (saga.years && item.year && (item.year < saga.years[0] - 1 || item.year > saga.years[1] + 1)) return false;
    return saga.parts.some((p) => p.series.includes(s) && n >= p.from && n <= p.to);
  });
}

/** Aplica o catálogo embutido: heróis, equipes, mangás, editoras, sagas e era. */
export function enrich(item) {
  const hay = norm(`${item.series || ''} ${item.issueTitle || ''} ${item.rawName || ''}`);
  const seriesN = norm(item.series);

  const manga = MANGA_SERIES.find((m) => m.aliases.some((a) => seriesN === a || seriesN.startsWith(`${a} `)));
  if (manga) {
    if (!item.kind) item.kind = manga.kind || 'Mangá';
    if (manga.name && norm(manga.name) !== seriesN && manga.aliases.includes(seriesN)) item.series = manga.name;
    merge(item, { publisher: manga.publisher, demographic: manga.demographic, characters: manga.characters, genres: manga.genres });
  }

  for (const h of HEROES) {
    if (h.aliases.some((a) => hasWord(hay, a))) {
      merge(item, { characters: [h.name], teams: h.teams });
      if (h.publisher) merge(item, { publisher: h.publisher });
    }
  }
  for (const t of TEAMS) {
    if (t.aliases.some((a) => hasWord(hay, a))) merge(item, { teams: [t.name], publisher: t.publisher });
  }

  item.publisher = canonicalPublisher(item.publisher);
  if (!item.kind) {
    if (item.mangaFlag) item.kind = 'Mangá';
    else if (EUROPEAN.has(item.publisher)) item.kind = 'BD europeia';
    else if (BRAZILIAN.has(item.publisher)) item.kind = 'Nacional';
    else item.kind = 'HQ';
  }
  if (!item.universe && UNIVERSE_BY_PUBLISHER[item.publisher]) item.universe = UNIVERSE_BY_PUBLISHER[item.publisher];
  if (!item.direction) item.direction = item.kind === 'Mangá' ? 'rtl' : item.kind === 'Manhwa/Webtoon' ? 'vertical' : 'ltr';

  const sagas = matchSagas(item);
  if (sagas.length) {
    merge(item, { sagas: sagas.filter((x) => x.type !== 'arco').map((x) => x.name), storyArcs: sagas.filter((x) => x.type === 'arco').map((x) => x.name) });
    for (const s of sagas) if (s.hero) merge(item, { characters: [s.hero] });
  }
  item.era = item.kind === 'HQ' || item.kind === 'Nacional' || item.kind === 'BD europeia' ? eraOf(item.year) : null;
  item.title = displayTitle(item);
  return item;
}

// --- AniList (mangás, manhwas) ---------------------------------------------------------
const ANILIST_Q = `query($s:String){Media(search:$s,type:MANGA){id siteUrl title{romaji english} countryOfOrigin startDate{year}
 genres tags{name category rank} coverImage{large} description(asHtml:false)
 staff(perPage:8){edges{role node{name{full}}}}
 characters(perPage:8,sort:[ROLE,RELEVANCE]){edges{role node{name{full}}}}}}`;
const anilistCache = new Map();

export async function anilistLookup(series) {
  const key = norm(series);
  if (anilistCache.has(key)) return anilistCache.get(key);
  const p = (async () => {
    const res = await fetch('https://graphql.anilist.co', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ query: ANILIST_Q, variables: { s: series } }),
    });
    if (!res.ok) throw new Error(`AniList respondeu ${res.status}`);
    const m = (await res.json())?.data?.Media;
    if (!m) return null;
    const demo = (m.tags || []).find((t) => t.category === 'Demographic');
    const staff = m.staff?.edges || [];
    return {
      anilistId: m.id,
      anilistUrl: m.siteUrl,
      matchedTitle: m.title.english || m.title.romaji,
      kind: m.countryOfOrigin === 'JP' ? 'Mangá' : 'Manhwa/Webtoon',
      demographic: demo ? DEMOGRAPHIC_PT[demo.name] || demo.name : undefined,
      genres: (m.genres || []).map((g) => GENRE_PT[g] || g),
      writers: staff.filter((e) => /story/i.test(e.role)).map((e) => e.node.name.full),
      artists: staff.filter((e) => /art/i.test(e.role)).map((e) => e.node.name.full),
      characters: (m.characters?.edges || []).filter((e) => e.role === 'MAIN').map((e) => e.node.name.full).slice(0, 6),
      summary: (m.description || '').replace(/<[^>]+>/g, '').slice(0, 1200) || undefined,
      seriesCover: m.coverImage?.large,
      seriesYear: m.startDate?.year,
    };
  })();
  anilistCache.set(key, p);
  try { return await p; } catch (e) { anilistCache.delete(key); throw e; }
}

export function applyAnilist(item, a) {
  if (!a) return item;
  const { kind, matchedTitle, seriesYear, ...rest } = a;
  // AniList às vezes inverte nome/sobrenome: descarta quem já existe com as mesmas palavras.
  const known = (item.characters || []).map((c) => new Set(norm(c).split(' ')));
  rest.characters = (rest.characters || []).filter((c) => {
    const words = norm(c).split(' ');
    return !known.some((k) => words.every((w) => k.has(w)));
  });
  item.kind = kind;
  item.direction = kind === 'Mangá' ? 'rtl' : 'vertical';
  merge(item, rest);
  if (!item.year && seriesYear) item.year = seriesYear;
  return enrich(item);
}

export function expectedIssues(saga) {
  const out = [];
  for (const p of saga.parts) for (let n = p.from; n <= p.to; n++) out.push({ series: p.series[0], label: p.series[0], n });
  return out;
}

export { SAGAS };
