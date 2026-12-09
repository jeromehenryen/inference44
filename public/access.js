// Réglages d'accessibilité : police, taille, interlignes, espacement, couleurs, règle de lecture, vitesse de lecture à voix haute.
// Les réglages sont enregistrés sur l'appareil (localStorage) ; ils ne s'appliquent qu'à ce qui se lit (texte, questions, retours).
const FONTS = {
  standard: { name: 'Standard', stack: 'inherit' },
  facile: { name: 'Lecture facile', stack: 'Verdana, Tahoma, "Trebuchet MS", sans-serif' },
  hyper: { name: 'Hyperlisible', stack: '"Atkinson Hyperlegible", Verdana, sans-serif' },
  dys: { name: 'Dyslexie', stack: '"OpenDyslexic", "Comic Sans MS", Verdana, sans-serif' }
};
const THEMES = {
  light: { name: 'Clair', bg: '#ffffff', fg: '#202b46' },
  cream: { name: 'Crème', bg: '#fdf6e3', fg: '#3b3a36' },
  yellow: { name: 'Jaune pâle', bg: '#fff8c5', fg: '#2b2b2b' },
  blue: { name: 'Bleu pâle', bg: '#e3f2fd', fg: '#14283a' },
  green: { name: 'Vert pâle', bg: '#e6f4ea', fg: '#1d2f23' },
  dark: { name: 'Sombre', bg: '#1b2233', fg: '#f1f4fb' },
  contrast: { name: 'Noir sur blanc', bg: '#ffffff', fg: '#000000' },
  yellowblack: { name: 'Jaune sur noir', bg: '#000000', fg: '#ffe600' },
  custom: { name: 'Personnalisé' }
};
const A11Y_DEFAULT = { font: 'standard', size: 100, lh: 0, ls: 0, ws: 0, theme: 'light', bg: '#ffffff', fg: '#202b46', ruler: false, rate: 0.9 };

function getPrefs() {
  const raw = store.get('comfort', {}), p = Object.assign({}, A11Y_DEFAULT, raw);
  // Reprise des anciens réglages (3 tailles et 3 cases) : rien n'est perdu.
  if (raw.size !== undefined && raw.size <= 2) p.size = [100, 115, 130][raw.size];
  if (raw.spaced) { p.lh = p.lh || 2.2; p.ls = p.ls || 0.05; p.ws = p.ws || 0.2; }
  if (raw.readable && p.font === 'standard') p.font = 'facile';
  if (raw.contrast && p.theme === 'light') p.theme = 'contrast';
  return p;
}
function savePrefs(patch) {
  const p = Object.assign(getPrefs(), patch);
  ['spaced', 'readable', 'contrast'].forEach(k => delete p[k]);
  store.set('comfort', p); applyPrefs(); return p;
}
function applyPrefs() {
  const p = getPrefs(), h = document.documentElement, th = p.theme === 'custom' ? { bg: p.bg, fg: p.fg } : (THEMES[p.theme] || THEMES.light);
  const set = (k, v) => h.style.setProperty(k, v);
  set('--a-font', (FONTS[p.font] || FONTS.standard).stack); set('--a-k', p.size / 100);
  set('--a-lh', p.lh || 1.7); set('--a-ls', (p.ls || 0) + 'em'); set('--a-ws', (p.ws || 0) + 'em');
  set('--a-bg', th.bg); set('--a-fg', th.fg);
  h.classList.toggle('a11y-font', p.font !== 'standard'); h.classList.toggle('a11y-size', p.size !== 100);
  h.classList.toggle('a11y-lh', p.lh > 0); h.classList.toggle('a11y-ls', p.ls > 0); h.classList.toggle('a11y-ws', p.ws > 0);
  h.classList.toggle('a11y-colors', p.theme !== 'light'); h.classList.toggle('a11y-ruler', !!p.ruler);
  if (window.attachRuler) attachRuler();
  return p;
}
// Règle de lecture : une bande qui suit la souris ou le doigt dans le texte.
function attachRuler() {
  const box = document.getElementById('readingText'); if (!box) return;
  let r = box.querySelector('.read-ruler');
  if (!getPrefs().ruler) { if (r) r.remove(); return; }
  if (r) return;
  r = document.createElement('div'); r.className = 'read-ruler'; r.setAttribute('aria-hidden', 'true'); box.prepend(r);
  const move = y => { const rect = box.getBoundingClientRect(); r.style.top = Math.max(0, Math.min(box.scrollHeight - r.offsetHeight, y - rect.top - r.offsetHeight / 2)) + 'px'; };
  box.addEventListener('mousemove', e => move(e.clientY));
  box.addEventListener('touchmove', e => { if (e.touches[0]) move(e.touches[0].clientY); }, { passive: true });
  move(box.getBoundingClientRect().top + 30);
}

function initAccess() {
  const panel = $('#comfortPanel'), p0 = getPrefs();
  panel.innerHTML = `<div class="a11y-head"><strong>🎛️ Réglages de lecture</strong><button type="button" class="a11y-close" id="a11yClose" aria-label="Fermer">×</button></div>
  <section><h4>Police</h4><div class="a11y-fonts">${Object.entries(FONTS).map(([k, f]) => `<button type="button" data-font="${k}" style="font-family:${f.stack}">${f.name}</button>`).join('')}</div></section>
  <section><h4>Taille du texte <output id="o-size"></output></h4><input type="range" id="r-size" min="80" max="200" step="10" aria-label="Taille du texte"></section>
  <section><h4>Interlignes <output id="o-lh"></output></h4><input type="range" id="r-lh" min="1.3" max="2.8" step="0.1" aria-label="Interlignes"></section>
  <section><h4>Espace entre les lettres <output id="o-ls"></output></h4><input type="range" id="r-ls" min="0" max="0.2" step="0.01" aria-label="Espace entre les lettres"></section>
  <section><h4>Espace entre les mots <output id="o-ws"></output></h4><input type="range" id="r-ws" min="0" max="0.6" step="0.05" aria-label="Espace entre les mots"></section>
  <section><h4>Couleurs</h4><div class="a11y-themes">${Object.entries(THEMES).map(([k, t]) => `<button type="button" data-theme="${k}" ${t.bg ? `style="background:${t.bg};color:${t.fg}"` : ''}>${k === 'custom' ? '🎨' : 'Aa'}<small>${t.name}</small></button>`).join('')}</div>
    <div class="a11y-custom hidden" id="a11yCustom"><label>Fond <input type="color" id="c-bg" aria-label="Couleur du fond"></label><label>Texte <input type="color" id="c-fg" aria-label="Couleur du texte"></label></div></section>
  <label class="check-row"><input type="checkbox" id="a-ruler"> Règle de lecture (suit ta souris ou ton doigt)</label>
  <section><h4>Vitesse de la lecture à voix haute <output id="o-rate"></output></h4><input type="range" id="r-rate" min="0.6" max="1.3" step="0.1" aria-label="Vitesse de lecture à voix haute"></section>
  <div class="a11y-preview" id="a11yPreview">Hugo entre dans le refuge parce qu’il pleut dehors.</div>
  <button type="button" class="button button-quiet" id="a11yReset">↺ Tout réinitialiser</button>`;
  const refresh = () => {
    const p = getPrefs();
    panel.querySelectorAll('[data-font]').forEach(b => b.classList.toggle('active', b.dataset.font === p.font));
    panel.querySelectorAll('[data-theme]').forEach(b => b.classList.toggle('active', b.dataset.theme === p.theme));
    $('#r-size').value = p.size; $('#o-size').textContent = p.size + ' %';
    $('#r-lh').value = p.lh || 1.7; $('#o-lh').textContent = p.lh ? p.lh.toFixed(1) : 'par défaut';
    $('#r-ls').value = p.ls; $('#o-ls').textContent = p.ls ? p.ls.toFixed(2) + ' em' : 'normal';
    $('#r-ws').value = p.ws; $('#o-ws').textContent = p.ws ? p.ws.toFixed(2) + ' em' : 'normal';
    $('#r-rate').value = p.rate; $('#o-rate').textContent = p.rate.toFixed(1) + '×';
    $('#c-bg').value = p.bg; $('#c-fg').value = p.fg; $('#a11yCustom').classList.toggle('hidden', p.theme !== 'custom');
    $('#a-ruler').checked = !!p.ruler;
  };
  const upd = patch => { savePrefs(patch); refresh(); };
  $('#comfortToggle').onclick = () => panel.classList.toggle('hidden');
  $('#a11yClose').onclick = () => panel.classList.add('hidden');
  panel.querySelectorAll('[data-font]').forEach(b => b.onclick = () => upd({ font: b.dataset.font }));
  panel.querySelectorAll('[data-theme]').forEach(b => b.onclick = () => {
    const t = b.dataset.theme, patch = { theme: t };
    if (t === 'custom') { const cur = THEMES[getPrefs().theme] || THEMES.light; patch.bg = getPrefs().bg || cur.bg; patch.fg = getPrefs().fg || cur.fg; }
    upd(patch);
  });
  $('#r-size').oninput = e => upd({ size: +e.target.value }); $('#r-lh').oninput = e => upd({ lh: +e.target.value });
  $('#r-ls').oninput = e => upd({ ls: +e.target.value }); $('#r-ws').oninput = e => upd({ ws: +e.target.value });
  $('#r-rate').oninput = e => upd({ rate: +e.target.value });
  $('#c-bg').oninput = e => upd({ bg: e.target.value, theme: 'custom' }); $('#c-fg').oninput = e => upd({ fg: e.target.value, theme: 'custom' });
  $('#a-ruler').onchange = e => upd({ ruler: e.target.checked });
  $('#a11yReset').onclick = () => { store.set('comfort', {}); applyPrefs(); refresh(); };
  applyPrefs(); refresh();
}
initAccess();
