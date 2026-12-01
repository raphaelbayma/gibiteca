// Utilidades de interface.
import { store } from './store.js';

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function fmtBytes(n) {
  if (!n) return '0 B';
  const u = ['B', 'KB', 'MB', 'GB'];
  const i = Math.min(u.length - 1, Math.floor(Math.log(n) / Math.log(1024)));
  return `${(n / 1024 ** i).toFixed(i ? 1 : 0)} ${u[i]}`;
}

export const fmtDate = (d) => (d ? new Date(d).toLocaleDateString('pt-BR', { day: '2-digit', month: 'short', year: 'numeric' }) : '');

export function toast(html, { kind = '', timeout = 4200 } = {}) {
  const box = document.getElementById('toasts');
  const el = document.createElement('div');
  el.className = `toast ${kind}`;
  el.innerHTML = html;
  box.appendChild(el);
  while (box.children.length > 3) box.firstElementChild.remove();
  requestAnimationFrame(() => el.classList.add('in'));
  setTimeout(() => { el.classList.remove('in'); setTimeout(() => el.remove(), 300); }, timeout);
}

export const enc = encodeURIComponent;
export const catHref = (dim, value) => `#/c/${enc(dim)}/${enc(value)}`;

// Cor estável a partir do texto (capas sem imagem).
export function hue(s) {
  let h = 0;
  for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) % 360;
  return h;
}

export function coverHtml(it, cls = '') {
  if (it.cover) return `<div class="cover ${cls}"><img src="${esc(it.cover)}" alt="" loading="lazy" referrerpolicy="no-referrer"></div>`;
  const h = hue(it.series || it.title);
  return `<div class="cover ph ${cls}" style="--h:${h}"><span>${esc(it.series || it.title)}</span>${it.number != null ? `<b>#${esc(it.number)}</b>` : it.volume != null ? `<b>vol. ${esc(it.volume)}</b>` : ''}</div>`;
}

export function pct(it) {
  const p = store.progress(it.id);
  if (!p) return 0;
  if (p.finished) return 100;
  const total = p.pageCount || it.pageCount;
  return total ? Math.round(((p.maxPage + 1) / total) * 100) : 0;
}

export function card(it, { sub } = {}) {
  const p = store.progress(it.id);
  const pc = pct(it);
  const badge = p?.finished ? '<span class="badge done" title="Concluído">✓</span>' : '';
  return `<a class="card" href="#/item/${enc(it.id)}">
    ${coverHtml(it)}${badge}
    ${pc && !p?.finished ? `<div class="pbar"><i style="width:${pc}%"></i></div>` : ''}
    <div class="ct">${esc(it.title)}</div>
    ${sub ? `<div class="cs">${esc(sub)}</div>` : ''}
  </a>`;
}

export function row(title, items, { href, sub } = {}) {
  if (!items.length) return '';
  return `<section class="row">
    <div class="row-h"><h2>${esc(title)}</h2>${href ? `<a href="${href}" class="more">Ver tudo</a>` : ''}</div>
    <div class="scroller">${items.map((it) => card(it, { sub: sub?.(it) })).join('')}</div>
  </section>`;
}

export function chips(dim, values) {
  return (values || []).map((v) => `<a class="chip" href="${catHref(dim, v)}">${esc(v)}</a>`).join('');
}

export function empty(title, text, actions = '') {
  return `<div class="empty"><h2>${esc(title)}</h2><p>${text}</p>${actions}</div>`;
}
