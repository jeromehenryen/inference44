// Mission Inférences – partie élèves (la partie administrateur est dans admin.js).
// Signature par défaut du créateur : modifiable ou masquable dans l'espace administrateur (onglet Réglages).
const DEFAULT_CREATOR = { visible: true, text: 'Jérôme HENRY - ERUN 44 - Saint Brévin les Pins / Saint Nazaire Est' };
// Les trois parcours. Les identifiants (cpce1, ce2, cm) ne changent jamais : ce sont ceux des défis déjà enregistrés. Seuls les noms affichés sont modifiables (Réglages).
const LEVELS = { cpce1: 'CP', ce2: 'CE1 – CE2', cm: 'CM1 – CM2' };
const LEVEL_ORDER = ['cpce1', 'ce2', 'cm'];
const LEVEL_META = { cpce1: { emoji: '🌱', color: '#2fa36b', cycle: 'Cycle 2' }, ce2: { emoji: '🚀', color: '#f08a24', cycle: 'Cycle 2' }, cm: { emoji: '🧭', color: '#7b4fd6', cycle: 'Cycle 3' } };
const levelFamily = gl => { const f = String(gl || '').split('-')[0]; return f === 'CP' ? 'cpce1' : (f === 'CE1' || f === 'CE2') ? 'ce2' : (f === 'CM1' || f === 'CM2') ? 'cm' : null; };
const API_BASE = window.MI_API_BASE || '/api';

const $ = s => document.querySelector(s);
// Stockage sur l'appareil. Dans une page intégrée (iframe), certains navigateurs refusent localStorage : on garde alors les données en mémoire.
const memStore = {};
const store = {
  get(k, d) { try { const v = localStorage.getItem('mi_' + k); if (v !== null) return JSON.parse(v) ?? d; } catch (e) { /* refusé */ } return k in memStore ? memStore[k] : d; },
  set(k, v) { memStore[k] = v; try { localStorage.setItem('mi_' + k, JSON.stringify(v)); } catch (e) { /* refusé : reste en mémoire */ } }
};
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const norm = s => String(s || '').toLocaleLowerCase('fr').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();

// ---------- Fenêtres de dialogue internes (remplacent alert / confirm / prompt, bloqués dans les iframes d'un autre site) ----------
let dialogQueue = Promise.resolve();
function uiDialog(kind, message, defaultValue) {
  const run = () => new Promise(resolve => {
    const box = $('#uiDialog'), inp = $('#uiDialogInput'), ok = $('#uiDialogOk'), cancel = $('#uiDialogCancel');
    $('#uiDialogMsg').textContent = message;
    inp.classList.toggle('hidden', kind !== 'prompt'); inp.value = defaultValue || '';
    cancel.classList.toggle('hidden', kind === 'alert');
    box.classList.remove('hidden'); (kind === 'prompt' ? inp : ok).focus();
    const close = v => { box.classList.add('hidden'); ok.onclick = cancel.onclick = box.onkeydown = null; resolve(v); };
    ok.onclick = () => close(kind === 'prompt' ? inp.value : true);
    cancel.onclick = () => close(kind === 'prompt' ? null : false);
    box.onkeydown = e => { if (e.key === 'Escape') cancel.onclick(); else if (e.key === 'Enter' && e.target === inp) ok.onclick(); };
  });
  const p = dialogQueue.then(run); dialogQueue = p.catch(() => {}); return p;
}
function uiAlert(m) { return uiDialog('alert', m); }
function uiConfirm(m) { return uiDialog('confirm', m); }
function uiPrompt(m, v) { return uiDialog('prompt', m, v); }

let challenges = [], settings = {}, currentLevel = 'cpce1', currentChallenge = null, currentQ = 0;
let selected = [], hintCount = 0, groupCode = store.get('group', ''), accessCodes = {};
const progress = () => store.get('progress', {});

// ---------- Appels au serveur ----------
async function callApi(path, body, timeoutMs = 25000) {
  const ctrl = new AbortController(), t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const r = await fetch(API_BASE + path, {
      method: body === undefined ? 'GET' : 'POST', headers: { 'Content-Type': 'application/json' },
      signal: ctrl.signal, body: body === undefined ? undefined : JSON.stringify(body)
    });
    const data = await r.json().catch(() => ({}));
    if (!r.ok) { const e = new Error('HTTP ' + r.status); e.status = r.status; e.detail = (data.error || '') + (data.detail ? ' – ' + data.detail : ''); throw e; }
    return data;
  } finally { clearTimeout(t); }
}
async function loadPublic() {
  try {
    const d = await callApi('/defis');
    challenges = d.challenges || []; settings = d.settings || {};
    LEVEL_ORDER.forEach(k => { if (settings.levelLabels && settings.levelLabels[k]) LEVELS[k] = settings.levelLabels[k]; });
    $('#loadError').classList.add('hidden');
  } catch (err) {
    console.warn('Chargement des défis impossible', err);
    $('#loadError').textContent = 'Impossible de charger les défis pour le moment. Réessaie dans un instant ou préviens l’ERUN.';
    $('#loadError').classList.remove('hidden');
  }
  applyCreator(); renderLevelTabs(); renderGrid();
}
function applyCreator() {
  const c = settings.creator || DEFAULT_CREATOR, el = $('#creatorSignature');
  el.textContent = c.text || ''; el.classList.toggle('hidden', !c.visible || !c.text);
}

// ---------- Code de groupe : « niveau - école - ville », par exemple CE2 - Victor Hugo - Saint-Nazaire ----------
// Les anciens codes « niveau-école » (sans ville) restent lisibles : la ville est alors vide et l'élève est invité à la compléter.
const CL = '(?:CP|CE1|CE2|CM1|CM2)';
const GROUP_RE = new RegExp('^\\s*(' + CL + '(?:\\s*[-/]\\s*' + CL + ')*)\\s*[-–—:]\\s*(.+?)\\s*$', 'i');
function parseGroup(code) {
  const m = String(code || '').match(GROUP_RE);
  if (!m) return { level: '?', school: String(code || '').trim(), city: '' };
  const level = m[1].toUpperCase().replace(/\s+/g, '').replace(/\//g, '-');
  const parts = m[2].split(/\s+[-–—]\s+|\s*[|;]\s*/).map(x => x.trim()).filter(Boolean);
  return parts.length >= 2 ? { level, school: parts[0], city: parts.slice(1).join(' - ') } : { level, school: m[2].trim(), city: '' };
}
const SMALL = ['de', 'du', 'des', 'la', 'le', 'les', 'et', 'sur', 'sous', 'en', 'au', 'aux', 'd', 'l'];
// Met les majuscules d'un nom d'école ou de ville : « saint-brévin-les-pins » devient « Saint-Brévin-les-Pins ».
function niceName(s) {
  let first = true;
  return String(s).toLocaleLowerCase('fr').split(/([\s\-’'])/).map(t => {
    if (!t || /^[\s\-’']$/.test(t)) return t;
    const out = !first && SMALL.includes(t) ? t : t.charAt(0).toLocaleUpperCase('fr') + t.slice(1);
    first = false; return out;
  }).join('');
}
const cleanText = s => String(s || '').replace(/\s+/g, ' ').trim();
const composeGroup = (level, school, city) => level + ' - ' + niceName(cleanText(school)) + ' - ' + niceName(cleanText(city));
const GROUP_LEVELS = [['CP', 'CP'], ['CE1', 'CE1'], ['CE2', 'CE2'], ['CM1', 'CM1'], ['CM2', 'CM2'], ['CP-CE1', 'Cours double CP-CE1'], ['CE1-CE2', 'Cours double CE1-CE2'], ['CE2-CM1', 'Cours double CE2-CM1'], ['CM1-CM2', 'Cours double CM1-CM2']];
const groupValid = () => { const p = parseGroup(groupCode); return p.level !== '?' && !!p.school && !!p.city; };

function renderGroupPanel(editing) {
  const p = parseGroup(groupCode), valid = groupValid(), showForm = editing || !valid;
  $('#groupSummary').classList.toggle('hidden', showForm);
  $('#groupFields').classList.toggle('hidden', !showForm);
  $('#groupSummaryText').textContent = groupCode;
  if (showForm) {
    $('#groupLevel').value = GROUP_LEVELS.some(l => l[0] === p.level) ? p.level : '';
    $('#groupSchool').value = p.level !== '?' ? p.school : ''; $('#groupCity').value = p.city;
    if (groupCode && !valid && p.level !== '?') $('#groupMessage').textContent = 'Ajoute la ville de ton école, puis clique sur Valider.';
  }
}
$('#groupLevel').innerHTML = '<option value="">Choisis le niveau…</option>' + GROUP_LEVELS.map(([v, l]) => `<option value="${v}">${l}</option>`).join('');
$('#groupSave').onclick = () => {
  const level = $('#groupLevel').value, school = cleanText($('#groupSchool').value), city = cleanText($('#groupCity').value), msg = $('#groupMessage');
  if (!level || !school || !city) { msg.textContent = 'Choisis le niveau, puis écris le nom de l’école et celui de la ville.'; return; }
  const before = groupCode;
  groupCode = composeGroup(level, school, city); store.set('group', groupCode);
  migrateLocalProgress(before, groupCode);
  msg.textContent = '';
  const fam = levelFamily(level); if (fam) currentLevel = fam;
  renderGroupPanel(false); renderLevelTabs(); renderGrid();
};
$('#groupChange').onclick = () => renderGroupPanel(true);

// Ancien code de groupe sans ville : si l'élève le complète (même niveau, même école), sa progression sur cet appareil suit le nouveau code.
function migrateLocalProgress(oldCode, newCode) {
  const o = parseGroup(oldCode), n = parseGroup(newCode);
  if (!oldCode || oldCode === newCode || o.level === '?' || o.city || o.level !== n.level || norm(o.school) !== norm(n.school)) return;
  ['progress', 'qprog', 'medals', 'runs', 'drafts'].forEach(name => {
    const data = store.get(name, {}), out = {};
    Object.keys(data).forEach(k => { out[k.startsWith(oldCode + '_') ? newCode + k.slice(oldCode.length) : k] = data[k]; });
    store.set(name, out);
  });
}

// ---------- Médailles : or = réussi sans erreur ni indice demandé ; argent = au plus une erreur ou un indice par question ; bronze = réussi ----------
const MEDALS = { gold: { icon: '🥇', name: 'Médaille d’or' }, silver: { icon: '🥈', name: 'Médaille d’argent' }, bronze: { icon: '🥉', name: 'Médaille de bronze' } };
const MEDAL_RANK = { gold: 3, silver: 2, bronze: 1 };
const runKey = () => groupCode + '_' + currentChallenge.id;
function bumpRun(field) { const r = store.get('runs', {}), k = runKey(); r[k] = r[k] || { e: 0, h: 0 }; r[k][field]++; store.set('runs', r); }
function computeMedal() {
  const r = store.get('runs', {})[runKey()] || { e: 0, h: 0 }, penalty = r.e + r.h, n = currentChallenge.questions.length;
  return penalty === 0 ? 'gold' : penalty <= Math.max(1, n) ? 'silver' : 'bronze';
}

// ---------- Niveaux et liste des défis ----------
function renderLevelTabs() {
  const wrap = document.querySelector('.level-tabs'), done = progress(), g = groupCode || 'ANONYME', mine = levelFamily(parseGroup(groupCode).level);
  wrap.innerHTML = LEVEL_ORDER.map(id => {
    const m = LEVEL_META[id], list = challenges.filter(c => c.level === id), n = list.filter(c => done[g + '_' + c.id]).length, active = id === currentLevel;
    return `<button class="level-tab ${active ? 'active' : ''}" data-level="${id}" role="tab" aria-selected="${active}" style="--lc:${m.color}"><span class="lt-emoji" aria-hidden="true">${m.emoji}</span><span class="lt-text"><strong>${esc(LEVELS[id])}</strong><small>${m.cycle}${mine === id ? ' · ta classe' : ''}</small></span><span class="lt-count" title="Défis réussis">${n}/${list.length}</span></button>`;
  }).join('');
  wrap.querySelectorAll('.level-tab').forEach(b => b.onclick = () => selectLevel(b.dataset.level));
}
function selectLevel(id) {
  currentLevel = id; stopVoice();
  $('#workspace').classList.add('hidden'); $('#completion').classList.add('hidden');
  renderLevelTabs(); renderGrid();
}
function renderGrid() {
  const done = progress(), medals = store.get('medals', {}), qprog = store.get('qprog', {}), g = groupCode || 'ANONYME', grid = $('#challengeGrid'), m = LEVEL_META[currentLevel];
  grid.innerHTML = '';
  const mine = levelFamily(parseGroup(groupCode).level), list = challenges.filter(c => c.level === currentLevel);
  $('#levelBanner').style.setProperty('--lc', m.color);
  $('#levelBanner').innerHTML = `<span class="lb-emoji" aria-hidden="true">${m.emoji}</span><div><strong>Parcours ${esc(LEVELS[currentLevel])}</strong><small>${m.cycle}${mine === currentLevel ? ' · le parcours de ta classe' : ''}</small></div>`;
  const all = Object.keys(medals).filter(k => k.startsWith(g + '_')).map(k => medals[k].m), count = k => all.filter(x => x === k).length;
  $('#medalStrip').innerHTML = all.length ? `<span>Tes médailles :</span> <b>🥇 ${count('gold')}</b> <b>🥈 ${count('silver')}</b> <b>🥉 ${count('bronze')}</b>` : '<span>Gagne des médailles : 🥇 sans erreur ni indice · 🥈 presque sans faute · 🥉 mission réussie</span>';
  $('#levelCount').textContent = list.length ? list.filter(c => done[g + '_' + c.id]).length + ' / ' + list.length + ' défis réussis' : '';
  if (!list.length) { grid.innerHTML = '<p class="muted">Aucun défi pour ce niveau pour le moment.</p>'; return; }
  list.forEach((c, i) => {
    const key = g + '_' + c.id, completed = !!done[key], unlocked = i === 0 || !!done[g + '_' + list[i - 1].id], medal = completed && medals[key] ? medals[key].m : '', inProgress = !completed && qprog[key] > 0;
    const b = document.createElement('button');
    b.className = 'challenge-card' + (completed ? ' done' + (medal ? ' medal-' + medal : '') : inProgress ? ' started' : !unlocked ? ' locked' : '');
    b.style.setProperty('--lc', m.color); b.disabled = !unlocked;
    b.setAttribute('aria-label', c.title + (completed ? ', réussi' + (medal ? ', ' + MEDALS[medal].name : '') : !unlocked ? ', verrouillé' : ''));
    b.innerHTML = `${medal ? `<span class="medal" title="${MEDALS[medal].name}">${MEDALS[medal].icon}</span>` : completed ? '<span class="medal" title="Réussi">✅</span>' : ''}<span class="number">DÉFI ${i + 1}</span><strong>${esc(c.title)}</strong><small>${esc(c.type)}</small><span class="card-state">${completed ? (medal ? MEDALS[medal].name : 'Réussi') + ' · refaire' : inProgress ? 'En cours · question ' + (qprog[key] + 1) : unlocked ? 'Commencer →' : '🔒 À débloquer'}</span>`;
    b.onclick = () => openChallenge(c.id);
    grid.append(b);
  });
}

// ---------- Ouverture d'un défi (le texte n'est remis qu'après le code d'accès) ----------
async function openChallenge(id) {
  if (!groupValid()) { $('#groupMessage').textContent = 'Commence par indiquer le niveau, l’école et la ville de ton groupe.'; renderGroupPanel(true); $('#groupPanel').scrollIntoView({ behavior: 'smooth', block: 'start' }); return; }
  if (!challenges.find(c => c.id === id)) return;
  const code = await uiPrompt('Entre le code d’accès donné par l’ERUN :');
  if (code === null || !code.trim()) return;
  let d;
  try { d = await callApi('/acces', { id, code }); }
  catch (err) {
    if (err.status === 403) uiAlert('Ce code ne correspond pas. Vérifie avec l’ERUN.');
    else if (err.status === 429) uiAlert('Trop d’essais pour le moment. Patiente quelques minutes, puis demande l’aide de l’ERUN.');
    else { console.warn(err); uiAlert('Le service de vérification ne répond pas. Réessaie dans un instant ou préviens l’ERUN.'); }
    return;
  }
  accessCodes[id] = code; currentChallenge = d.challenge;
  const qp = store.get('qprog', {})[groupCode + '_' + id] || 0;
  currentQ = qp < currentChallenge.questions.length ? qp : 0;
  $('#completion').classList.add('hidden'); $('#workspace').classList.remove('hidden');
  renderChallenge(); $('#workspace').scrollIntoView({ behavior: 'smooth', block: 'start' });
}
function renderText(text) {
  let i = 0;
  return text.split(/(\s+)/).map(part => {
    if (!part.trim()) return part;
    const safe = esc(part);
    return `<span class="word" tabindex="0" data-i="${i++}" data-word="${safe}">${safe}</span>`;
  }).join('');
}
function renderChallenge() {
  const c = currentChallenge;
  $('#workspace').innerHTML = `<div class="workspace-head"><div><span class="pill level-pill" style="--lc:${LEVEL_META[c.level] ? LEVEL_META[c.level].color : '#3559d8'}">${LEVEL_META[c.level] ? LEVEL_META[c.level].emoji : ''} ${esc(LEVELS[c.level])} · ${esc(c.type)}</span><h2>${esc(c.title)}</h2><p class="muted">Lis le texte, réponds puis sélectionne les indices qui justifient ta réponse.</p></div><button class="button button-outline" id="closeChallenge">← Retour aux défis</button></div>
  <h3>1. Lis le texte attentivement ${canSpeak() ? '<button class="button button-outline small" id="readText" type="button">🔊 Écouter le texte</button>' : ''}</h3>
  <div class="reading-text" id="readingText">${renderText(c.text)}</div><div id="questionArea"></div>`;
  $('#closeChallenge').onclick = () => { stopVoice(); $('#workspace').classList.add('hidden'); renderGrid(); };
  if (canSpeak()) $('#readText').onclick = () => speak(c.text);
  $('#readingText').querySelectorAll('.word').forEach(w => {
    const toggle = () => { w.classList.toggle('selected'); syncSelected(); };
    w.onclick = toggle;
    w.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle(); } };
  });
  renderQuestion();
  if (window.attachRuler) attachRuler();
}

// ---------- Brouillon : la réponse en cours et les indices cochés sont gardés sur l'appareil ----------
const draftKey = () => groupCode + '_' + currentChallenge.id + '_' + currentQ;
function syncSelected() {
  selected = [...document.querySelectorAll('#readingText .word.selected')].map(w => w.dataset.word);
  const n = $('#selectedCount'); if (n) n.textContent = selected.length;
  saveDraft();
}
function saveDraft() {
  const a = $('#answer'); if (!a || !currentChallenge) return;
  const dr = store.get('drafts', {}), idx = [...document.querySelectorAll('#readingText .word.selected')].map(w => +w.dataset.i);
  if (!a.value && !idx.length) delete dr[draftKey()]; else dr[draftKey()] = { answer: a.value, idx };
  store.set('drafts', dr);
}
function clearDraft() { const dr = store.get('drafts', {}); delete dr[draftKey()]; store.set('drafts', dr); }

// ---------- Question courante ----------
function renderQuestion() {
  const c = currentChallenge, q = c.questions[currentQ], n = c.questions.length;
  hintCount = 0; stopVoice(); selected = [];
  document.querySelectorAll('#readingText .word').forEach(w => w.classList.remove('selected'));
  $('#questionArea').innerHTML = `<h3>2. Réponds à la question ${n > 1 ? `<span class="pill">Question ${currentQ + 1} sur ${n}</span>` : ''}</h3>
  <div class="question-box"><h3>${esc(q.question)} ${canSpeak() ? '<button class="button button-outline small" id="readQuestion" type="button">🔊</button>' : ''}</h3>
  <textarea id="answer" placeholder="Écris ta réponse avec tes mots…" aria-label="Ta réponse"></textarea>
  ${canDictate() ? '<div class="answer-tools"><button class="button button-outline small" id="dictate" type="button">🎤 Dicter ma réponse</button></div>' : ''}
  <p class="selection-help">3. Dans le texte, clique sur les mots ou groupes de mots qui t’ont aidé à répondre. Tu peux sélectionner plusieurs indices.</p>
  <p class="ai-note">🤖 Ta réponse est lue par une intelligence artificielle (Albert, service de l’État). N’écris ni ton nom ni ton prénom.</p>
  <p class="selection-help"><strong>Indices sélectionnés :</strong> <span id="selectedCount">0</span></p>
  <div class="action-row"><button class="button button-primary" id="checkAnswer">Vérifier ma réponse</button><button class="button button-outline" id="hintBtn" ${q.nHints ? '' : 'disabled'}>💡 Un indice</button><button class="button button-outline" id="clearSelection">Effacer les indices</button></div>
  <div id="feedback" aria-live="polite"></div><div id="hints"></div></div>`;
  $('#clearSelection').onclick = () => { document.querySelectorAll('#readingText .word').forEach(w => w.classList.remove('selected')); syncSelected(); };
  $('#checkAnswer').onclick = checkAnswer; $('#hintBtn').onclick = () => showHint(false); $('#answer').oninput = saveDraft;
  if (canSpeak()) $('#readQuestion').onclick = () => speak(q.question);
  if (canDictate()) $('#dictate').onclick = () => toggleDictation($('#dictate'));
  const dr = store.get('drafts', {})[draftKey()];
  if (dr) {
    $('#answer').value = dr.answer || '';
    (dr.idx || []).forEach(i => { const w = document.querySelector('#readingText .word[data-i="' + i + '"]'); if (w) w.classList.add('selected'); });
    syncSelected();
  }
}

// ---------- Vérification par l'IA (côté serveur) ----------
async function checkAnswer() {
  const f = $('#feedback'), btn = $('#checkAnswer'), c = currentChallenge, isLast = currentQ === c.questions.length - 1;
  if (norm($('#answer').value).length < 2) { f.innerHTML = '<div class="feedback bad"><strong>Pas encore…</strong><br>Écris d’abord ta réponse dans la zone de texte.</div>'; return; }
  btn.disabled = true;
  f.innerHTML = '<div class="feedback wait"><strong>Vérification en cours…</strong><br>Ta réponse est en train d’être lue.</div>';
  let res;
  try { res = await callApi('/verifier', { id: c.id, accessCode: accessCodes[c.id], qIndex: currentQ, group: groupCode, studentAnswer: $('#answer').value, selectedClues: selected }, 45000); }
  catch (err) {
    console.warn('Vérification impossible :', err); btn.disabled = false;
    const msg = err.status === 403 ? 'Le code d’accès n’est plus valide. Ferme le défi et saisis-le de nouveau.'
      : err.status === 429 ? 'Il y a beaucoup de demandes en ce moment. Patiente quelques minutes, puis réessaie.'
      : (err.status === 504 || err.name === 'AbortError') ? 'La correction prend trop de temps en ce moment. Réessaie dans un instant ou préviens l’ERUN.'
      : 'Le service de vérification ne répond pas. Réessaie dans un instant ou préviens l’ERUN.';
    f.innerHTML = `<div class="feedback bad"><strong>Oups…</strong><br>${msg}<br><small>Détail technique : ${esc((err.status ? 'HTTP ' + err.status + ' ' : '') + (err.detail || err.message || ''))}</small></div>`;
    return;
  }
  const okA = res.answer_ok, okC = res.clues_ok, good = okA && okC && (!isLast || !!res.validation);
  if (good) {
    const key = groupCode + '_' + c.id, qp = store.get('qprog', {}), praise = res.feedback ? esc(res.feedback) : 'Ta réponse est pertinente et tu as trouvé des indices pour la justifier.';
    clearDraft();
    if (!isLast) {
      qp[key] = currentQ + 1; store.set('qprog', qp);
      f.innerHTML = `<div class="feedback good"><strong>Bravo !</strong><br>${praise}</div><div class="action-row"><button class="button button-primary" id="nextQuestion">Question suivante →</button></div>`;
      $('#nextQuestion').onclick = () => { currentQ++; renderQuestion(); $('#questionArea').scrollIntoView({ behavior: 'smooth', block: 'start' }); };
      return;
    }
    const p = progress(); p[key] = true; store.set('progress', p); delete qp[key]; store.set('qprog', qp);
    const medal = computeMedal(), medals = store.get('medals', {}), old = medals[key];
    if (!old || MEDAL_RANK[medal] > MEDAL_RANK[old.m]) medals[key] = { m: medal, t: Date.now() };
    store.set('medals', medals); const runs = store.get('runs', {}); delete runs[key]; store.set('runs', runs);
    f.innerHTML = `<div class="feedback good medal-won"><span class="big-medal" aria-hidden="true">${MEDALS[medal].icon}</span><div><strong>Bravo ! Mission réussie !</strong><br><b>${MEDALS[medal].name}</b><br>${praise}</div></div><div class="code-box"><p>Transmets ce code de validation à l’ERUN :</p><div class="code-value">${esc(res.validation)}</div><p class="muted">L’ERUN te donnera le code d’accès du défi suivant.</p></div>`;
    renderLevelTabs(); renderGrid(); return;
  }
  btn.disabled = false; bumpRun('e');
  const msg = [];
  if (!okA) msg.push('Ta réponse ne correspond pas encore à ce que le texte permet de comprendre.');
  if (!okC) msg.push('Les indices sélectionnés ne justifient pas encore suffisamment ta réponse.');
  if (okA && okC) msg.push('Une erreur est survenue, réessaie.');
  if (res.feedback) msg.push('<em>' + esc(res.feedback) + '</em>');
  f.innerHTML = `<div class="feedback bad"><strong>Pas encore…</strong><br>${msg.join('<br>')}<br>Tu peux relire le texte ou demander un indice.</div>`;
  showHint(true);
}
// Les aides sont remises par le serveur (une à une) : elles ne figurent pas dans le code public.
async function showHint(auto) {
  const q = currentChallenge.questions[currentQ], btn = $('#hintBtn');
  if (hintCount >= q.nHints) return;
  btn.disabled = true;
  try {
    const d = await callApi('/aide', { id: currentChallenge.id, accessCode: accessCodes[currentChallenge.id], group: groupCode, qIndex: currentQ, n: hintCount });
    const labels = ['Indice 1 · Observe', 'Indice 2 · Oriente ta recherche', 'Indice 3 · Va plus loin'];
    $('#hints').insertAdjacentHTML('beforeend', `<div class="hint"><strong>${labels[hintCount]}</strong>${esc(d.hint)}</div>`);
    hintCount++; if (!auto) bumpRun('h');
    btn.disabled = hintCount >= q.nHints;
    btn.textContent = hintCount >= q.nHints ? '💡 Plus d’indice' : '💡 Un autre indice';
  } catch (err) {
    console.warn(err); btn.disabled = false;
    $('#hints').insertAdjacentHTML('beforeend', '<div class="hint">Impossible d’obtenir l’indice pour le moment. Réessaie dans un instant.</div>');
  }
}

// ---------- Voix : lecture à voix haute et dictée ----------
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
const canSpeak = () => settings.readAloud !== false && 'speechSynthesis' in window;
const canDictate = () => !!settings.dictation && !!SR;
let rec = null;
function stopVoice() { if ('speechSynthesis' in window) speechSynthesis.cancel(); if (rec) { try { rec.abort(); } catch (e) { /* rien */ } rec = null; } }
function speak(text) {
  if (speechSynthesis.speaking) { speechSynthesis.cancel(); return; }
  const u = new SpeechSynthesisUtterance(text);
  u.lang = 'fr-FR'; u.rate = (window.getPrefs && getPrefs().rate) || 0.9;
  const v = speechSynthesis.getVoices().find(x => x.lang && x.lang.toLowerCase().startsWith('fr'));
  if (v) u.voice = v;
  speechSynthesis.speak(u);
}
function toggleDictation(btn) {
  if (rec) { rec.stop(); return; }
  rec = new SR(); rec.lang = 'fr-FR'; rec.interimResults = false; rec.continuous = false;
  btn.textContent = '⏹ Arrêter';
  rec.onresult = e => { const t = [...e.results].map(r => r[0].transcript).join(' '), a = $('#answer'); a.value = (a.value ? a.value + ' ' : '') + t; saveDraft(); };
  rec.onend = () => { rec = null; btn.textContent = '🎤 Dicter ma réponse'; };
  rec.onerror = () => { /* micro refusé ou indisponible */ };
  rec.start();
}

// ---------- Démarrage ----------
// Dans un cadre (ENT), proposer d'ouvrir l'application sur toute la page, dans un nouvel onglet.
if (document.documentElement.classList.contains('embedded')) {
  const fs = $('#fullscreenLink'); fs.href = location.origin + location.pathname + '?embed=0'; fs.classList.remove('hidden');
}
currentLevel = levelFamily(parseGroup(groupCode).level) || 'cpce1';
renderGroupPanel(false); applyCreator(); renderLevelTabs(); renderGrid(); loadPublic();
