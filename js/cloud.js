// Pasta vinculada: lê uma pasta do aparelho com a File System Access API e importa o que for novo.
// A pasta é guardada entre sessões (handle no IndexedDB). No PC, aponte para a pasta do Google Drive
// para Desktop ou do OneDrive — os arquivos aparecem como arquivos locais e o app reimporta sozinho.
import { db } from './db.js';
import { store } from './store.js';
import { importFiles } from './sources.js';
import { recognize } from './match.js';

const COMIC_EXT = /\.(cbz|cbr|cb7|zip|rar|7z|pdf)$/i;
const MAX_FILES_PER_SCAN = 200;

export const hasFsAccess = () => typeof window.showDirectoryPicker === 'function';

/** Pede ao usuário para escolher uma pasta e guarda o handle. */
export async function linkFolder() {
  if (!hasFsAccess()) throw new Error('Seu navegador não permite vincular uma pasta. Use Chrome, Edge ou Opera no PC.');
  const handle = await window.showDirectoryPicker({ id: 'gibiteca-cloud', mode: 'read' });
  const seen = {}; // caminho → mtime da última vez que importamos
  await db.put('meta', { key: 'cloud:folder', handle, name: handle.name, seen, addedAt: Date.now() });
  return handle;
}

export async function unlinkFolder() {
  await db.del('meta', 'cloud:folder');
}

export async function getLinkedFolder() {
  const rec = await db.get('meta', 'cloud:folder').catch(() => null);
  if (!rec?.handle) return null;
  return rec;
}

/** Retorna 'granted' | 'prompt' | 'denied'. */
export async function folderPermission(handle, { ask = false } = {}) {
  try {
    if (ask) return await handle.requestPermission({ mode: 'read' });
    return await handle.queryPermission({ mode: 'read' });
  } catch { return 'denied'; }
}

async function* walk(handle, path = '') {
  for await (const entry of handle.values()) {
    const sub = path ? `${path}/${entry.name}` : entry.name;
    if (entry.kind === 'file') yield { path: sub, handle: entry };
    else if (entry.kind === 'directory') yield* walk(entry, sub);
  }
}

/** Varre a pasta e importa o que ainda não foi importado. onProgress(stage, data). */
export async function scanLinkedFolder({ onProgress, recognizeNew = true } = {}) {
  const rec = await getLinkedFolder();
  if (!rec) throw new Error('Nenhuma pasta vinculada.');
  const perm = await folderPermission(rec.handle, { ask: true });
  if (perm !== 'granted') throw new Error('Permissão para ler a pasta foi recusada.');
  onProgress?.('scanning', { folder: rec.name });

  const seen = rec.seen || {};
  const newFiles = [];
  let visited = 0;
  try {
    for await (const { path, handle } of walk(rec.handle)) {
      visited++;
      if (!COMIC_EXT.test(path)) continue;
      const f = await handle.getFile();
      const key = `${path}:${f.size}`;
      if (seen[path] === key) continue;
      newFiles.push({ path, file: f, key });
      if (newFiles.length >= MAX_FILES_PER_SCAN) break;
    }
  } catch (e) {
    throw new Error(`Falha ao ler a pasta: ${e.message}`);
  }

  onProgress?.('scanned', { visited, found: newFiles.length });
  if (!newFiles.length) {
    rec.lastScanAt = Date.now();
    await db.put('meta', rec);
    return { imported: 0, visited };
  }

  const files = newFiles.map((n) => {
    // Preserva o caminho relativo no nome do arquivo para o parseador de metadados.
    Object.defineProperty(n.file, 'webkitRelativePath', { value: n.path, configurable: true });
    return n.file;
  });
  onProgress?.('importing', { n: files.length });
  const items = await importFiles(files, (name, status) => onProgress?.('file', { name, status }));
  for (let i = 0; i < newFiles.length; i++) {
    seen[newFiles[i].path] = newFiles[i].key;
  }
  rec.seen = seen;
  rec.lastScanAt = Date.now();
  await db.put('meta', rec);

  if (recognizeNew && items.length && store.settings().autoCatalog !== false) {
    onProgress?.('recognizing', { n: items.length });
    await recognize(items, (it, r) => onProgress?.('recognized', { title: it.title, status: r.status }));
  }
  onProgress?.('done', { imported: items.length });
  return { imported: items.length, visited };
}
