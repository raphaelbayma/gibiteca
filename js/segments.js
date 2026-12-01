// Segmentações da biblioteca.
import { ERA_ORDER, norm } from './metadata.js';

export const DIMS = [
  { key: 'characters', label: 'Heróis & personagens', short: 'Heróis' },
  { key: 'teams', label: 'Equipes & grupos', short: 'Equipes' },
  { key: 'sagas', label: 'Sagas & eventos', short: 'Sagas' },
  { key: 'storyArcs', label: 'Arcos', short: 'Arcos' },
  { key: 'series', label: 'Séries & títulos', short: 'Séries' },
  { key: 'publisher', label: 'Editoras', short: 'Editoras' },
  { key: 'universe', label: 'Universos', short: 'Universos' },
  { key: 'creators', label: 'Autores & artistas', short: 'Autores' },
  { key: 'genres', label: 'Gêneros', short: 'Gêneros' },
  { key: 'era', label: 'Eras dos quadrinhos', short: 'Eras' },
  { key: 'kind', label: 'Formato', short: 'Formato' },
  { key: 'demographic', label: 'Demografia (mangá)', short: 'Demografia' },
  { key: 'decade', label: 'Décadas', short: 'Décadas' },
  { key: 'status', label: 'Status de leitura', short: 'Status' },
];
export const dimByKey = Object.fromEntries(DIMS.map((d) => [d.key, d]));

export function valuesOf(item, dim, progress) {
  switch (dim) {
    case 'characters': case 'teams': case 'sagas': case 'storyArcs': case 'genres':
      return item[dim] || [];
    case 'creators':
      return [...new Set([...(item.writers || []), ...(item.artists || [])])];
    case 'decade':
      return item.year ? [`Anos ${Math.floor(item.year / 10) * 10}`] : [];
    case 'status': {
      const p = progress?.get(item.id);
      return [p?.finished ? 'Concluídos' : p && p.maxPage > 0 ? 'Lendo agora' : 'Não lidos'];
    }
    default:
      return item[dim] ? [item[dim]] : [];
  }
}

/** Map valor -> itens, ordenado por quantidade (ou ordem natural para eras/décadas). */
export function buildIndex(items, dim, progress) {
  const map = new Map();
  for (const it of items) {
    for (const v of valuesOf(it, dim, progress)) {
      const k = norm(v);
      if (!map.has(k)) map.set(k, { value: v, items: [] });
      map.get(k).items.push(it);
    }
  }
  const arr = [...map.values()];
  if (dim === 'era') arr.sort((a, b) => ERA_ORDER.indexOf(a.value) - ERA_ORDER.indexOf(b.value));
  else if (dim === 'decade') arr.sort((a, b) => a.value.localeCompare(b.value));
  else arr.sort((a, b) => b.items.length - a.items.length || a.value.localeCompare(b.value));
  return arr;
}

export function itemsIn(items, dim, value, progress) {
  const k = norm(value);
  return items.filter((it) => valuesOf(it, dim, progress).some((v) => norm(v) === k));
}

/** Ordem de leitura: série, volume, número. */
export function readingOrder(a, b) {
  return (a.series || '').localeCompare(b.series || '', undefined, { numeric: true })
    || (a.year || 0) - (b.year || 0)
    || (a.volume ?? 0) - (b.volume ?? 0)
    || (a.number ?? 0) - (b.number ?? 0)
    || (a.chapter ?? 0) - (b.chapter ?? 0)
    || (a.fileName || '').localeCompare(b.fileName || '', undefined, { numeric: true });
}
