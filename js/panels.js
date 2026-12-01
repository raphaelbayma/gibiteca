// Detector de painéis: separa uma página de HQ em quadros para o Guided View.
// Heurística: em um canvas reduzido, procura faixas de pixels quase todos brancos
// (ou todos pretos, para páginas de fundo escuro); essas faixas são as "sarjetas"
// entre os painéis. Separa linhas por faixas horizontais e, dentro de cada linha,
// colunas por faixas verticais. Depois ordena na ordem de leitura.
//
// Entradas: elemento <img> já carregado.
// Saída: [{x, y, w, h}] em pixels da imagem natural, na ordem de leitura.

const MAX_DIM = 400;              // tamanho máximo do canvas de análise
const GUTTER_THRESHOLD = 0.985;   // fração de pixels "quase brancos" para contar como sarjeta
const MIN_GUTTER_FRAC = 0.012;    // sarjeta mínima: 1,2% da dimensão
const MIN_PANEL_FRAC = 0.08;      // painel mínimo: 8% da dimensão
const WHITE_THR = 232;            // RGB médio acima disto = "quase branco"
const BLACK_THR = 32;             // RGB médio abaixo disto = "quase preto"

export function detectPanels(img, { rtl = false } = {}) {
  const nw = img.naturalWidth || img.width;
  const nh = img.naturalHeight || img.height;
  if (!nw || !nh) return [];
  const scale = Math.min(MAX_DIM / Math.max(nw, nh), 1);
  const w = Math.max(32, Math.round(nw * scale));
  const h = Math.max(32, Math.round(nh * scale));
  const cv = document.createElement('canvas');
  cv.width = w; cv.height = h;
  const ctx = cv.getContext('2d', { willReadFrequently: true });
  try { ctx.drawImage(img, 0, 0, w, h); }
  catch { return fallbackGrid(nw, nh, rtl); }
  let data;
  try { data = ctx.getImageData(0, 0, w, h).data; }
  catch { return fallbackGrid(nw, nh, rtl); }

  // Classifica cada pixel como 1 (quase branco OU quase preto = fundo/sarjeta) ou 0 (conteúdo).
  const isBg = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) {
    const r = data[i * 4]; const g = data[i * 4 + 1]; const b = data[i * 4 + 2];
    const avg = (r + g + b) / 3;
    isBg[i] = (avg > WHITE_THR || avg < BLACK_THR) ? 1 : 0;
  }
  // Linhas horizontais "vazias" (sarjeta horizontal).
  const rowBg = new Float32Array(h);
  for (let y = 0; y < h; y++) {
    let s = 0;
    for (let x = 0; x < w; x++) s += isBg[y * w + x];
    rowBg[y] = s / w;
  }
  const rowBands = splitBands(rowBg, h);
  if (!rowBands.length) return fallbackGrid(nw, nh, rtl);

  const panels = [];
  for (const [y0, y1] of rowBands) {
    // Dentro da faixa horizontal, procura colunas "vazias" para separar painéis em sequência.
    const bandH = y1 - y0;
    const colBg = new Float32Array(w);
    for (let x = 0; x < w; x++) {
      let s = 0;
      for (let y = y0; y < y1; y++) s += isBg[y * w + x];
      colBg[x] = s / bandH;
    }
    const colBands = splitBands(colBg, w);
    const parts = colBands.length ? colBands : [[0, w]];
    for (const [x0, x1] of parts) {
      // Reconverte para a escala natural.
      const scaleBack = { x: nw / w, y: nh / h };
      panels.push({
        x: Math.round(x0 * scaleBack.x),
        y: Math.round(y0 * scaleBack.y),
        w: Math.round((x1 - x0) * scaleBack.x),
        h: Math.round((y1 - y0) * scaleBack.y),
      });
    }
  }
  if (!panels.length) return fallbackGrid(nw, nh, rtl);

  // Ordem de leitura: cima para baixo, depois esquerda-para-direita (ou direita-para-esquerda em RTL).
  // Agrupa painéis que estão na "mesma linha": sobreposição vertical > 40%.
  const rows = [];
  for (const p of panels) {
    const row = rows.find((r) => overlapFrac(r.y0, r.y1, p.y, p.y + p.h) > 0.4);
    if (row) { row.list.push(p); row.y0 = Math.min(row.y0, p.y); row.y1 = Math.max(row.y1, p.y + p.h); }
    else rows.push({ y0: p.y, y1: p.y + p.h, list: [p] });
  }
  rows.sort((a, b) => a.y0 - b.y0);
  const ordered = [];
  for (const r of rows) {
    r.list.sort((a, b) => rtl ? (b.x - a.x) : (a.x - b.x));
    ordered.push(...r.list);
  }
  // Painéis pequenos demais (ruído) absorve no painel anterior.
  return mergeSmall(ordered, nw, nh);
}

/** Procura faixas de "fundo" num vetor normalizado e devolve as faixas de conteúdo (par [a,b]). */
function splitBands(vec, len) {
  const minGutter = Math.max(2, Math.round(len * MIN_GUTTER_FRAC));
  const minPanel = Math.max(10, Math.round(len * MIN_PANEL_FRAC));
  const bg = vec.map((v) => v >= GUTTER_THRESHOLD ? 1 : 0);
  const bands = [];
  let start = null;
  for (let i = 0; i < len; i++) {
    if (!bg[i] && start == null) start = i;
    else if (bg[i] && start != null) {
      let j = i; while (j < len && bg[j]) j++;
      if (j - i >= minGutter) {
        if (i - start >= minPanel) bands.push([start, i]);
        start = null; i = j - 1;
      }
    }
  }
  if (start != null && len - start >= minPanel) bands.push([start, len]);
  return bands;
}

function overlapFrac(a0, a1, b0, b1) {
  const o = Math.min(a1, b1) - Math.max(a0, b0);
  if (o <= 0) return 0;
  return o / Math.min(a1 - a0, b1 - b0);
}

function mergeSmall(panels, nw, nh) {
  const minA = nw * nh * 0.015; // área mínima: 1,5% da página
  const out = [];
  for (const p of panels) {
    if (p.w * p.h < minA && out.length) {
      const prev = out[out.length - 1];
      const x0 = Math.min(prev.x, p.x), y0 = Math.min(prev.y, p.y);
      const x1 = Math.max(prev.x + prev.w, p.x + p.w), y1 = Math.max(prev.y + prev.h, p.y + p.h);
      prev.x = x0; prev.y = y0; prev.w = x1 - x0; prev.h = y1 - y0;
    } else out.push(p);
  }
  return out;
}

/** Fallback: se não detectou nada, grade 2x3 em ordem Z (ou reversa para RTL). */
function fallbackGrid(nw, nh, rtl) {
  const cols = 2, rows = 3;
  const cw = Math.floor(nw / cols), ch = Math.floor(nh / rows);
  const out = [];
  for (let r = 0; r < rows; r++) {
    const row = [];
    for (let c = 0; c < cols; c++) row.push({ x: c * cw, y: r * ch, w: cw, h: ch });
    if (rtl) row.reverse();
    out.push(...row);
  }
  return out;
}
