// Fontes: arquivos do aparelho, links diretos, torrent/magnet e Internet Archive.
import { db } from './db.js';
import { store, uid } from './store.js';
import { openBook, makeThumb, loadScript } from './formats.js';
import { parseFilename, parseComicInfo, merge, enrich, anilistLookup, applyAnilist } from './metadata.js';

const COMIC_EXT = /\.(cbz|cbr|cb7|zip|rar|7z|pdf|jpe?g|png|webp)$/i;
const WEBTORRENT = 'https://cdn.jsdelivr.net/npm/webtorrent@1.9.7/webtorrent.min.js';
const TRACKERS = ['wss://tracker.openwebtorrent.com', 'wss://tracker.webtorrent.dev', 'wss://tracker.files.fm:7073/announce'];

// Cache em memória do último arquivo aberto (evita baixar de novo ao reabrir).
const session = new Map();
function remember(id, blob) {
  session.set(id, blob);
  while (session.size > 2) session.delete(session.keys().next().value);
}

// --- Leitura do conteúdo ---------------------------------------------------------------
// Links colados do Internet Archive (/download/ ou /details/…/arquivo) viram /cors/.
export function corsFriendly(url) {
  return url.replace(/^https?:\/\/(www\.)?archive\.org\/download\//i, 'https://archive.org/cors/');
}

export async function fetchBlob(url, onProgress) {
  url = corsFriendly(url);
  let res;
  try {
    res = await fetch(url);
  } catch {
    throw new Error('O servidor deste link não permite leitura direta pelo navegador (bloqueio CORS) ou está fora do ar.');
  }
  if (!res.ok) throw new Error(`O servidor respondeu ${res.status}.`);
  const total = +res.headers.get('content-length') || 0;
  if (!res.body?.getReader) return res.blob();
  const reader = res.body.getReader();
  const chunks = [];
  let got = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    got += value.length;
    onProgress?.(got, total);
  }
  return new Blob(chunks, { type: res.headers.get('content-type') || '' });
}

let wtClient;
async function torrentClient() {
  await loadScript(WEBTORRENT);
  wtClient ||= new window.WebTorrent();
  return wtClient;
}

function addTorrent(torrentId, { timeout = 60000 } = {}) {
  return torrentClient().then((client) => {
    const existing = client.get(torrentId);
    if (existing?.files?.length) return existing;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(
        'Nenhum peer respondeu. No navegador o torrent só conecta a peers WebRTC/WebSeed; ' +
        'torrents semeados só por clientes tradicionais não iniciam aqui.',
      )), timeout);
      const t = existing || client.add(torrentId, { announce: TRACKERS });
      t.on('error', (e) => { clearTimeout(timer); reject(e); });
      const ready = () => { clearTimeout(timer); resolve(t); };
      if (t.files?.length) ready(); else t.once('metadata', ready);
    });
  });
}

async function torrentFileBlob(item, onProgress) {
  let torrentId = item.source.ref;
  if (item.source.type === 'torrent') {
    const rec = await db.get('blobs', item.source.blobId);
    if (!rec) throw new Error('Arquivo .torrent não encontrado no aparelho.');
    torrentId = new Uint8Array(await rec.blob.arrayBuffer());
  }
  const t = await addTorrent(torrentId);
  const file = t.files.find((f) => f.path === item.source.path) || t.files[0];
  t.files.forEach((f) => f !== file && f.deselect());
  file.select();
  const timer = setInterval(() => onProgress?.(Math.round(file.progress * file.length), file.length, { peers: t.numPeers }), 500);
  try {
    return await new Promise((resolve, reject) => file.getBlob((err, blob) => (err ? reject(err) : resolve(blob))));
  } finally {
    clearInterval(timer);
  }
}

/** Obtém o arquivo do item. onProgress(recebido, total, extra). */
export async function getBookBlob(item, onProgress) {
  if (session.has(item.id)) return session.get(item.id);
  const { type } = item.source;
  let blob;
  if (type === 'file' || item.offline) {
    const rec = await db.get('blobs', item.id);
    if (rec) blob = rec.blob;
    else if (type === 'file') throw new Error('Arquivo não está mais no aparelho. Importe de novo.');
  }
  if (!blob && type === 'url') blob = await fetchBlob(item.source.ref, onProgress);
  if (!blob && (type === 'magnet' || type === 'torrent')) blob = await torrentFileBlob(item, onProgress);
  if (!blob) throw new Error('Fonte desconhecida.');
  remember(item.id, blob);
  return blob;
}

export async function saveOffline(item, onProgress) {
  const blob = await getBookBlob(item, onProgress);
  await db.put('blobs', { id: item.id, blob });
  item.offline = true;
  await store.saveItem(item);
}

export async function dropOffline(item) {
  if (item.source.type === 'file') return;
  await db.del('blobs', item.id);
  item.offline = false;
  await store.saveItem(item);
}

// --- Criação de itens -------------------------------------------------------------------
function baseItem(fileName, source, extra = {}) {
  const parsed = parseFilename(fileName);
  return { id: uid(), source, fileName, ...parsed, ...extra };
}

/** Lê o arquivo uma vez para obter páginas, capa e ComicInfo.xml. */
export async function inspect(item, blob) {
  const book = await openBook(blob);
  try {
    item.pageCount = book.count;
    item.format = book.format;
    if (book.comicInfo && !item.comicInfoApplied) {
      const ci = parseComicInfo(book.comicInfo);
      if (ci) {
        const { manga, rtl, ...rest } = ci;
        merge(item, rest, { overwrite: true });
        if (manga) { item.mangaFlag = true; item.kind = item.kind || 'Mangá'; }
        if (rtl) item.direction = 'rtl';
      }
      item.comicInfoApplied = true;
    }
    if (!item.cover) item.cover = await makeThumb(await book.page(0));
  } finally {
    book.close();
  }
  return item;
}

async function autoMeta(item) {
  if (!store.settings().autoMeta) return;
  if (item.kind !== 'Mangá' && item.kind !== 'Manhwa/Webtoon') return;
  if (item.anilistId) return;
  try { applyAnilist(item, await anilistLookup(item.series)); } catch { /* sem rede ou limite: segue sem */ }
}

async function finalize(item) {
  enrich(item);
  await autoMeta(item);
  return store.saveItem(item);
}

export async function importFiles(files, onEach) {
  const out = [];
  for (const file of files) {
    if (/\.torrent$/i.test(file.name)) {
      out.push(...await addTorrentFile(file));
      continue;
    }
    if (!COMIC_EXT.test(file.name)) { onEach?.(file.name, 'ignorado'); continue; }
    const item = baseItem(file.name, { type: 'file' }, { size: file.size });
    try {
      await inspect(item, file);
      await db.put('blobs', { id: item.id, blob: file });
      await finalize(item);
      out.push(item);
      onEach?.(file.name, 'ok');
    } catch (e) {
      onEach?.(file.name, e.message);
    }
  }
  return out;
}

export async function addLink(link, { inspectNow = true } = {}) {
  link = link.trim();
  if (link.startsWith('magnet:')) return addMagnet(link);
  if (!/^https?:\/\//i.test(link)) throw new Error('Cole um link http(s) ou magnet.');
  const name = decodeURIComponent(new URL(link).pathname.split('/').pop() || 'link');
  const item = baseItem(name, { type: 'url', ref: link });
  if (inspectNow) {
    const blob = await fetchBlob(link);
    remember(item.id, blob);
    await inspect(item, blob);
  }
  return [await finalize(item)];
}

async function itemsFromTorrent(t, source) {
  const files = t.files.filter((f) => COMIC_EXT.test(f.name) && !/\.(jpe?g|png|webp)$/i.test(f.name));
  if (!files.length) throw new Error('O torrent não tem arquivos de quadrinho (CBZ, CBR, PDF...).');
  const out = [];
  for (const f of files.slice(0, 300)) {
    const item = baseItem(f.name, { ...source, path: f.path }, { size: f.length });
    out.push(await finalize(item));
  }
  return out;
}

async function addMagnet(magnet) {
  const t = await addTorrent(magnet);
  return itemsFromTorrent(t, { type: 'magnet', ref: magnet });
}

async function addTorrentFile(file) {
  const blobId = `torrent:${uid()}`;
  await db.put('blobs', { id: blobId, blob: file });
  const t = await addTorrent(new Uint8Array(await file.arrayBuffer()));
  return itemsFromTorrent(t, { type: 'torrent', blobId });
}

// --- Internet Archive ---------------------------------------------------------------------
const IA_FILTER = '(subject:(comic OR comics OR "comic book" OR "comic books" OR manga OR quadrinhos OR gibi OR hq OR "graphic novel") OR collection:(comics OR comicbooks OR goldenagecomics OR manga_library))';

// Exclui livros só de empréstimo (PDF criptografado com DRM).
const IA_NO_LENDING = 'NOT collection:(inlibrary OR printdisabled OR lendinglibrary)';

export async function searchArchive(q, page = 1, { yearFrom, yearTo } = {}) {
  let query = q?.trim() ? `(${q.trim()}) AND mediatype:texts AND ${IA_FILTER}` : `mediatype:texts AND ${IA_FILTER}`;
  query += ` AND ${IA_NO_LENDING}`;
  if (yearFrom || yearTo) query += ` AND year:[${yearFrom || 1800} TO ${yearTo || 2100}]`;
  const params = new URLSearchParams({ q: query, rows: '36', page: String(page), output: 'json' });
  ['identifier', 'title', 'year', 'creator', 'publisher', 'downloads'].forEach((f) => params.append('fl[]', f));
  if (!q?.trim()) params.append('sort[]', 'downloads desc');
  const res = await fetch(`https://archive.org/advancedsearch.php?${params}`);
  if (!res.ok) throw new Error(`Internet Archive respondeu ${res.status}`);
  const data = await res.json();
  return {
    total: data.response.numFound,
    docs: data.response.docs.map((d) => ({
      id: d.identifier,
      title: Array.isArray(d.title) ? d.title[0] : d.title,
      year: d.year,
      creator: Array.isArray(d.creator) ? d.creator.join(', ') : d.creator,
      publisher: Array.isArray(d.publisher) ? d.publisher[0] : d.publisher,
      cover: `https://archive.org/services/img/${encodeURIComponent(d.identifier)}`,
    })),
  };
}

// --- Wikimedia Commons (domínio público e licenças livres) --------------------------------
export async function addCommonsItem(w) {
  const existing = store.items().filter((i) => i.source.commonsFile === w.id);
  if (existing.length) return existing;
  const name = decodeURIComponent(new URL(w.fileUrl).pathname.split('/').pop());
  const item = baseItem(name, { type: 'url', ref: w.fileUrl, origin: 'commons', commonsFile: w.id }, { size: w.size || undefined });
  const p = parseFilename(`${w.title}.pdf`);
  merge(item, { series: p.series, number: p.number ?? item.number, volume: p.volume ?? item.volume }, { overwrite: true });
  merge(item, { year: w.year || item.year, writers: w.authors || [], summary: w.synopsis || undefined });
  item.cover = w.cover || null;
  item.license = w.license;
  item.catalogKey = w.key;
  item.sourceUrl = w.url || null;
  return [await finalize(item)];
}

const IA_PREF = [/\.cbz$/i, /\.cbr$/i, /\.cb7$/i, /\.pdf$/i];

export async function addArchiveItem(identifier) {
  const res = await fetch(`https://archive.org/metadata/${encodeURIComponent(identifier)}`);
  if (!res.ok) throw new Error(`Internet Archive respondeu ${res.status}`);
  const meta = await res.json();
  const files = (meta.files || []).filter((f) => !/_encrypted|\.lcp/i.test(f.name) && !f.private);
  let chosen = [];
  for (const re of IA_PREF) {
    chosen = files.filter((f) => re.test(f.name) && f.source === 'original');
    if (!chosen.length) chosen = files.filter((f) => re.test(f.name));
    if (chosen.length) break;
  }
  if (!chosen.length) throw new Error('Este item não tem arquivo CBZ, CBR ou PDF para leitura.');
  chosen.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
  const m = meta.metadata || {};
  const pick = (v) => (Array.isArray(v) ? v[0] : v);
  const single = chosen.length === 1;
  const out = [];
  for (const f of chosen.slice(0, 300)) {
    // /cors/ é o caminho do Internet Archive que libera leitura pelo navegador (o /download/ não libera).
    const url = `https://archive.org/cors/${encodeURIComponent(identifier)}/${f.name.split('/').map(encodeURIComponent).join('/')}`;
    const item = baseItem(f.name, { type: 'url', ref: url, origin: 'archive', archiveId: identifier }, { size: +f.size || undefined });
    if (single && m.title) {
      const p = parseFilename(pick(m.title));
      merge(item, { series: p.series, number: p.number ?? item.number, volume: p.volume ?? item.volume }, { overwrite: true });
    }
    merge(item, {
      year: item.year || (parseInt(pick(m.year) || pick(m.date), 10) || undefined),
      publisher: pick(m.publisher),
      summary: single ? String(pick(m.description) || '').replace(/<[^>]+>/g, '').slice(0, 1200) || undefined : undefined,
      writers: m.creator ? [].concat(m.creator).slice(0, 4) : [],
    });
    if (single) item.cover = `https://archive.org/services/img/${encodeURIComponent(identifier)}`;
    out.push(await finalize(item));
  }
  return out;
}
