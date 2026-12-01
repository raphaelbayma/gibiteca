// Detector de quadros para o Guided View.
//
// 1. Reduz a página para ~720 px e aprende a cor do papel/sarjeta pela margem da própria página
//    (papel amarelado, bege, rosado ou fundo preto — não precisa ser branco).
// 2. Marca cada pixel como "fundo" (parecido com a sarjeta) ou "conteúdo".
// 3. Corte recursivo (XY-cut): procura sarjetas horizontais que atravessem a região inteira; se não
//    houver, verticais. Cada pedaço é cortado de novo, até não haver mais sarjetas. Isso resolve
//    layouts aninhados (um quadro alto ao lado de dois empilhados, faixas com números diferentes
//    de quadros etc.) e já devolve tudo na ordem de leitura (direita→esquerda em mangá).
// 4. Uma faixa clara DENTRO de um quadro (céu, parede branca) não vira sarjeta: as bordas do quadro
//    atravessam essa faixa de cima a baixo, e o detector rejeita cortes assim.
// 5. Página sem sarjetas (splash, arte sangrada) vira um quadro só — nunca uma grade inventada.
//
// Entrada: <img> carregado. Saída: [{x, y, w, h}] em pixels da imagem natural, em ordem de leitura.

const ANALYSIS_MAX = 720;   // maior lado do canvas de análise
const MAX_DEPTH = 7;        // profundidade máxima do corte recursivo

export function detectPanels(img, { rtl = false, debug = false } = {}) {
  const nw = img.naturalWidth || img.width;
  const nh = img.naturalHeight || img.height;
  if (!nw || !nh) return debug ? { panels: [], reason: 'sem dimensões' } : [];
  const k = Math.min(1, ANALYSIS_MAX / Math.max(nw, nh));
  const W = Math.max(40, Math.round(nw * k));
  const H = Math.max(40, Math.round(nh * k));
  let data;
  try {
    const cv = document.createElement('canvas');
    cv.width = W; cv.height = H;
    const ctx = cv.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(img, 0, 0, W, H);
    data = ctx.getImageData(0, 0, W, H).data;
  } catch {
    // Imagem de outra origem sem CORS: não dá para ler os pixels. Página inteira como um quadro.
    const whole = [{ x: 0, y: 0, w: nw, h: nh }];
    return debug ? { panels: whole, reason: 'pixels ilegíveis' } : whole;
  }

  let best = null;
  const tried = [];
  for (const bg of backgroundCandidates(data, W, H)) {
    const mask = buildMask(data, W, H, bg);
    const ctx = { mask, W, H, rtl, minGutter: Math.max(2, Math.round(Math.min(W, H) * 0.004)) };
    ctx.integral = integralOf(mask, W, H);
    const trimmed = trim(ctx, { x0: 0, y0: 0, x1: W, y1: H });
    if (!trimmed) continue;
    // Sombra da lombada, borda escurecida do scan ou moldura em volta da página: tira antes de cortar.
    const page = trim(ctx, stripEdges(ctx, trimmed)) || trimmed;
    const boxes = cleanup(xyCut(ctx, page, 0), ctx, W, H);
    // Qualidade: quadros de verdade têm conteúdo nas quatro bordas (moldura ou arte até a beira).
    // Recortes entre manchas de uma arte sangrada não têm — isso evita "quadros" falsos em splash.
    const covers = boxes.map((b) => edgeCoverage(ctx, b));
    // Aceita o recorte se a página, no geral, tem molduras (mediana ≥ 0,48). Um quadro com balão
    // vazando pela borda tem nota baixa, mas não derruba os outros.
    const median = [...covers].sort((a, b) => a - b)[Math.floor(covers.length / 2)] || 0;
    // Quadros reais ladrilham a página (ocupam quase toda a área útil); recortes entre manchas não.
    const pageArea = (page.x1 - page.x0) * (page.y1 - page.y0);
    const tiling = boxes.reduce((s, b) => s + (b.x1 - b.x0) * (b.y1 - b.y0), 0) / pageArea;
    const score = boxes.length > 1 && (median >= 0.48 || tiling >= 0.72) ? boxes.length : 0;
    if (debug) tried.push({ bg: [bg.r, bg.g, bg.b].map(Math.round), tol: Math.round(bg.tol), n: boxes.length, covers: covers.map((c) => +c.toFixed(2)), tiling: +tiling.toFixed(2), score });
    if (!best || score > best.score) best = { boxes: score ? boxes : [page], score, bg, page };
    if (score >= 3) break; // a cor do papel funcionou; não precisa tentar as reservas
  }

  let boxes = best?.boxes || [];
  if (!boxes.length) boxes = [{ x0: 0, y0: 0, x1: W, y1: H }];
  const sx = nw / W;
  const sy = nh / H;
  const panels = boxes.map((b) => ({
    x: Math.max(0, Math.round(b.x0 * sx)),
    y: Math.max(0, Math.round(b.y0 * sy)),
    w: Math.min(nw, Math.round((b.x1 - b.x0) * sx)),
    h: Math.min(nh, Math.round((b.y1 - b.y0) * sy)),
  }));
  return debug ? { panels, bg: best?.bg, analysis: { W, H }, tried } : panels;
}

// ---------------------------------------------------------------------------------------
// Cor do fundo: a cor mais comum na moldura externa da página (+ branco e preto como reservas).
function backgroundCandidates(d, W, H) {
  const band = Math.max(2, Math.round(Math.min(W, H) * 0.02));
  const bins = new Map();
  const add = (i) => {
    const r = d[i], g = d[i + 1], b = d[i + 2];
    const key = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4);
    let e = bins.get(key);
    if (!e) { e = { n: 0, r: 0, g: 0, b: 0 }; bins.set(key, e); }
    e.n++; e.r += r; e.g += g; e.b += b;
  };
  for (let y = 0; y < H; y++) {
    const edge = y < band || y >= H - band;
    for (let x = 0; x < W; x++) {
      if (edge || x < band || x >= W - band) add((y * W + x) * 4);
    }
  }
  const sorted = [...bins.values()].sort((a, b) => b.n - a.n);
  const out = [];
  const total = sorted.reduce((s, e) => s + e.n, 0);
  // Junta o bin dominante com vizinhos parecidos (papel tem variação de tom).
  if (sorted.length) {
    const top = sorted[0];
    const c = { r: top.r / top.n, g: top.g / top.n, b: top.b / top.n };
    let n = 0, r = 0, g = 0, b = 0;
    for (const e of sorted) {
      const er = e.r / e.n, eg = e.g / e.n, eb = e.b / e.n;
      if (Math.max(Math.abs(er - c.r), Math.abs(eg - c.g), Math.abs(eb - c.b)) <= 28) { n += e.n; r += e.r; g += e.g; b += e.b; }
    }
    if (n / total > 0.18) out.push({ r: r / n, g: g / n, b: b / n, tol: 0 });
  }
  out.push({ r: 250, g: 250, b: 250, tol: 0 }, { r: 8, g: 8, b: 8, tol: 0 });
  // Tolerância: quanto o papel varia (manchas, amarelado, ruído de JPEG) na própria moldura.
  for (const c of out) c.tol = toleranceFor(d, W, H, band, c);
  return out;
}

function toleranceFor(d, W, H, band, c) {
  const dists = [];
  for (let y = 0; y < H; y += 2) {
    const edge = y < band || y >= H - band;
    for (let x = 0; x < W; x += 2) {
      if (!(edge || x < band || x >= W - band)) continue;
      const i = (y * W + x) * 4;
      const dd = Math.max(Math.abs(d[i] - c.r), Math.abs(d[i + 1] - c.g), Math.abs(d[i + 2] - c.b));
      if (dd < 70) dists.push(dd);
    }
  }
  if (!dists.length) return 30;
  dists.sort((a, b) => a - b);
  const p90 = dists[Math.floor(dists.length * 0.9)];
  return Math.min(62, Math.max(26, p90 + 14));
}

/** 1 = fundo (sarjeta/papel), 0 = conteúdo. Remove pontinhos isolados (poeira do scan). */
function buildMask(d, W, H, c) {
  const m = new Uint8Array(W * H);
  for (let p = 0, i = 0; p < W * H; p++, i += 4) {
    const dd = Math.max(Math.abs(d[i] - c.r), Math.abs(d[i + 1] - c.g), Math.abs(d[i + 2] - c.b));
    m[p] = dd <= c.tol ? 1 : 0;
  }
  // Poeira: pixel de conteúdo com no máximo 1 vizinho de conteúdo vira fundo.
  const out = m.slice();
  for (let y = 1; y < H - 1; y++) {
    for (let x = 1; x < W - 1; x++) {
      const p = y * W + x;
      if (m[p]) continue;
      const nbr = 8 - (m[p - 1] + m[p + 1] + m[p - W] + m[p + W] + m[p - W - 1] + m[p - W + 1] + m[p + W - 1] + m[p + W + 1]);
      if (nbr <= 1) out[p] = 1;
    }
  }
  return out;
}

/** Imagem integral do CONTEÚDO (0 do mask) para contar conteúdo em retângulos em O(1). */
function integralOf(mask, W, H) {
  const S = new Uint32Array((W + 1) * (H + 1));
  for (let y = 0; y < H; y++) {
    let row = 0;
    for (let x = 0; x < W; x++) {
      row += 1 - mask[y * W + x];
      S[(y + 1) * (W + 1) + x + 1] = S[y * (W + 1) + x + 1] + row;
    }
  }
  return S;
}
function contentIn(ctx, x0, y0, x1, y1) {
  const S = ctx.integral, w = ctx.W + 1;
  return S[y1 * w + x1] - S[y0 * w + x1] - S[y1 * w + x0] + S[y0 * w + x0];
}

/** Encolhe a região até o conteúdo (tira margens de papel). */
function trim(ctx, r) {
  const minRow = Math.max(1, Math.round((r.x1 - r.x0) * 0.006));
  const minCol = Math.max(1, Math.round((r.y1 - r.y0) * 0.006));
  let { x0, y0, x1, y1 } = r;
  while (y0 < y1 && contentIn(ctx, x0, y0, x1, y0 + 1) <= minRow) y0++;
  while (y1 > y0 && contentIn(ctx, x0, y1 - 1, x1, y1) <= minRow) y1--;
  while (x0 < x1 && contentIn(ctx, x0, y0, x0 + 1, y1) <= minCol) x0++;
  while (x1 > x0 && contentIn(ctx, x1 - 1, y0, x1, y1) <= minCol) x1--;
  if (x1 - x0 < 8 || y1 - y0 < 8) return null;
  return { x0, y0, x1, y1 };
}

/**
 * Tira faixas grudadas nas bordas da página (sombra da lombada, borda escura do scan, moldura em volta
 * de tudo): uma faixa de conteúdo junto à beira, seguida de margem de papel. Sem isso, essas faixas
 * "atravessam" todas as sarjetas e a página inteira parece um quadro só.
 */
function stripEdges(ctx, r) {
  const out = { ...r };
  const w = r.x1 - r.x0, h = r.y1 - r.y0;
  // A partir de uma beira, procura a primeira MARGEM de papel (linhas quase vazias) dentro de uma
  // distância limite e corta onde o conteúdo recomeça depois dela — não importa a largura da faixa
  // escura antes (sombra da lombada, papel envelhecido, moldura). Se a beira já começa em papel, o
  // corte cai na borda do primeiro quadro (inofensivo). Se não houver margem (quadro sangrado), nada muda.
  const side = (from, step, limit, frac) => {
    let run = 0;
    let sawContent = false;
    for (let n = 0, p = from; n <= limit; n++, p += step) {
      if (frac(p) <= 0.02) { run++; continue; }
      if (sawContent && run >= ctx.minGutter) return p;
      sawContent = true;
      run = 0;
    }
    return null;
  };
  const colFrac = (x) => contentIn(ctx, x, r.y0, x + 1, r.y1) / h;
  const rowFrac = (y) => contentIn(ctx, r.x0, y, r.x1, y + 1) / w;
  // Laterais: até 12% (sombra da lombada costuma ser larga). Topo e pé: até 6%, para não morder céu claro.
  const L = side(r.x0, 1, Math.round(w * 0.12), colFrac); if (L != null) out.x0 = L;
  const R = side(r.x1 - 1, -1, Math.round(w * 0.12), colFrac); if (R != null) out.x1 = R + 1;
  const T = side(r.y0, 1, Math.round(h * 0.06), rowFrac); if (T != null) out.y0 = T;
  const B = side(r.y1 - 1, -1, Math.round(h * 0.06), rowFrac); if (B != null) out.y1 = B + 1;
  return out.x1 - out.x0 > w * 0.7 && out.y1 - out.y0 > h * 0.8 ? out : r;
}

/**
 * "Moldura" do quadro: em cada um dos 4 lados, a linha mais cheia de conteúdo entre as 4 mais externas
 * (a borda desenhada do quadro, ou a arte que vai até a beira). Média dos 4 lados, de 0 a 1.
 * Quadro real ≈ 0,8–1. Recorte entre manchas de uma arte sangrada ≈ 0,1–0,3.
 * (A média de uma faixa não serve: em gibi antigo, as áreas claras do quadro são o próprio papel.)
 */
function edgeCoverage(ctx, b) {
  const w = b.x1 - b.x0, h = b.y1 - b.y0;
  if (w < 6 || h < 6) return 0;
  let top = 0, bot = 0, lef = 0, rig = 0;
  for (let t = 0; t < 4; t++) {
    top = Math.max(top, contentIn(ctx, b.x0, b.y0 + t, b.x1, b.y0 + t + 1) / w);
    bot = Math.max(bot, contentIn(ctx, b.x0, b.y1 - t - 1, b.x1, b.y1 - t) / w);
    lef = Math.max(lef, contentIn(ctx, b.x0 + t, b.y0, b.x0 + t + 1, b.y1) / h);
    rig = Math.max(rig, contentIn(ctx, b.x1 - t - 1, b.y0, b.x1 - t, b.y1) / h);
  }
  return (top + bot + lef + rig) / 4;
}

// ---------------------------------------------------------------------------------------
// Corte recursivo
function xyCut(ctx, r, depth) {
  if (depth >= MAX_DEPTH) return [r];
  const rows = cutsAlong(ctx, r, 'h');
  if (rows.length) return splitAt(ctx, r, rows, 'h').flatMap((b) => xyCut(ctx, b, depth + 1));
  const cols = cutsAlong(ctx, r, 'v');
  if (cols.length) {
    const parts = splitAt(ctx, r, cols, 'v');
    if (ctx.rtl) parts.reverse();
    const subs = parts.map((b) => xyCut(ctx, b, depth + 1));
    return byRowsIfAligned(subs);
  }
  return [r];
}

/**
 * Colunas lado a lado com faixas desalinhadas (sarjetas em alturas um pouco diferentes) se leem
 * linha a linha, não coluna a coluna: 1 2 / 3 4, e não 1 3 / 2 4. Só intercala se todas as colunas
 * tiverem o mesmo número de quadros e o i-ésimo quadro de cada uma estiver na mesma altura.
 * Um quadro alto ao lado de dois empilhados (contagens diferentes) continua coluna a coluna.
 */
function byRowsIfAligned(subs) {
  const n = subs[0].length;
  const aligned = subs.length > 1 && n > 1 && subs.every((s) => s.length === n)
    && subs.every((s) => s.every((b, i) => vOverlap(b, subs[0][i]) >= 0.4));
  if (!aligned) return subs.flat();
  const out = [];
  for (let i = 0; i < n; i++) for (const s of subs) out.push(s[i]);
  return out;
}
function vOverlap(a, b) {
  const o = Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0);
  return o <= 0 ? 0 : o / Math.min(a.y1 - a.y0, b.y1 - b.y0);
}

function splitAt(ctx, r, cuts, dir) {
  const parts = [];
  let start = dir === 'h' ? r.y0 : r.x0;
  const end = dir === 'h' ? r.y1 : r.x1;
  for (const c of [...cuts, end]) {
    const part = dir === 'h' ? { x0: r.x0, x1: r.x1, y0: start, y1: c } : { y0: r.y0, y1: r.y1, x0: start, x1: c };
    const t = trim(ctx, part);
    if (t) parts.push(t);
    start = c;
  }
  return parts;
}

/**
 * Posições de corte ao longo de um eixo ('h' = linhas horizontais, cortes em y; 'v' = colunas, cortes em x).
 * Uma linha é "livre" se quase não tem conteúdo — ou se o conteúdo é um único trecho curto (um balão
 * ou um braço que invade a sarjeta). Uma sequência de linhas livres vira sarjeta se nenhuma borda de
 * quadro a atravessa de ponta a ponta (isso separa sarjetas de faixas claras dentro de um quadro).
 */
function cutsAlong(ctx, r, dir) {
  const { mask, W } = ctx;
  const along = dir === 'h' ? r.y1 - r.y0 : r.x1 - r.x0;   // comprimento do eixo que cortamos
  const across = dir === 'h' ? r.x1 - r.x0 : r.y1 - r.y0;  // comprimento de cada linha
  if (along < 30 || across < 20) return [];
  const pix = dir === 'h' ? (i, j) => mask[(r.y0 + i) * W + r.x0 + j] : (i, j) => mask[(r.y0 + j) * W + r.x0 + i];

  // Tolerância à inclinação do scan: a sarjeta "anda" alguns pixels ao longo da página, e nenhuma linha
  // perfeitamente reta cabe dentro dela. Um ponto conta como livre se houver papel a até k pixels dele,
  // na mesma coluna (ao longo do eixo do corte). Bordas laterais de quadro, que são contínuas nesse eixo,
  // continuam contando como conteúdo — e o teste "crossed" segue usando a máscara exata.
  const k = Math.max(2, Math.min(6, Math.round(across * 0.009)));
  const near = new Uint8Array(along * across);
  for (let j = 0; j < across; j++) {
    let last = -1e9;
    for (let i = 0; i < along; i++) { if (pix(i, j)) last = i; if (i - last <= k) near[i * across + j] = 1; }
    last = 1e9;
    for (let i = along - 1; i >= 0; i--) { if (pix(i, j)) last = i; if (last - i <= k) near[i * across + j] = 1; }
  }

  // Interior de quadro: as DUAS laterais da região têm uma borda vertical contínua (±2 px, máscara exata)
  // passando por esta linha. Isso impede que a sarjeta "emende" no interior claro do quadro seguinte
  // (céu, fundo branco de mangá) e o corte caia no meio do quadro.
  const edge = Math.max(3, Math.round(across * 0.06));
  const vline = (i, j) => {
    for (let d = -2; d <= 2; d++) { const ii = i + d; if (ii < 0 || ii >= along || pix(ii, j)) return false; }
    return true;
  };
  const interior = (i) => {
    let a = false, b = false;
    for (let j = 0; j < edge && !a; j++) a = vline(i, j);
    if (!a) return false;
    for (let j = across - edge; j < across && !b; j++) b = vline(i, j);
    return b;
  };

  const free = new Uint8Array(along);
  for (let i = 0; i < along; i++) {
    if (interior(i)) continue;
    let content = 0, seg = 0, segs = 0, maxSeg = 0;
    const row = i * across;
    for (let j = 0; j < across; j++) {
      if (!near[row + j]) { content++; seg++; } else if (seg) { if (seg >= 3) { segs++; maxSeg = Math.max(maxSeg, seg); } seg = 0; }
    }
    if (seg >= 3) { segs++; maxSeg = Math.max(maxSeg, seg); }
    const frac = content / across;
    // Livre: quase sem conteúdo, ou só um trecho (balão, braço, efeito) que invade a sarjeta.
    free[i] = frac <= 0.03 || (segs === 1 && maxSeg <= across * 0.38 && (content - maxSeg) <= across * 0.02) ? 1 : 0;
  }

  // Sequências de linhas livres (ignorando as pontas, que o trim já tirou).
  const cuts = [];
  let i = 0;
  while (i < along) {
    if (!free[i]) { i++; continue; }
    let j = i;
    while (j < along && free[j]) j++;
    const len = j - i;
    if (i > 0 && j < along && len >= ctx.minGutter && !crossed(pix, i, j, across, k, along)) cuts.push(i + Math.floor(len / 2));
    i = j;
  }
  if (!cuts.length) return [];
  return pruneCuts(ctx, r, dir, cuts, along);
}

/**
 * Alguma linha de conteúdo atravessa a sarjeta inteira (e um pouco além) nas duas pontas? Então é um quadro.
 * A janela é alargada em k px para cada lado: numa página torta, a sarjeta verdadeira passa por essa
 * janela em todas as colunas (então nenhuma coluna é "só conteúdo"), mas a borda lateral de um quadro
 * continua sendo conteúdo de ponta a ponta.
 */
function crossed(pix, i0, i1, across, k = 1, along = Infinity) {
  const a = Math.max(0, i0 - k);
  const b = Math.min(along, i1 + k);
  const spans = [];
  let run = 0, runStart = 0;
  for (let j = 0; j <= across; j++) {
    let through = j < across;
    if (through) for (let i = a; i < b && through; i++) { if (pix(i, j)) through = false; }
    if (through) { if (!run) runStart = j; run++; } else if (run) { spans.push([runStart, run]); run = 0; }
  }
  if (!spans.length) return false;
  // Um objeto fino (vara, rabicho de balão) vira vários fiapos na máscara: junta trechos a até 6 px.
  for (let n = spans.length - 1; n > 0; n--) {
    const [ps, pl] = spans[n - 1];
    const [cs, cl] = spans[n];
    if (cs - (ps + pl) <= 6) spans.splice(n - 1, 2, [ps, cs + cl - ps]);
  }
  const edge = Math.max(3, across * 0.06);
  const atStart = spans.some(([s]) => s <= edge);
  const atEnd = spans.some(([s, l]) => s + l >= across - edge);
  // Bordas do quadro dos dois lados → é o interior de um quadro, não uma sarjeta.
  if (atStart && atEnd) return true;
  // Muitas linhas cruzando (arte contínua) também não é sarjeta. Um único balão cruzando, sim.
  return spans.length > 2 || spans.reduce((s, [, l]) => s + l, 0) > across * 0.38;
}

/** Remove cortes que gerariam pedaços pequenos demais ou vazios. */
function pruneCuts(ctx, r, dir, cuts, along) {
  const minBand = Math.max(14, Math.round(Math.min(ctx.W, ctx.H) * 0.05));
  let list = [...cuts];
  for (let guard = 0; guard < 20; guard++) {
    const edges = [0, ...list, along];
    let worst = -1, worstSize = Infinity;
    for (let n = 0; n < edges.length - 1; n++) {
      const a = edges[n], b = edges[n + 1];
      const size = b - a;
      const box = dir === 'h' ? [r.x0, r.y0 + a, r.x1, r.y0 + b] : [r.x0 + a, r.y0, r.x0 + b, r.y1];
      const area = (box[2] - box[0]) * (box[3] - box[1]);
      const dens = area ? contentIn(ctx, ...box) / area : 0;
      if ((size < minBand || dens < 0.04) && size < worstSize) { worst = n; worstSize = size; }
    }
    if (worst < 0) break;
    // Junta o pedaço ruim com o vizinho: remove o corte de um dos lados.
    const cutIdx = worst === 0 ? 0 : worst === edges.length - 2 ? worst - 1 : (edges[worst] - edges[worst - 1] < edges[worst + 2] - edges[worst + 1] ? worst - 1 : worst);
    list.splice(cutIdx, 1);
    if (!list.length) break;
  }
  return list.map((c) => (dir === 'h' ? r.y0 + c : r.x0 + c));
}

/**
 * Tira o que não é quadro: número de página, rodapé ("DELL COMICS ARE GOOD COMICS"), sujeira.
 * Faixas finas e largas (uma linha de texto) e pedaços minúsculos saem; o resto fica.
 */
function cleanup(boxes, ctx, W, H) {
  const page = W * H;
  return boxes.filter((b) => {
    const w = b.x1 - b.x0, h = b.y1 - b.y0;
    if (w * h < page * 0.015 || w < W * 0.08 || h < H * 0.035) return false;
    const frame = edgeCoverage(ctx, b);
    // Linha de texto solta: bem mais larga que alta, pouca área e sem moldura.
    if (h < H * 0.06 && w / h > 5 && frame < 0.5) return false;
    // Pedaço pequeno sem moldura nenhuma: sombra da beira do scan, texto de título, mancha.
    if (w * h < page * 0.05 && frame < 0.3) return false;
    return true;
  });
}
