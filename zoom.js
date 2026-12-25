// zoom.js — la page filigranée en plein écran, pour juger la lisibilité : pincer ou double appui pour zoomer,
// glisser pour se déplacer, balayer pour changer de page (molette, + / − et flèches sur ordinateur).

import { rendrePage, liberer } from './moteur.js';
import { apercu as filigranerApercu } from './calcul.js';
import { $, etat } from './etat.js';

const DPI = 200, MAX = 5;
let source = null;       // { page() → page à rendre, texte(), changer(sens) → bool, titre() }
let rapport = 1;         // hauteur / largeur de la page
let k = 1, x = 0, y = 0; // zoom, décalage du centre de la page par rapport au centre du cadre
let demande = 0;

/** Ouvre la page affichée ; `image` = l'aperçu déjà calculé, montré en attendant la version fine. */
export function ouvrirZoom(s, image) {
  if ($('zoom').open) return;
  source = s;
  $('zoom').showModal();
  if (image) poser(image);
  recentrer();
  rendre();
}

function poser(image) {
  const c = $('zoom-page');
  c.width = image.width;
  c.height = image.height;
  c.getContext('2d').drawImage(image, 0, 0);
  rapport = image.height / image.width;
  placer();
}

async function rendre() {
  const n = ++demande;
  const { texte, pos } = { texte: source.texte(), pos: etat.page };
  $('zoom-num').textContent = source.titre();
  $('zoom-calcul').hidden = false;
  try {
    const base = await rendrePage(source.page(), DPI);
    if (n !== demande) { liberer(base); return; }
    const r = await filigranerApercu(base, texte, etat.R, etat.graine, pos, DPI);
    liberer(base);
    if (n === demande && $('zoom').open) poser(r.image);
    r.image.close?.();
  } catch { /* l'aperçu de départ reste affiché */ }
  if (n === demande) $('zoom-calcul').hidden = true;
}

function changerPage(sens) {
  if (!source.changer(sens)) return;
  recentrer();
  rendre();
}

function recentrer() { k = 1; x = 0; y = 0; placer(); }

/** Taille de la page à zoom 1 : entière dans le cadre. */
function ajustee() {
  const cadre = $('zoom-cadre');
  const l = Math.min(cadre.clientWidth, cadre.clientHeight / rapport);
  return { l, h: l * rapport, L: cadre.clientWidth, H: cadre.clientHeight };
}

function placer() {
  const { l, h, L, H } = ajustee();
  const mx = Math.max(0, (l * k - L) / 2), my = Math.max(0, (h * k - H) / 2);
  x = Math.max(-mx, Math.min(mx, x));
  y = Math.max(-my, Math.min(my, y));
  const s = $('zoom-page').style;
  s.setProperty('width', `${l}px`);
  s.setProperty('height', `${h}px`);
  s.setProperty('transform', `translate(${x}px, ${y}px) scale(${k})`);
}

/** Zoome en gardant sous le doigt (ou la souris) le même point de la page. */
function zoomer(vers, px = 0, py = 0) {
  const n = Math.max(1, Math.min(MAX, vers));
  x = px - (px - x) * n / k;
  y = py - (py - y) * n / k;
  k = n;
  placer();
}

function depuisCentre(e) {
  const r = $('zoom-cadre').getBoundingClientRect();
  return { x: e.clientX - r.left - r.width / 2, y: e.clientY - r.top - r.height / 2 };
}

export function brancherZoom() {
  const cadre = $('zoom-cadre'), doigts = new Map();
  let depart = null, dernier = null;  // début du geste à un doigt ; dernier appui bref

  cadre.addEventListener('pointerdown', e => {
    if (e.button !== 0) return;
    cadre.setPointerCapture(e.pointerId);
    doigts.set(e.pointerId, depuisCentre(e));
    depart = doigts.size === 1 ? { ...depuisCentre(e), t: performance.now() } : null;
  });
  cadre.addEventListener('pointermove', e => {
    const avant = doigts.get(e.pointerId);
    if (!avant) return;
    const p = depuisCentre(e);
    if (doigts.size === 2) {
      const autre = [...doigts].find(([id]) => id !== e.pointerId)[1];
      const d0 = Math.hypot(avant.x - autre.x, avant.y - autre.y), d1 = Math.hypot(p.x - autre.x, p.y - autre.y);
      x += (p.x - avant.x) / 2;
      y += (p.y - avant.y) / 2;
      zoomer(k * d1 / Math.max(1, d0), (p.x + autre.x) / 2, (p.y + autre.y) / 2);
    } else if (k > 1) {
      x += p.x - avant.x;
      y += p.y - avant.y;
      placer();
    }
    doigts.set(e.pointerId, p);
  });
  const fin = e => {
    if (!doigts.delete(e.pointerId) || !depart || e.type === 'pointercancel') return;
    const p = depuisCentre(e), dx = p.x - depart.x, dy = p.y - depart.y;
    if (Math.hypot(dx, dy) < 10 && performance.now() - depart.t < 400) {
      // deux appuis rapprochés au même endroit : zoom sur ce point, ou retour à la page entière
      if (dernier && performance.now() - dernier.t < 350 && Math.hypot(p.x - dernier.x, p.y - dernier.y) < 40) {
        zoomer(k > 1 ? 1 : 2.5, p.x, p.y);
        dernier = null;
      } else dernier = { ...p, t: performance.now() };
    } else if (k === 1 && e.pointerType !== 'mouse' && Math.abs(dx) > 50 && Math.abs(dx) > 1.5 * Math.abs(dy)) {
      changerPage(dx < 0 ? 1 : -1);
    }
    depart = null;
  };
  cadre.addEventListener('pointerup', fin);
  cadre.addEventListener('pointercancel', fin);

  // pavé tactile : pincer = molette + ctrl ; deux doigts = se déplacer. Souris : ⌘ ou Ctrl + molette
  cadre.addEventListener('wheel', e => {
    e.preventDefault();
    if (e.ctrlKey || e.metaKey) {
      const p = depuisCentre(e);
      zoomer(k * Math.exp(-Math.max(-50, Math.min(50, e.deltaY)) * 0.01), p.x, p.y);
    } else { x -= e.deltaX; y -= e.deltaY; placer(); }
  }, { passive: false });
  cadre.addEventListener('gesturestart', e => e.preventDefault());  // Safari : pas de zoom de toute la page

  $('zoom').addEventListener('keydown', e => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const action = {
      ArrowLeft: () => changerPage(-1), ArrowRight: () => changerPage(1),
      '+': () => zoomer(k * 1.5), '=': () => zoomer(k * 1.5), '-': () => zoomer(k / 1.5), 0: () => recentrer(),
    }[e.key];
    if (action) { e.preventDefault(); action(); }
  });
  $('zoom-plus').addEventListener('click', () => zoomer(k * 1.5));
  $('zoom-moins').addEventListener('click', () => zoomer(k / 1.5));
  $('zoom-fermer').addEventListener('click', () => $('zoom').close());
  $('zoom').addEventListener('close', () => {
    demande++;
    doigts.clear();
    $('zoom-calcul').hidden = true;
    liberer($('zoom-page'));  // rend la mémoire (iPhone)
  });
  addEventListener('resize', () => { if ($('zoom').open) placer(); });
}
