// Estado em memória + persistência. Itens, progresso de leitura e estatísticas.
import { db } from './db.js';

const state = {
  items: new Map(),
  progress: new Map(),
  stats: null,
  ach: null, // { key:'ach', unlocked: {id: isoDate} }
  settings: null,
  lists: null, // { key:'lists', want: {chave: entrada}, follow: {chave: entrada} }
};
const listeners = new Set();

export const dayKey = (d = new Date()) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

const emptyStats = () => ({ key: 'stats', pagesRead: 0, finished: 0, night: 0, early: 0, days: {} });
const defaultSettings = () => ({
  key: 'settings', doublePage: true, fit: 'contain', autoMeta: true, autoCatalog: true,
  // Opções pessoais, só neste aparelho
  libraryKey: '', libraryName: '',   // Libby (OverDrive)
  comicVineKey: '',                   // chave do usuário no Comic Vine
  cloudAutoScan: true,                // reescanear a pasta vinculada ao abrir
});
const emptyLists = () => ({ key: 'lists', want: {}, follow: {} });
// Campos guardados de cada obra do catálogo nas listas (o resto é buscado de novo quando precisa).
const LIST_FIELDS = ['key', 'src', 'id', 'type', 'title', 'cover', 'date', 'year', 'kind', 'publisher', 'series', 'seriesName', 'number', 'edition', 'status'];

export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

export const store = {
  async init() {
    const [items, progress, stats, ach, settings, lists] = await Promise.all([
      db.all('items'), db.all('progress'), db.get('meta', 'stats'), db.get('meta', 'ach'), db.get('meta', 'settings'), db.get('meta', 'lists'),
    ]);
    items.forEach((i) => state.items.set(i.id, i));
    progress.forEach((p) => state.progress.set(p.id, p));
    state.stats = stats || emptyStats();
    state.ach = ach || { key: 'ach', unlocked: {}, seeded: false };
    state.settings = { ...defaultSettings(), ...(settings || {}) };
    state.lists = { ...emptyLists(), ...(lists || {}) };
  },

  on(fn) { listeners.add(fn); return () => listeners.delete(fn); },
  emit(type, data) { listeners.forEach((fn) => fn(type, data)); },

  items() { return [...state.items.values()]; },
  item(id) { return state.items.get(id); },
  progress(id) { return state.progress.get(id); },
  progressMap() { return state.progress; },
  stats() { return state.stats; },
  ach() { return state.ach; },
  settings() { return state.settings; },
  lists() { return state.lists; },
  inList(kind, key) { return !!state.lists[kind]?.[key]; },

  /** Liga/desliga uma obra em "want" (Quero ler) ou "follow" (Acompanhando). Retorna se ficou na lista. */
  async toggleList(kind, entry, on = !this.inList(kind, entry.key)) {
    const list = state.lists[kind];
    if (on) {
      const slim = { addedAt: Date.now() };
      for (const f of LIST_FIELDS) if (entry[f] != null) slim[f] = entry[f];
      list[entry.key] = slim;
    } else {
      delete list[entry.key];
      (state.lists.removed ||= {})[`${kind}:${entry.key}`] = Date.now();
    }
    await db.put('meta', state.lists);
    this.emit('lists');
    return on;
  },

  async saveSettings(patch) {
    Object.assign(state.settings, patch);
    await db.put('meta', state.settings);
  },

  async saveItem(item) {
    item.updatedAt = Date.now();
    if (!item.addedAt) item.addedAt = Date.now();
    state.items.set(item.id, item);
    await db.put('items', item);
    this.emit('items');
    return item;
  },

  async removeItem(id) {
    state.items.delete(id);
    state.progress.delete(id);
    await Promise.all([db.del('items', id), db.del('progress', id), db.del('blobs', id)]);
    this.emit('items');
  },

  /** Registra a página atual. Retorna true se a edição acabou de ser concluída. */
  async recordPage(id, page, pageCount) {
    const item = state.items.get(id);
    const now = Date.now();
    let p = state.progress.get(id);
    if (!p) p = { id, page: 0, maxPage: -1, pageCount, finished: false, startedAt: now };
    p.page = page;
    p.pageCount = pageCount;
    p.lastReadAt = now;

    const s = state.stats;
    const dk = dayKey();
    const day = (s.days[dk] ||= { pages: 0, finished: 0, kinds: {} });
    let justFinished = false;

    if (page > p.maxPage) {
      const delta = page - p.maxPage;
      p.maxPage = page;
      s.pagesRead += delta;
      day.pages += delta;
      const h = new Date().getHours();
      if (h < 5) s.night += delta;
      else if (h < 7) s.early += delta;
    }
    if (!p.finished && pageCount > 0 && page >= pageCount - 1) {
      p.finished = true;
      p.finishedAt = now;
      s.finished += 1;
      day.finished += 1;
      if (item?.kind) day.kinds[item.kind] = (day.kinds[item.kind] || 0) + 1;
      justFinished = true;
    }
    state.progress.set(id, p);
    await Promise.all([db.put('progress', p), db.put('meta', s)]);
    this.emit('progress', { id, justFinished });
    return justFinished;
  },

  async setFinished(id, finished) {
    const item = state.items.get(id);
    const count = item?.pageCount || 1;
    if (finished) {
      const p = state.progress.get(id);
      // Conta as páginas que faltavam, como se tivesse lido até o fim.
      await this.recordPage(id, Math.max(count - 1, p?.page || 0), count);
    } else {
      const p = state.progress.get(id);
      if (!p) return;
      if (p.finished) state.stats.finished = Math.max(0, state.stats.finished - 1);
      p.finished = false;
      p.page = 0;
      p.finishedAt = null;
      await Promise.all([db.put('progress', p), db.put('meta', state.stats)]);
      this.emit('progress', { id });
    }
  },

  async saveAch() { await db.put('meta', state.ach); },

  exportData() {
    return {
      app: 'gibiteca', version: 1, exportedAt: new Date().toISOString(),
      items: this.items(), progress: [...state.progress.values()], stats: state.stats, ach: state.ach, lists: state.lists,
    };
  },

  async importData(data) {
    if (data?.app !== 'gibiteca') throw new Error('Arquivo não é um backup da Gibiteca.');
    for (const it of data.items || []) {
      const cur = state.items.get(it.id);
      if (!cur || (it.updatedAt || 0) > (cur.updatedAt || 0)) {
        state.items.set(it.id, it);
        await db.put('items', it);
      }
    }
    for (const p of data.progress || []) {
      const cur = state.progress.get(p.id);
      if (!cur || (p.lastReadAt || 0) > (cur.lastReadAt || 0)) {
        state.progress.set(p.id, p);
        await db.put('progress', p);
      }
    }
    if (data.stats && data.stats.pagesRead > state.stats.pagesRead) {
      state.stats = { ...data.stats, key: 'stats' };
      await db.put('meta', state.stats);
    }
    if (data.ach?.unlocked) {
      state.ach.unlocked = { ...data.ach.unlocked, ...state.ach.unlocked };
      await db.put('meta', state.ach);
    }
    if (data.lists) {
      // Junta as listas; uma remoção mais nova que a inclusão do outro aparelho vence.
      const removed = { ...(data.lists.removed || {}), ...(state.lists.removed || {}) };
      for (const kind of ['want', 'follow']) {
        for (const [k, e] of Object.entries(data.lists[kind] || {})) {
          if (state.lists[kind][k] || (removed[`${kind}:${k}`] || 0) > (e.addedAt || 0)) continue;
          state.lists[kind][k] = e;
        }
      }
      state.lists.removed = removed;
      await db.put('meta', state.lists);
    }
    this.emit('items');
  },

  async wipe() {
    await Promise.all(['items', 'blobs', 'progress', 'meta'].map((s) => db.clear(s)));
    state.items.clear();
    state.progress.clear();
    state.stats = emptyStats();
    state.ach = { key: 'ach', unlocked: {}, seeded: true };
    state.lists = emptyLists();
    this.emit('items');
  },
};
