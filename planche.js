// planche.js — planche des pages du fichier affiché : ordre, rotation, pages retirées.

import { tourner } from './moteur.js';
import { $, etat, nbPages, indices, pret, estRV, lotAffiche, tousLesDocs } from './etat.js';
import { vignette } from './lots.js';
import { majInterface, demanderApercu, afficherStatut } from './app.js';

function modifierDoc(docId, changement) {
  for (const d of tousLesDocs()) if (d.id === docId) changement(d);
  majInterface();
  demanderApercu();
}

export function pivoter(quarts) {
  const p = etat.pageChoisie;
  if (!p) return;
  modifierDoc(p.doc, d => { d.rot[p.index] = (((d.rot[p.index] || 0) + quarts) % 4 + 4) % 4; });
}

export function retirerOuRemettre() {
  const p = etat.pageChoisie;
  if (!p) return;
  modifierDoc(p.doc, d => {
    const gardees = indices(d);
    if (gardees.includes(p.index)) {
      if (gardees.length === 1) { afficherStatut('Une page au moins doit rester : retire plutôt le document (✕).', true); return; }
      d.choix = gardees.filter(i => i !== p.index);
    } else {
      // à sa place si l'ordre est celui d'origine, sinon à la fin
      const enOrdre = gardees.every((v, i) => i === 0 || gardees[i - 1] < v);
      const position = enOrdre ? gardees.findIndex(i => i > p.index) : -1;
      gardees.splice(position < 0 ? gardees.length : position, 0, p.index);
      d.choix = gardees.length === nbPages(d) && gardees.every((v, i) => v === i) ? null : gardees;
    }
  });
}

export function deplacerPage(sens) {
  const p = etat.pageChoisie;
  if (!p) return;
  modifierDoc(p.doc, d => {
    const gardees = indices(d);
    const de = gardees.indexOf(p.index), vers = de + sens;
    if (de < 0 || vers < 0 || vers >= gardees.length) return;
    [gardees[de], gardees[vers]] = [gardees[vers], gardees[de]];
    d.choix = gardees;
  });
}

const vignettesPages = new Map();  // « doc|index|quarts » → image (data URL)
const vignettesDemandees = new Set();
let glisse = null;         // page en cours de déplacement (voir brancherPlanche)
let aRedessiner = false;
let dernierAppui = 0;  // planche : heure du dernier appui sur une page

export function afficherPlanche() {
  if (glisse) { aRedessiner = true; return; }  // redessiner sous le doigt ferait perdre le geste
  const lot = lotAffiche();
  const planche = $('planche');
  if (!lot || !pret(lot)) { planche.replaceChildren(); return; }
  const elements = [];
  let numero = 0;
  for (const d of lot.docs) {
    if (lot.docs.length > 1) {
      const t = document.createElement('div');
      t.className = 'titre-doc';
      t.textContent = (estRV(lot) ? (d === lot.docs[0] ? 'Recto · ' : 'Verso · ') : '') + d.nom;
      elements.push(t);
    }
    const gardees = estRV(lot) ? indices(d).slice(0, 1) : indices(d);
    const retirees = [...Array(nbPages(d)).keys()].filter(i => !gardees.includes(i));
    for (const i of [...gardees, ...retirees]) {
      const q = d.rot[i] || 0;
      const cle = `${d.id}|${i}|${q}`;
      const garde = gardees.includes(i);
      const b = document.createElement('button');
      b.type = 'button';
      b.className = garde ? '' : 'retiree';
      const choisie = etat.pageChoisie?.doc === d.id && etat.pageChoisie?.index === i;
      b.setAttribute('aria-pressed', String(choisie));
      const img = document.createElement('img');
      img.alt = '';
      img.draggable = false;
      b.dataset.doc = d.id;
      b.dataset.index = i;
      if (vignettesPages.has(cle)) img.src = vignettesPages.get(cle);
      else if (!vignettesDemandees.has(cle)) {
        vignettesDemandees.add(cle);
        vignette(tourner(d.pages[i], q), 150).then(url => { vignettesPages.set(cle, url); if (etat.vue === 'pages') afficherPlanche(); });
      }
      const n = document.createElement('span');
      n.className = 'numero';
      n.textContent = garde ? String(++numero) : ' ';
      b.setAttribute('aria-label', garde ? `Page ${numero}` : 'Page retirée');
      b.append(img, n);
      // deux appuis rapprochés sur la même page : la page filigranée (dblclick ne survit pas au nouveau
      // dessin de la planche après le premier appui, et Safari sur iPhone ne l'envoie pas toujours)
      b.onclick = () => {
        const meme = etat.pageChoisie?.doc === d.id && etat.pageChoisie?.index === i;
        if (meme && garde && performance.now() - dernierAppui < 450) {
          const k = positionProduite(lot, d.id, i);
          if (k >= 0) { etat.page = k; choisirVue('apercu'); }
          return;
        }
        dernierAppui = performance.now();
        etat.pageChoisie = { doc: d.id, index: i };
        afficherPlanche();
      };
      elements.push(b);
    }
  }
  planche.replaceChildren(...elements);
  majOutilsPages();
}

/** Position d'une page dans le PDF produit (-1 si retirée). */
function positionProduite(lot, docId, index) {
  if (estRV(lot)) return 0;
  let k = 0;
  for (const d of lot.docs) for (const i of indices(d)) { if (d.id === docId && i === index) return k; k++; }
  return -1;
}

function majOutilsPages() {
  const p = etat.pageChoisie;
  const d = p && tousLesDocs().find(x => x.id === p.doc);
  const gardees = d ? indices(d) : [];
  const garde = !!d && gardees.includes(p.index);
  for (const id of ['pivoter-g', 'pivoter-d']) $(id).disabled = !d;
  $('avant').disabled = !garde || gardees.indexOf(p.index) === 0;
  $('apres').disabled = !garde || gardees.indexOf(p.index) === gardees.length - 1;
  $('retirer-page').disabled = !d;
  $('retirer-page').textContent = d && !garde ? 'Remettre la page' : 'Retirer la page';
}

export function choisirVue(vue) {
  etat.vue = vue;
  if (vue === 'pages') etat.comparer = false;
  majInterface();
  demanderApercu();
}

// MARK: Glisser une page pour changer l'ordre (dans son document)

/** Souris : glisser tout de suite. Doigt : maintenir d'abord (un geste rapide fait défiler la page). */
export function brancherPlanche() {
  const planche = $('planche');

  planche.addEventListener('pointerdown', e => {
    const b = e.target.closest('button[data-index]');
    if (glisse || e.button !== 0 || !e.isPrimary || !b || b.classList.contains('retiree') || estRV(lotAffiche())) return;
    glisse = { b, doc: Number(b.dataset.doc), index: Number(b.dataset.index), x: e.clientX, y: e.clientY,
      x0: e.clientX, y0: e.clientY, actif: false, cible: null };
    if (e.pointerType !== 'mouse') glisse.attente = setTimeout(commencer, 350);
  });
  addEventListener('pointermove', e => {
    if (!glisse || !e.isPrimary) return;
    glisse.x = e.clientX;
    glisse.y = e.clientY;
    if (glisse.actif) { suivre(); return; }
    const loin = Math.hypot(e.clientX - glisse.x0, e.clientY - glisse.y0);
    if (e.pointerType === 'mouse') { if (loin > 6) commencer(); } else if (loin > 8) terminer(false);
  });
  addEventListener('pointerup', e => { if (e.isPrimary) terminer(true); });
  addEventListener('pointercancel', () => terminer(false));
  addEventListener('keydown', e => { if (e.key === 'Escape') terminer(false); });
  // doigt : la page ne défile pas pendant le déplacement, pas de menu au maintien
  planche.addEventListener('touchmove', e => { if (glisse?.actif) e.preventDefault(); }, { passive: false });
  planche.addEventListener('contextmenu', e => { if (glisse) e.preventDefault(); });
  // le relâchement n'est pas un appui sur la page
  planche.addEventListener('click', e => {
    if (performance.now() - finGlisse < 300) { e.stopPropagation(); e.preventDefault(); }
  }, true);
}

let finGlisse = -1000;

function commencer() {
  const g = glisse;
  if (!g) return;
  g.actif = true;
  g.b.classList.add('glissee');
  g.fantome = g.b.querySelector('img').cloneNode();
  g.fantome.className = 'fantome';
  document.body.append(g.fantome);
  g.defilement = setInterval(defiler, 30);
  suivre();
}

function suivre() {
  const g = glisse;
  g.fantome.style.setProperty('transform', `translate(${g.x}px, ${g.y}px) translate(-50%, -60%) rotate(2deg)`);
  for (const b of document.querySelectorAll('#planche .avant-ici, #planche .apres-ici')) b.classList.remove('avant-ici', 'apres-ici');
  g.cible = null;
  const cadre = $('cadre-apercu').getBoundingClientRect();
  if (g.x < cadre.left - 40 || g.x > cadre.right + 40 || g.y < cadre.top - 40 || g.y > cadre.bottom + 40) return;  // dehors : on annule
  let mieux = Infinity;
  for (const b of document.querySelectorAll(`#planche button[data-doc="${g.doc}"]:not(.retiree)`)) {
    const r = b.getBoundingClientRect();
    const dx = g.x - (r.left + r.width / 2), dy = g.y - (r.top + r.height / 2);
    const d = Math.hypot(dx, 2 * dy);  // la même ligne d'abord
    if (d < mieux) { mieux = d; g.cible = { b, index: Number(b.dataset.index), apres: dx > 0 }; }
  }
  if (g.cible && g.cible.index !== g.index) g.cible.b.classList.add(g.cible.apres ? 'apres-ici' : 'avant-ici');
}

/** Près du bord du cadre (ou de l'écran) : la planche défile. */
function defiler() {
  const g = glisse;
  if (!g?.actif) return;
  const cadre = $('cadre-apercu');
  const interne = cadre.scrollHeight > cadre.clientHeight + 1;
  const r = cadre.getBoundingClientRect();
  const barre = document.querySelector('.barre-action').getBoundingClientRect().top;
  const haut = Math.max(0, interne ? r.top : 0), bas = Math.min(barre, interne ? r.bottom : barre);
  const pas = g.y < haut + 40 ? -10 : g.y > bas - 40 ? 10 : 0;
  if (!pas) return;
  (interne ? cadre : window).scrollBy(0, pas);
  suivre();
}

function terminer(deposer) {
  const g = glisse;
  if (!g) return;
  clearTimeout(g.attente);
  clearInterval(g.defilement);
  g.fantome?.remove();
  g.b.classList.remove('glissee');
  g.cible?.b.classList.remove('avant-ici', 'apres-ici');
  glisse = null;
  if (g.actif) finGlisse = performance.now();
  if (deposer && g.actif && g.cible && g.cible.index !== g.index) {
    aRedessiner = false;
    etat.pageChoisie = { doc: g.doc, index: g.index };
    modifierDoc(g.doc, d => {
      const ordre = indices(d).filter(i => i !== g.index);
      ordre.splice(ordre.indexOf(g.cible.index) + (g.cible.apres ? 1 : 0), 0, g.index);
      d.choix = ordre.length === nbPages(d) && ordre.every((v, i) => v === i) ? null : ordre;
    });
  } else if (aRedessiner) {
    aRedessiner = false;
    setTimeout(afficherPlanche, 60);  // après le clic qui suit le relâchement
  }
}
