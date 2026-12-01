// Fontes extras: Libby/OverDrive (biblioteca pública), xkcd (webcomic grátis),
// Kodansha US (lançamentos e prévias) e Comic Vine (metadados avançados, chave do usuário).
import { store } from './store.js';
import { cached, pool } from './discover.js';

const DAY = 864e5;
const HOUR = 36e5;

// ---------------------------------------------------------------------------------------
// Libby / OverDrive: cartão de biblioteca pública (empréstimo digital legal)
const THUNDER = 'https://thunder.api.overdrive.com/v2';

async function thunder(path, params = {}) {
  const u = new URL(THUNDER + path);
  for (const [k, v] of Object.entries(params)) if (v != null && v !== '') u.searchParams.set(k, v);
  const res = await fetch(u);
  if (!res.ok) throw new Error(`Libby respondeu ${res.status}`);
  return res.json();
}

/** Busca bibliotecas por cidade/estado/país. */
export async function librarySearch(q) {
  if (!q?.trim()) return [];
  return cached(`lib:${q}`, DAY, async () => {
    const d = await thunder('/libraries', { query: q.trim() });
    return (d.items || []).map((l) => ({
      key: l.preferredKey, name: l.name, kind: l.type,
      country: l.contactAddresses?.[0]?.country || '',
      url: l.visitorUrl || `https://libbyapp.com/library/${l.preferredKey}`,
    }));
  });
}

export async function libraryInfo(key) {
  return cached(`libinfo:${key}`, 7 * DAY, () => thunder(`/libraries/${encodeURIComponent(key)}`));
}

const isComic = (i) => (i.subjects || []).some((s) => /comic|graphic novel|manga/i.test(s.name));

export async function librarySearchComics(libKey, q, page = 1) {
  const params = { maxItems: 50, page, format: 'ebook-overdrive', query: (q || '').trim() };
  return cached(`libs:${libKey}:${q}:${page}`, HOUR, async () => {
    const d = await thunder(`/libraries/${encodeURIComponent(libKey)}/media`, params);
    const items = (d.items || []).filter(isComic).map(libbyEntry.bind(null, libKey));
    return { items, total: d.totalItems || items.length };
  });
}

/** Lista de novidades. O OverDrive aceita subject em algumas bibliotecas e recusa em outras,
 *  então fazemos uma busca ampla e filtramos no cliente. */
export async function libraryNew(libKey, kind = 'comics') {
  const query = kind === 'manga' ? 'manga' : 'graphic novel';
  return cached(`libn:${libKey}:${kind}`, 6 * HOUR, async () => {
    const d = await thunder(`/libraries/${encodeURIComponent(libKey)}/media`, { maxItems: 50, query, format: 'ebook-overdrive', sortBy: 'newlyadded' });
    return (d.items || []).filter(isComic).map(libbyEntry.bind(null, libKey));
  });
}

function libbyEntry(libKey, m) {
  const img = m.covers?.cover150Wide || m.covers?.cover300Wide || m.covers?.cover510Wide;
  return {
    key: `libby:${libKey}:${m.id}`, src: 'libby', id: String(m.id), libKey,
    title: m.title, cover: img?.href || null,
    authors: (m.creators || []).filter((c) => c.role === 'Author').map((c) => c.name),
    year: m.publishDateText ? +m.publishDateText.slice(-4) : null,
    publisher: m.publisher?.name || null, kind: 'Empréstimo',
    available: !!m.availability?.isAvailable,
    url: `https://libbyapp.com/library/${libKey}/search/title/${m.id}`,
  };
}

// ---------------------------------------------------------------------------------------
// xkcd (Creative Commons BY-NC 2.5)
// O xkcd.com não libera CORS; passamos pelo espelho allorigins.win. Se o proxy estiver fora,
// a leitura falha, mas as capas (imgs.xkcd.com libera CORS) continuam servindo nos links.
const XKCD = 'https://xkcd.com';
const PROXY = 'https://api.allorigins.win/raw?url=';

async function xkcdFetch(path) {
  // allorigins /get traz um envelope com o status real do upstream (mais robusto que /raw).
  const url = `${XKCD}${path}`;
  const res = await fetch(`https://api.allorigins.win/get?url=${encodeURIComponent(url)}`);
  if (!res.ok) throw new Error(`O xkcd não libera leitura direta pelo navegador e o espelho respondeu ${res.status}.`);
  const d = await res.json();
  if (!d?.contents || d.status?.http_code !== 200) throw new Error('O espelho do xkcd está instável agora. Tente de novo em alguns segundos.');
  return JSON.parse(d.contents);
}

export async function xkcdLatest() {
  return cached('xkcd:latest', HOUR, async () => xkcdEntry(await xkcdFetch('/info.0.json')));
}

export async function xkcdByNum(num) {
  return cached(`xkcd:${num}`, 7 * DAY, async () => xkcdEntry(await xkcdFetch(`/${num}/info.0.json`)));
}

export async function xkcdRecent(n = 24) {
  const latest = await xkcdLatest();
  const ids = Array.from({ length: n }, (_, i) => latest.number - i);
  const list = await pool(ids, 3, (id) => xkcdByNum(id).catch(() => null));
  return list.filter(Boolean);
}

function xkcdEntry(d) {
  return {
    key: `xkcd:${d.num}`, src: 'xkcd', id: String(d.num), number: d.num,
    title: `#${d.num} ${d.safe_title}`,
    seriesName: 'xkcd', series: 'xkcd',
    cover: d.img, date: `${d.year}-${d.month.padStart(2, '0')}-${d.day.padStart(2, '0')}`,
    year: +d.year, alt: d.alt, transcript: d.transcript || '',
    url: `${XKCD}/${d.num}/`, kind: 'Webcomic', license: 'CC BY-NC 2.5',
    authors: ['Randall Munroe'],
  };
}

// ---------------------------------------------------------------------------------------
// Kodansha US: lançamentos e prévias (editora, não biblioteca de leitura)
export async function kodanshaReleases() {
  return cached('kdn:posts', 6 * HOUR, async () => {
    const r = await fetch('https://kodansha.us/wp-json/wp/v2/posts?per_page=15&_fields=id,title,excerpt,link,date,featured_media');
    if (!r.ok) throw new Error(`Kodansha respondeu ${r.status}`);
    const posts = await r.json();
    const mediaIds = posts.map((p) => p.featured_media).filter(Boolean);
    const media = mediaIds.length
      ? await fetch(`https://kodansha.us/wp-json/wp/v2/media?include=${mediaIds.join(',')}&_fields=id,source_url,media_details`).then((r) => r.ok ? r.json() : [])
      : [];
    const covers = new Map(media.map((m) => [m.id, m.media_details?.sizes?.medium?.source_url || m.source_url]));
    return posts.map((p) => ({
      key: `kdn:${p.id}`, src: 'kodansha', id: String(p.id),
      title: stripHtml(p.title.rendered), excerpt: stripHtml(p.excerpt.rendered).slice(0, 200),
      cover: covers.get(p.featured_media) || null, date: p.date.slice(0, 10), year: +p.date.slice(0, 4),
      url: p.link, publisher: 'Kodansha USA', kind: 'Notícia',
    }));
  });
}
const stripHtml = (s) => new DOMParser().parseFromString(String(s || ''), 'text/html').body.textContent.trim();

// ---------------------------------------------------------------------------------------
// Comic Vine: catálogo gigante (Image, Dark Horse, IDW, Valiant, Boom, Dynamite).
// Como é restrito, o usuário fornece a chave dele em Ajustes (gratuita no site do Comic Vine).
// Chamada via JSONP (o CV não libera CORS, mas serve JSONP com callback).
const CV_HOST = 'https://comicvine.gamespot.com/api';

export const cvKey = () => store.settings().comicVineKey?.trim() || '';
export const cvEnabled = () => !!cvKey();

let jsonpSeq = 0;
function jsonp(url, timeout = 20000) {
  return new Promise((resolve, reject) => {
    const cb = `cvcb_${Date.now()}_${jsonpSeq++}`;
    const sep = url.includes('?') ? '&' : '?';
    const script = document.createElement('script');
    const timer = setTimeout(() => {
      cleanup();
      reject(new Error('Comic Vine demorou demais para responder.'));
    }, timeout);
    const cleanup = () => { delete window[cb]; script.remove(); clearTimeout(timer); };
    window[cb] = (data) => { cleanup(); resolve(data); };
    script.onerror = () => { cleanup(); reject(new Error('Falha ao contactar o Comic Vine.')); };
    script.src = `${url}${sep}format=jsonp&json_callback=${cb}`;
    document.head.appendChild(script);
  });
}

async function cvCall(path, params = {}) {
  if (!cvEnabled()) throw new Error('Cole uma chave do Comic Vine em Ajustes antes.');
  const u = new URL(`${CV_HOST}${path}`);
  u.searchParams.set('api_key', cvKey());
  for (const [k, v] of Object.entries(params)) if (v != null && v !== '') u.searchParams.set(k, v);
  const d = await jsonp(u.toString());
  if (d.status_code && d.status_code !== 1) throw new Error(`Comic Vine: ${d.error || d.status_code}`);
  return d;
}

export async function cvSearchIssues(q) {
  if (!cvEnabled()) return { items: [], disabled: true };
  return cached(`cvs:${q}`, 6 * HOUR, async () => {
    const d = await cvCall('/search/', { query: q, resources: 'issue', limit: 25, field_list: 'id,name,issue_number,cover_date,image,volume,site_detail_url' });
    return {
      items: (d.results || []).map((r) => ({
        key: `cv:issue:${r.id}`, src: 'cv', id: String(r.id), subType: 'issue',
        title: `${r.volume?.name || ''} #${r.issue_number || ''}${r.name ? `: ${r.name}` : ''}`,
        seriesName: r.volume?.name, number: r.issue_number,
        cover: r.image?.medium_url || null, year: r.cover_date ? +r.cover_date.slice(0, 4) : null,
        date: r.cover_date || null, url: r.site_detail_url, kind: 'Edição',
      })),
    };
  });
}

export async function cvSearchSeries(q) {
  if (!cvEnabled()) return { items: [], disabled: true };
  return cached(`cvsv:${q}`, 6 * HOUR, async () => {
    const d = await cvCall('/search/', { query: q, resources: 'volume', limit: 15, field_list: 'id,name,start_year,publisher,count_of_issues,image,site_detail_url' });
    return {
      items: (d.results || []).map((r) => ({
        key: `cv:volume:${r.id}`, src: 'cv', id: String(r.id), subType: 'volume',
        title: `${r.name} (${r.start_year || '?'})`,
        seriesName: r.name, cover: r.image?.medium_url || null, year: r.start_year ? +r.start_year : null,
        publisher: r.publisher?.name || null, count: r.count_of_issues || null,
        url: r.site_detail_url, kind: 'Série',
      })),
    };
  });
}

export async function cvIssueDetail(id) {
  return cached(`cvi:${id}`, DAY, async () => {
    const d = await cvCall(`/issue/4000-${id}/`, { field_list: 'id,name,issue_number,cover_date,store_date,description,image,volume,person_credits,character_credits,team_credits,location_credits,story_arc_credits,site_detail_url' });
    const r = d.results || {};
    return {
      key: `cv:issue:${id}`, src: 'cv', id: String(id),
      title: `${r.volume?.name || ''} #${r.issue_number || ''}${r.name ? `: ${r.name}` : ''}`,
      seriesName: r.volume?.name, number: r.issue_number,
      cover: r.image?.super_url || r.image?.medium_url || null,
      date: r.store_date || r.cover_date || null,
      year: (r.store_date || r.cover_date || '').slice(0, 4) ? +(r.store_date || r.cover_date).slice(0, 4) : null,
      synopsis: stripHtml(r.description).slice(0, 2000),
      writers: (r.person_credits || []).filter((p) => /writer/i.test(p.role)).map((p) => p.name),
      artists: (r.person_credits || []).filter((p) => /artist|penciler|inker/i.test(p.role)).map((p) => p.name),
      characters: (r.character_credits || []).slice(0, 10).map((c) => c.name),
      teams: (r.team_credits || []).map((t) => t.name),
      storyArcs: (r.story_arc_credits || []).map((s) => s.name),
      publisher: null, // precisa de outro call; o volume detail traz
      url: r.site_detail_url, kind: 'Edição',
    };
  });
}

export function cvToItemMeta(w) {
  return {
    series: w.seriesName, number: w.number ? parseFloat(w.number) : undefined,
    publisher: w.publisher || undefined, year: w.year || undefined,
    summary: w.synopsis || undefined, releaseDate: w.date || undefined,
    writers: w.writers || [], artists: w.artists || [],
    characters: w.characters || [], teams: w.teams || [], storyArcs: w.storyArcs || [],
    kind: 'HQ',
  };
}
