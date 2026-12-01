// Sistema de conquistas, XP e níveis.
import { store, dayKey } from './store.js';
import { SAGAS, norm, ERA_ORDER } from './metadata.js';
import { buildIndex, valuesOf } from './segments.js';

const TIER = {
  bronze: { label: 'Bronze', pts: 10 },
  prata: { label: 'Prata', pts: 25 },
  ouro: { label: 'Ouro', pts: 50 },
  lenda: { label: 'Lendária', pts: 120 },
};

export const GROUPS = [
  ['jornada', 'Jornada'], ['habito', 'Hábito'], ['herois', 'Heróis & personagens'], ['equipes', 'Equipes'],
  ['sagas', 'Sagas, eventos & arcos'], ['series', 'Séries completas'], ['editoras', 'Editoras & universos'],
  ['autores', 'Autores'], ['explorador', 'Explorador'],
];

function maxStreak(days) {
  const keys = Object.keys(days).filter((k) => days[k].pages > 0).sort();
  let best = 0, cur = 0, prev = null;
  for (const k of keys) {
    const d = new Date(`${k}T12:00:00`);
    cur = prev && (d - prev) / 864e5 === 1 ? cur + 1 : 1;
    best = Math.max(best, cur);
    prev = d;
  }
  return best;
}

function currentStreak(days) {
  let n = 0;
  const d = new Date();
  if (!(days[dayKey(d)]?.pages > 0)) d.setDate(d.getDate() - 1);
  while (days[dayKey(d)]?.pages > 0) { n++; d.setDate(d.getDate() - 1); }
  return n;
}

function tiered(list, base, value, tiers) {
  for (const [target, tier, title, desc, icon] of tiers) {
    list.push({ ...base, id: `${base.id}:${target}`, title, desc, icon: icon || base.icon, value, target, tier });
  }
}

export function computeAchievements() {
  const items = store.items();
  const progress = store.progressMap();
  const stats = store.stats();
  const finished = items.filter((i) => progress.get(i.id)?.finished);
  const A = [];

  // Jornada
  tiered(A, { id: 'pages', group: 'jornada', icon: '📖' }, stats.pagesRead, [
    [1, 'bronze', 'Primeira página', 'Abra sua primeira história'],
    [500, 'bronze', 'Folheador', 'Leia 500 páginas'],
    [2500, 'prata', 'Devorador de páginas', 'Leia 2.500 páginas'],
    [10000, 'ouro', 'Biblioteca ambulante', 'Leia 10.000 páginas'],
    [50000, 'lenda', 'Guardião do Arquivo', 'Leia 50.000 páginas'],
  ]);
  tiered(A, { id: 'finished', group: 'jornada', icon: '🏁' }, finished.length, [
    [1, 'bronze', 'Primeira edição', 'Conclua sua primeira edição ou volume'],
    [10, 'bronze', 'Leitor de banca', 'Conclua 10 edições'],
    [50, 'prata', 'Rato de gibiteria', 'Conclua 50 edições'],
    [150, 'ouro', 'Colecionador voraz', 'Conclua 150 edições'],
    [500, 'lenda', 'Lenda das bancas', 'Conclua 500 edições'],
  ]);
  tiered(A, { id: 'library', group: 'jornada', icon: '🗄️' }, items.length, [
    [10, 'bronze', 'Estante montada', 'Tenha 10 itens na biblioteca'],
    [100, 'prata', 'Acervo respeitável', 'Tenha 100 itens na biblioteca'],
    [500, 'ouro', 'Gibiteca', 'Tenha 500 itens na biblioteca'],
  ]);

  // Hábito
  const dayVals = Object.values(stats.days);
  tiered(A, { id: 'streak', group: 'habito', icon: '🔥' }, maxStreak(stats.days), [
    [3, 'bronze', 'Embalo', 'Leia 3 dias seguidos'],
    [7, 'prata', 'Semana heroica', 'Leia 7 dias seguidos'],
    [30, 'ouro', 'Mês sem pausa', 'Leia 30 dias seguidos'],
    [100, 'lenda', 'Inquebrável', 'Leia 100 dias seguidos'],
  ]);
  tiered(A, { id: 'marathon', group: 'habito', icon: '⚡' }, Math.max(0, ...dayVals.map((d) => d.finished)), [
    [5, 'prata', 'Maratona', 'Conclua 5 edições no mesmo dia'],
    [15, 'ouro', 'Ultramaratona', 'Conclua 15 edições no mesmo dia'],
  ]);
  tiered(A, { id: 'bigday', group: 'habito', icon: '📚' }, Math.max(0, ...dayVals.map((d) => d.pages)), [
    [300, 'prata', 'Dia de leitura', 'Leia 300 páginas em um dia'],
  ]);
  tiered(A, { id: 'night', group: 'habito', icon: '🦉' }, stats.night, [[50, 'bronze', 'Coruja', 'Leia 50 páginas entre meia-noite e 5h']]);
  tiered(A, { id: 'early', group: 'habito', icon: '🌅' }, stats.early, [[50, 'bronze', 'Madrugador', 'Leia 50 páginas entre 5h e 7h']]);
  tiered(A, { id: 'bridge', group: 'habito', icon: '🌉' }, dayVals.filter((d) => d.kinds?.['Mangá'] && d.kinds?.HQ).length, [
    [1, 'prata', 'Ponte do Pacífico', 'Conclua uma HQ e um mangá no mesmo dia'],
  ]);

  // Explorador
  const fk = (k) => finished.filter((i) => i.kind === k).length;
  tiered(A, { id: 'manga', group: 'explorador', icon: '⛩️' }, fk('Mangá'), [
    [1, 'bronze', 'Do outro lado', 'Conclua um mangá (leitura da direita para a esquerda)'],
    [25, 'prata', 'Otaku de estante', 'Conclua 25 volumes de mangá'],
    [100, 'ouro', 'Sensei', 'Conclua 100 volumes de mangá'],
  ]);
  tiered(A, { id: 'webtoon', group: 'explorador', icon: '📜' }, fk('Manhwa/Webtoon'), [[1, 'bronze', 'Rolagem infinita', 'Conclua um manhwa ou webtoon']]);
  tiered(A, { id: 'bd', group: 'explorador', icon: '🥐' }, fk('BD europeia'), [[1, 'bronze', 'Bande dessinée', 'Conclua uma BD europeia']]);
  tiered(A, { id: 'nacional', group: 'explorador', icon: '🇧🇷' }, fk('Nacional'), [[1, 'bronze', 'Prata da casa', 'Conclua um quadrinho nacional']]);
  tiered(A, { id: 'kinds', group: 'explorador', icon: '🧭' }, new Set(finished.map((i) => i.kind)).size, [[4, 'ouro', 'Poliglota visual', 'Conclua 4 formatos diferentes (HQ, mangá, webtoon, BD, nacional)']]);
  const eras = new Set(finished.map((i) => i.era).filter(Boolean));
  tiered(A, { id: 'eras', group: 'explorador', icon: '⏳' }, eras.size, [
    [3, 'prata', 'Viajante do tempo', 'Conclua HQs de 3 eras diferentes'],
    [5, 'lenda', 'Senhor das eras', 'Conclua HQs de todas as 5 eras'],
  ]);
  tiered(A, { id: 'golden', group: 'explorador', icon: '🏺' }, finished.filter((i) => i.era === ERA_ORDER[0]).length, [
    [1, 'bronze', 'Arqueólogo', 'Conclua uma HQ da Era de Ouro'],
    [20, 'ouro', 'Curador da Era de Ouro', 'Conclua 20 HQs da Era de Ouro'],
  ]);
  const genres = new Set(finished.flatMap((i) => i.genres || []));
  tiered(A, { id: 'genres', group: 'explorador', icon: '🎭' }, genres.size, [[8, 'prata', 'Eclético', 'Conclua histórias de 8 gêneros diferentes']]);

  // Lançamentos: ler o que acabou de sair e cumprir a lista "Quero ler".
  const fresh = finished.filter((i) => {
    if (!i.releaseDate) return false;
    const gap = progress.get(i.id).finishedAt - Date.parse(`${i.releaseDate}T00:00:00`);
    return gap >= 0 && gap <= 31 * 864e5;
  }).length;
  tiered(A, { id: 'fresh', group: 'explorador', icon: '🗞️' }, fresh, [
    [1, 'bronze', 'Saído do forno', 'Conclua uma edição até 30 dias depois do lançamento'],
    [10, 'prata', 'Em dia com as bancas', 'Conclua 10 lançamentos até 30 dias depois de saírem'],
    [40, 'ouro', 'Leitor de estreia', 'Conclua 40 lançamentos até 30 dias depois de saírem'],
  ]);
  tiered(A, { id: 'wish', group: 'explorador', icon: '⭐' }, finished.filter((i) => i.wanted).length, [
    [1, 'bronze', 'Da lista para a leitura', 'Conclua um item que estava na sua lista Quero ler'],
    [10, 'prata', 'Lista em dia', 'Conclua 10 itens da lista Quero ler'],
  ]);

  // Dinâmicas por categoria (só aparecem para o que existe na biblioteca)
  const perValue = (dim, group, icon, tiers, min = 1) => {
    for (const { value, items: its } of buildIndex(items, dim, progress)) {
      if (its.length < min) continue;
      const done = its.filter((i) => progress.get(i.id)?.finished).length;
      tiered(A, { id: `${dim}:${norm(value)}`, group, icon, dim, dimValue: value }, done,
        tiers.map(([t, tier, title, desc]) => [t, tier, title(value), desc(value)]));
    }
  };
  perValue('characters', 'herois', '🦸', [
    [5, 'bronze', (v) => `Aliado de ${v}`, (v) => `Conclua 5 histórias com ${v}`],
    [20, 'prata', (v) => `Parceiro de ${v}`, (v) => `Conclua 20 histórias com ${v}`],
    [50, 'ouro', (v) => `Lenda ao lado de ${v}`, (v) => `Conclua 50 histórias com ${v}`],
  ]);
  perValue('teams', 'equipes', '🛡️', [
    [10, 'prata', (v) => `Membro honorário: ${v}`, (v) => `Conclua 10 histórias de ${v}`],
    [40, 'ouro', (v) => `Fundador: ${v}`, (v) => `Conclua 40 histórias de ${v}`],
  ]);
  perValue('publisher', 'editoras', '🏢', [
    [10, 'bronze', (v) => `Fã da ${v}`, (v) => `Conclua 10 títulos da ${v}`],
    [75, 'ouro', (v) => `Devoto da ${v}`, (v) => `Conclua 75 títulos da ${v}`],
  ]);
  perValue('creators', 'autores', '✒️', [
    [5, 'prata', (v) => `Discípulo de ${v}`, (v) => `Conclua 5 obras com ${v}`],
  ], 2);
  const pubs = new Set(finished.map((i) => i.publisher).filter(Boolean));
  tiered(A, { id: 'multiverse', group: 'editoras', icon: '🌌' }, pubs.size, [
    [3, 'bronze', 'Multiverso', 'Conclua títulos de 3 editoras'],
    [8, 'ouro', 'Viajante do multiverso', 'Conclua títulos de 8 editoras'],
  ]);

  // Sagas e arcos do catálogo: completar todas as edições previstas.
  const byIssue = new Map();
  for (const it of items) {
    const n = it.kind === 'Mangá' || it.kind === 'Manhwa/Webtoon' ? (it.volume ?? it.number) : (it.number ?? it.volume);
    if (n == null) continue;
    const key = `${norm(it.series)}#${n}`;
    (byIssue.get(key) || byIssue.set(key, []).get(key)).push(it);
  }
  const catalogNames = new Set();
  for (const saga of SAGAS) {
    const tagged = items.filter((i) => [...(i.sagas || []), ...(i.storyArcs || [])].includes(saga.name));
    if (!tagged.length) continue;
    catalogNames.add(norm(saga.name));
    let total = 0, done = 0;
    for (const p of saga.parts) {
      for (let n = p.from; n <= p.to; n++) {
        total++;
        const cands = p.series.flatMap((s) => byIssue.get(`${s}#${n}`) || []).filter((i) => tagged.includes(i));
        if (cands.some((i) => progress.get(i.id)?.finished)) done++;
      }
    }
    A.push({
      id: `saga:${norm(saga.name)}`, group: 'sagas', icon: saga.type === 'evento' ? '💥' : saga.type === 'saga' ? '📕' : '🧩',
      title: `${saga.type === 'arco' ? 'Arco' : saga.type === 'evento' ? 'Evento' : 'Saga'} completo: ${saga.name}`,
      desc: `Conclua todas as ${total} partes de ${saga.name}`, value: done, target: total,
      tier: total >= 10 ? 'ouro' : 'prata', dim: saga.type === 'arco' ? 'storyArcs' : 'sagas', dimValue: saga.name,
    });
  }
  // Sagas e arcos vindos dos metadados (fora do catálogo): concluir tudo que há na biblioteca.
  for (const dim of ['sagas', 'storyArcs']) {
    for (const { value, items: its } of buildIndex(items, dim, progress)) {
      if (catalogNames.has(norm(value)) || its.length < 2) continue;
      const done = its.filter((i) => progress.get(i.id)?.finished).length;
      A.push({
        id: `${dim}:${norm(value)}`, group: 'sagas', icon: '🧩', title: `${dim === 'sagas' ? 'Saga' : 'Arco'} completo: ${value}`,
        desc: `Conclua as ${its.length} partes de ${value} na sua biblioteca`, value: done, target: its.length, tier: 'prata', dim, dimValue: value,
      });
    }
  }
  // Séries completas (com 3+ itens na biblioteca)
  for (const { value, items: its } of buildIndex(items, 'series', progress)) {
    if (its.length < 3) continue;
    const done = its.filter((i) => progress.get(i.id)?.finished).length;
    A.push({
      id: `series:${norm(value)}`, group: 'series', icon: '🏆', title: `Série completa: ${value}`,
      desc: `Conclua os ${its.length} itens de ${value} na biblioteca`, value: done, target: its.length,
      tier: its.length >= 30 ? 'lenda' : its.length >= 10 ? 'ouro' : 'prata', dim: 'series', dimValue: value,
    });
  }

  const unlocked = store.ach().unlocked;
  for (const a of A) {
    a.done = a.value >= a.target;
    a.pts = TIER[a.tier].pts;
    a.tierLabel = TIER[a.tier].label;
    a.unlockedAt = unlocked[a.id] || null;
  }
  return A;
}

/** Avalia e registra novas conquistas. Retorna as recém-desbloqueadas. */
export async function checkAchievements({ silent = false } = {}) {
  const list = computeAchievements();
  const st = store.ach();
  const fresh = [];
  for (const a of list) {
    if (a.done && !st.unlocked[a.id]) {
      st.unlocked[a.id] = new Date().toISOString();
      a.unlockedAt = st.unlocked[a.id];
      fresh.push(a);
    }
  }
  if (fresh.length || !st.seeded) {
    st.seeded = true;
    await store.saveAch();
  }
  return silent ? [] : fresh;
}

const LEVEL_TITLES = ['Leitor de banca', 'Ajudante', 'Parceiro mirim', 'Vigilante', 'Herói de bairro', 'Herói da cidade',
  'Vingador', 'Guardião', 'Lenda viva', 'Cósmico', 'Onipotente'];

export function levelInfo() {
  const s = store.stats();
  const list = computeAchievements();
  const achPts = list.filter((a) => store.ach().unlocked[a.id]).reduce((sum, a) => sum + a.pts, 0);
  const xp = s.pagesRead + 20 * s.finished + achPts;
  // nível n exige 150 * n * (n-1) / 2 XP
  const level = Math.floor((1 + Math.sqrt(1 + (8 * xp) / 150)) / 2);
  const floorXp = (150 * level * (level - 1)) / 2;
  const nextXp = (150 * (level + 1) * level) / 2;
  return {
    xp, level, floorXp, nextXp,
    pct: Math.min(100, Math.round(((xp - floorXp) / (nextXp - floorXp)) * 100)),
    title: LEVEL_TITLES[Math.min(LEVEL_TITLES.length - 1, Math.floor((level - 1) / 3))],
    streak: currentStreak(s.days),
    unlockedCount: Object.keys(store.ach().unlocked).length,
    list,
  };
}

export { valuesOf };
