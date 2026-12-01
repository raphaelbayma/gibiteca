// Abre um arquivo de quadrinho (CBZ/ZIP, CBR/RAR, CB7/7Z, PDF, imagem) e expõe as páginas.
const LIBS = {
  jszip: 'https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js',
  pdf: 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js',
  pdfWorker: 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js',
};
const IMG_RE = /\.(jpe?g|png|gif|webp|avif|bmp|jxl)$/i;
const MIME = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif', webp: 'image/webp', avif: 'image/avif', bmp: 'image/bmp' };

const scripts = new Map();
export function loadScript(src) {
  if (!scripts.has(src)) {
    scripts.set(src, new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = src;
      s.async = true;
      s.onload = resolve;
      s.onerror = () => { scripts.delete(src); reject(new Error(`Falha ao carregar ${src}`)); };
      document.head.appendChild(s);
    }));
  }
  return scripts.get(src);
}

const natural = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });
const isJunk = (p) => /(^|\/)(__MACOSX|\.)/.test(p);
const mimeOf = (name) => MIME[(name.split('.').pop() || '').toLowerCase()] || 'image/jpeg';

async function sniff(blob) {
  const b = new Uint8Array(await blob.slice(0, 8).arrayBuffer());
  const s = String.fromCharCode(...b);
  if (s.startsWith('PK')) return 'zip';
  if (s.startsWith('%PDF')) return 'pdf';
  if (s.startsWith('Rar!')) return 'rar';
  if (b[0] === 0x37 && b[1] === 0x7a && b[2] === 0xbc && b[3] === 0xaf) return '7z';
  if (b[0] === 0xff && b[1] === 0xd8) return 'image';
  if (s.startsWith('\x89PNG') || s.startsWith('GIF8') || s.slice(0, 4) === 'RIFF') return 'image';
  return 'unknown';
}

function pageCache(loader) {
  const urls = new Map();
  const pending = new Map();
  return {
    async get(i) {
      if (urls.has(i)) return urls.get(i);
      if (!pending.has(i)) {
        pending.set(i, loader(i).then((blob) => {
          const u = URL.createObjectURL(blob);
          urls.set(i, u);
          pending.delete(i);
          return u;
        }).catch((e) => { pending.delete(i); throw e; }));
      }
      return pending.get(i);
    },
    // Mantém só as páginas próximas em memória.
    trim(center, keep = 6) {
      for (const [i, u] of urls) if (Math.abs(i - center) > keep) { URL.revokeObjectURL(u); urls.delete(i); }
    },
    close() { urls.forEach((u) => URL.revokeObjectURL(u)); urls.clear(); },
  };
}

async function openZip(blob) {
  await loadScript(LIBS.jszip);
  const zip = await window.JSZip.loadAsync(blob);
  const entries = Object.values(zip.files).filter((f) => !f.dir && !isJunk(f.name));
  const pages = entries.filter((f) => IMG_RE.test(f.name)).sort((a, b) => natural.compare(a.name, b.name));
  const ci = entries.find((f) => /(^|\/)comicinfo\.xml$/i.test(f.name));
  const comicInfo = ci ? await ci.async('string') : null;
  const cache = pageCache(async (i) => new Blob([await pages[i].async('arraybuffer')], { type: mimeOf(pages[i].name) }));
  return { count: pages.length, comicInfo, cache };
}

let archiveReady;
async function openLibarchive(blob) {
  if (!archiveReady) {
    const base = new URL('../vendor/libarchive/', import.meta.url);
    archiveReady = import(new URL('libarchive.js', base).href).then((m) => {
      m.Archive.init({ workerUrl: new URL('worker-bundle.js', base).href });
      return m.Archive;
    });
  }
  const Archive = await archiveReady;
  const file = blob instanceof File ? blob : new File([blob], 'book');
  const archive = await Archive.open(file);
  const all = await archive.getFilesArray();
  const entries = all.map((e) => ({ path: `${e.path}${e.file.name}`, file: e.file })).filter((e) => !isJunk(e.path));
  const pages = entries.filter((e) => IMG_RE.test(e.path)).sort((a, b) => natural.compare(a.path, b.path));
  const ci = entries.find((e) => /(^|\/)comicinfo\.xml$/i.test(e.path));
  const comicInfo = ci ? await (await ci.file.extract()).text() : null;
  const cache = pageCache(async (i) => {
    const f = await pages[i].file.extract();
    return new Blob([await f.arrayBuffer()], { type: mimeOf(pages[i].path) });
  });
  return { count: pages.length, comicInfo, cache, close: () => archive.close?.() };
}

async function openPdf(blob) {
  await loadScript(LIBS.pdf);
  const pdfjs = window.pdfjsLib;
  pdfjs.GlobalWorkerOptions.workerSrc = LIBS.pdfWorker;
  const doc = await pdfjs.getDocument({ data: await blob.arrayBuffer() }).promise;
  const target = Math.min(2000, Math.round(Math.max(window.innerWidth, window.innerHeight) * Math.min(window.devicePixelRatio || 1, 2)));
  const cache = pageCache(async (i) => {
    const page = await doc.getPage(i + 1);
    const vp1 = page.getViewport({ scale: 1 });
    const scale = target / Math.max(vp1.width, vp1.height);
    const vp = page.getViewport({ scale });
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(vp.width);
    canvas.height = Math.round(vp.height);
    await page.render({ canvasContext: canvas.getContext('2d'), viewport: vp }).promise;
    return new Promise((res) => canvas.toBlob(res, 'image/jpeg', 0.88));
  });
  return { count: doc.numPages, comicInfo: null, cache, close: () => doc.destroy() };
}

async function openImage(blob) {
  const cache = pageCache(async () => blob);
  return { count: 1, comicInfo: null, cache };
}

/** Retorna { count, comicInfo, page(i) -> objectURL, trim(i), close() } */
export async function openBook(blob) {
  const kind = await sniff(blob);
  let book;
  if (kind === 'zip') book = await openZip(blob);
  else if (kind === 'rar' || kind === '7z') book = await openLibarchive(blob);
  else if (kind === 'pdf') book = await openPdf(blob);
  else if (kind === 'image') book = await openImage(blob);
  else throw new Error('Formato não reconhecido. Use CBZ, CBR, CB7, ZIP, RAR, PDF ou imagem.');
  if (!book.count) throw new Error('Nenhuma página de imagem encontrada no arquivo.');
  return {
    format: kind,
    count: book.count,
    comicInfo: book.comicInfo,
    page: (i) => book.cache.get(i),
    trim: (i) => book.cache.trim(i),
    close: () => { book.cache.close(); try { book.close?.(); } catch { /* ignorado */ } },
  };
}

/** Gera uma miniatura JPEG (data URL) a partir de uma URL de imagem. */
export function makeThumb(url, width = 320) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const scale = width / img.naturalWidth;
      const c = document.createElement('canvas');
      c.width = width;
      c.height = Math.round(img.naturalHeight * scale);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      resolve(c.toDataURL('image/jpeg', 0.78));
    };
    img.onerror = () => reject(new Error('Falha ao gerar capa'));
    img.src = url;
  });
}
