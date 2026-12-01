// Reconhecimento pelo catálogo: liga arquivos da estante às páginas da Marvel Database,
// da DC Database, do AniList e (com chave do usuário) do Comic Vine.
import * as D from './discover.js';
import * as X from './extras.js';
import { store } from './store.js';
import { merge, enrich, applyAnilist, canonicalCharacter, norm } from './metadata.js';

const MANGA_KINDS = new Set(['Mangá', 'Manhwa/Webtoon']);
// Editoras que nunca estão nas wikis da Marvel/DC nem no AniList: evita falsos positivos.
const NOT_MANGA_PUBLISHERS = /image|dark horse|idw|boom|dynamite|marvel|dc comics|vertigo|archie|valiant|titan|oni|panini comics|mauricio|abril|dargaud|dupuis|casterman|bonelli/i;

/** Aplica os dados de uma obra do catálogo a um item da estante e salva. */
export async function applyCatalog(it, w, { single = true } = {}) {
  const meta = w.src === 'cv' ? X.cvToItemMeta(w) : D.toItemMeta(w);
  it.series = meta.series || it.series;
  if (w.src === 'anilist') {
    const { kind, seriesYear, series, ...rest } = meta;
    applyAnilist(it, { ...rest, kind, seriesYear, matchedTitle: w.title });
  } else {
    const { series, number, volume, characters, ...rest } = meta;
    if (single) {
      if (number != null) { it.number = number; it.volume = null; }
      if (volume != null) { it.volume = volume; it.number = null; }
    }
    merge(it, { ...rest, characters: (characters || []).map(canonicalCharacter) }, { overwrite: true });
    enrich(it);
  }
  it.catalogKey = w.key;
  if (store.inList('want', w.key)) it.wanted = true;
  await store.saveItem(it);
  return it;
}

/** Procura o item no catálogo. Retorna { status: 'ok' | 'ambiguous' | 'none', best, cands }. */
export async function matchItem(it) {
  const series = String(it.series || '').trim();
  if (!series) return { status: 'none' };
  const mangaLike = MANGA_KINDS.has(it.kind) || it.direction === 'rtl' || it.mangaFlag || !!it.anilistId;

  const tryManga = async () => {
    if (it.anilistId) return { status: 'ok', best: { src: 'anilist', id: String(it.anilistId) } };
    if (!mangaLike && NOT_MANGA_PUBLISHERS.test(it.publisher || '')) return { status: 'none' };
    const r = await D.mangaList({ q: series });
    const ns = norm(series);
    const hit = r.items.find((e) => [e.title, ...(e.alt || [])].some((t) => norm(t) === ns));
    return hit ? { status: 'ok', best: hit } : { status: 'none' };
  };
  const tryWiki = async () => {
    if (it.number == null) return { status: 'none' };
    const cands = await D.wikiFind(series, it.number, { vol: it.volume || null, publisher: it.publisher || '' });
    return D.pickCandidate(cands, it.year);
  };
  const tryCv = async () => {
    // Comic Vine é usado como complemento (editoras indies). Consome quota, então só cai aqui no fim.
    if (!X.cvEnabled() || it.number == null) return { status: 'none' };
    const q = `${series} ${it.number}`.trim();
    try {
      const r = await X.cvSearchIssues(q);
      const cands = (r.items || []).filter((e) => norm(e.seriesName) === norm(series) && parseFloat(e.number) === parseFloat(it.number))
        .map((e) => ({ src: 'cv', id: e.id, coverYear: e.year, label: `${e.title} · Comic Vine${e.year ? ` · capa ${e.year}` : ''}` }));
      return D.pickCandidate(cands, it.year);
    } catch { return { status: 'none' }; }
  };

  if (mangaLike) {
    const r = await tryManga();
    return r.status === 'ok' ? r : tryWiki();
  }
  let r = await tryWiki();
  if (r.status === 'none') r = await tryManga();
  if (r.status === 'none') r = await tryCv();
  return r;
}

export async function detailFor(c) {
  if (c.src === 'anilist') return D.mangaDetail(c.id);
  if (c.src === 'cv') {
    const d = await X.cvIssueDetail(c.id);
    return d;
  }
  return D.wikiIssue(c.src, c.id);
}

/** Reconhece vários itens (2 por vez, para não sobrecarregar as fontes). onEach(item, resultado). */
export async function recognize(items, onEach) {
  await D.pool(items, 2, async (it) => {
    let r;
    try {
      r = await matchItem(it);
      if (r.status === 'ok') {
        const w = await detailFor(r.best);
        await applyCatalog(it, w);
        r.work = w;
      }
    } catch (e) {
      r = { status: 'error', error: e.message };
    }
    onEach?.(it, r);
  });
}
