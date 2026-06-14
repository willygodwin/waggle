// Waggle — buildless vanilla-JS single-page app.
'use strict';

const state = {
  token: localStorage.getItem('waggle_token') || null,
  user: null,
  dogs: [],
  view: 'deck',
  deck: [],
  currentMatchId: null,
  lastMatch: null,
  reportUser: null,
  chatPoll: null,
};

const CITIES = [
  { name: 'London', lat: 51.5074, lng: -0.1278 },
  { name: 'Manchester', lat: 53.4808, lng: -2.2426 },
  { name: 'Bristol', lat: 51.4545, lng: -2.5879 },
  { name: 'Edinburgh', lat: 55.9533, lng: -3.1883 },
  { name: 'New York', lat: 40.7128, lng: -74.006 },
];

// ---------------- utils ----------------
const $ = (sel, root = document) => root.querySelector(sel);
function h(html) {
  const t = document.createElement('template');
  t.innerHTML = html.trim();
  return t.content.firstElementChild;
}
function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
function initials(name) {
  return String(name || '?').trim().split(/\s+/).map((w) => w[0]).slice(0, 2).join('').toUpperCase();
}
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.remove('hidden');
  clearTimeout(toast._t);
  toast._t = setTimeout(() => t.classList.add('hidden'), 2800);
}
function fmtTime(iso) {
  return new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}
function fmtDateTime(iso) {
  return new Date(iso).toLocaleString([], { weekday: 'short', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
}
function opts(arr, sel) {
  return arr.map((v) => `<option ${v === sel ? 'selected' : ''} value="${v}">${v[0].toUpperCase() + v.slice(1)}</option>`).join('');
}
function wireImages(root) {
  root.querySelectorAll('img[data-fallback]').forEach((img) => {
    img.addEventListener('error', () => {
      const cls = img.dataset.fbclass || 'deck-photo-fallback';
      img.replaceWith(h(`<div class="${cls}">${img.dataset.fallback}</div>`));
    });
  });
}

async function api(method, path, body) {
  const headers = { 'Content-Type': 'application/json' };
  if (state.token) headers['Authorization'] = 'Bearer ' + state.token;
  const res = await fetch(path, { method, headers, body: body ? JSON.stringify(body) : undefined });
  let data = {};
  try { data = await res.json(); } catch { /* no body */ }
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
}

async function loadMe() {
  const data = await api('GET', '/api/me');
  state.user = data.user;
  state.dogs = data.dogs;
  updateBadge();
}
async function updateBadge() {
  try {
    const data = await api('GET', '/api/matches');
    const b = $('#matchBadge');
    if (data.matches.length > 0) { b.textContent = data.matches.length; b.classList.remove('hidden'); }
    else b.classList.add('hidden');
  } catch { /* ignore */ }
}

// ---------------- router ----------------
function setView(v) { state.view = v; render(); }

function render() {
  stopChatPoll();
  const topbar = $('#topbar');
  if (!state.user) { topbar.classList.add('hidden'); renderAuth(); return; }
  topbar.classList.remove('hidden');
  document.querySelectorAll('.nav-btn[data-nav]').forEach((b) => b.classList.toggle('active', b.dataset.nav === state.view));
  if (state.view === 'deck' && state.dogs.length === 0) return renderOnboarding();
  if (state.view === 'deck') return renderDeck();
  if (state.view === 'matches') return renderMatches();
  if (state.view === 'profile') return renderProfile();
  if (state.view === 'chat') return renderChat();
}

// ---------------- auth ----------------
function renderAuth() {
  const app = $('#app');
  app.innerHTML = '';
  const wrap = h(`
    <div class="auth-wrap">
      <div class="hero">
        <h1>Your dog deserves a<br>walking buddy.</h1>
        <p>Waggle helps you find compatible dogs nearby. Like each other's pups, match, then meet up for a walk in a public park.</p>
        <ul>
          <li>🐕 Swipe through dogs in your area</li>
          <li>💛 Match when the interest is mutual</li>
          <li>🌳 Plan a walk somewhere public &amp; safe</li>
        </ul>
      </div>
      <div class="panel">
        <div class="tabs">
          <div class="tab active" data-tab="login">Log in</div>
          <div class="tab" data-tab="register">Sign up</div>
        </div>
        <form id="authForm"></form>
        <p class="muted" id="authHint" style="margin-top:14px"></p>
      </div>
    </div>`);
  app.appendChild(wrap);

  let mode = 'login';
  const form = $('#authForm');
  const hint = $('#authHint');
  function paint() {
    form.innerHTML = mode === 'login' ? `
        <label>Email<input type="email" name="email" required placeholder="you@example.com"></label>
        <label>Password<input type="password" name="password" required placeholder="••••••••"></label>
        <button class="btn block" style="margin-top:16px" type="submit">Log in</button>
      ` : `
        <label>Your name<input name="displayName" required placeholder="Alex"></label>
        <label>Email<input type="email" name="email" required placeholder="you@example.com"></label>
        <label>Password<input type="password" name="password" required minlength="6" placeholder="at least 6 characters"></label>
        <button class="btn block" style="margin-top:16px" type="submit">Create account</button>
      `;
    hint.innerHTML = mode === 'login'
      ? 'Demo login: <b>maya@demo.waggle</b> / <b>password123</b>'
      : 'By signing up you agree to keep meet-ups in public places and treat others kindly.';
  }
  paint();
  wrap.querySelectorAll('.tab').forEach((t) => t.addEventListener('click', () => {
    mode = t.dataset.tab;
    wrap.querySelectorAll('.tab').forEach((x) => x.classList.toggle('active', x === t));
    paint();
  }));
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = Object.fromEntries(new FormData(form).entries());
    try {
      const data = await api('POST', mode === 'login' ? '/api/auth/login' : '/api/auth/register', fd);
      state.token = data.token;
      localStorage.setItem('waggle_token', data.token);
      await loadMe();
      state.view = 'deck';
      render();
    } catch (err) { toast(err.message); }
  });
}

// ---------------- onboarding ----------------
function renderOnboarding() {
  const app = $('#app');
  app.innerHTML = '';
  app.appendChild(h(`<h2 class="section-title">Welcome, ${esc(state.user.displayName)}! 🐾</h2>`));
  app.appendChild(h(`<p class="muted" style="color:#d7d9f2;margin-bottom:14px">Add your dog to start discovering walking buddies nearby.</p>`));
  const panel = h(`<div class="panel"></div>`);
  panel.appendChild(dogForm());
  app.appendChild(panel);
}

function dogForm(dog) {
  const isEdit = !!dog;
  const f = h(`<form class="dog-form"></form>`);
  f.innerHTML = `
    <div class="row">
      <label>Name<input name="name" required value="${esc(dog?.name || '')}"></label>
      <label>Breed<input name="breed" value="${esc(dog?.breed || '')}" placeholder="e.g. Labrador"></label>
    </div>
    <div class="row">
      <label>Age (yrs)<input name="ageYears" type="number" min="0" max="30" value="${dog?.ageYears ?? ''}"></label>
      <label>Size<select name="size">${opts(['small', 'medium', 'large'], dog?.size || 'medium')}</select></label>
      <label>Sex<select name="sex">${opts(['female', 'male'], dog?.sex || 'female')}</select></label>
    </div>
    <div class="row">
      <label>Energy<select name="energy">${opts(['low', 'medium', 'high'], dog?.energy || 'medium')}</select></label>
      <label>Neutered / Spayed<select name="isFixed">
        <option value="true" ${dog?.isFixed !== false ? 'selected' : ''}>Yes</option>
        <option value="false" ${dog?.isFixed === false ? 'selected' : ''}>No</option>
      </select></label>
    </div>
    <label>Temperament (comma separated)<input name="temperament" value="${esc((dog?.temperament || []).join(', '))}" placeholder="friendly, playful, good with dogs"></label>
    <label>Photo URL (optional)<input name="photoUrl" value="${esc(dog?.photoUrl || '')}" placeholder="https://..."></label>
    <label>Bio<textarea name="bio" rows="2" placeholder="What's your dog like?">${esc(dog?.bio || '')}</textarea></label>
    <button class="btn block" type="submit" style="margin-top:16px">${isEdit ? 'Save changes' : 'Add my dog 🐕'}</button>
  `;
  f.addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = Object.fromEntries(new FormData(f).entries());
    fd.ageYears = fd.ageYears ? Number(fd.ageYears) : undefined;
    fd.isFixed = fd.isFixed === 'true';
    try {
      if (isEdit) { await api('PUT', '/api/dogs/' + dog.id, fd); toast('Dog updated'); }
      else { await api('POST', '/api/dogs', fd); toast('Dog added 🐕'); }
      await loadMe();
      state.view = isEdit ? 'profile' : 'deck';
      render();
    } catch (err) { toast(err.message); }
  });
  return f;
}

// ---------------- discovery deck ----------------
async function renderDeck() {
  const app = $('#app');
  app.innerHTML = '';
  const stage = h(`<div class="deck-stage"><div class="muted" style="color:#d7d9f2">Loading nearby dogs…</div></div>`);
  app.appendChild(stage);
  try { state.deck = (await api('GET', '/api/deck')).deck; }
  catch (err) { toast(err.message); }
  paintDeckCard();
}

function paintDeckCard() {
  const stage = $('.deck-stage');
  if (!stage) return;
  stage.innerHTML = '';
  const card = state.deck[0];
  if (!card) {
    stage.appendChild(h(`<div class="empty-state"><div class="big">🐾</div><h2>That's everyone for now!</h2><p>You've seen all the dogs nearby. Check back soon — new pups join all the time.</p></div>`));
    return;
  }
  const photo = card.photoUrl
    ? `<img class="deck-photo" data-fallback="🐕" src="${esc(card.photoUrl)}">`
    : `<div class="deck-photo-fallback">🐕</div>`;
  const dist = card.distanceKm != null ? `${card.distanceKm} km away` : (card.owner.city || 'Nearby');
  const chips = (card.temperament || []).map((t) => `<span class="chip">${esc(t)}</span>`).join('');
  stage.appendChild(h(`
    <div class="deck-card">
      ${photo}
      <div class="deck-info">
        <h2>${esc(card.name)}${card.ageYears ? `, ${card.ageYears}` : ''}</h2>
        <div class="deck-sub">${esc(card.breed || 'Good dog')} · ${esc(card.size || '')} · ${esc(card.energy || '')} energy</div>
        <div class="chips">
          <span class="chip meta">${esc(card.sex || '')}</span>
          <span class="chip meta">${card.isFixed ? 'neutered' : 'not neutered'}</span>
          ${chips}
        </div>
        <div class="deck-bio">${esc(card.bio || '')}</div>
        <div class="deck-owner"><span class="owner-dot">${initials(card.owner.displayName)}</span> ${esc(card.owner.displayName)} · ${esc(dist)}</div>
      </div>
    </div>`));
  stage.appendChild(h(`<div class="muted" style="color:#d7d9f2">${state.deck.length} dog${state.deck.length > 1 ? 's' : ''} to discover</div>`));
  const actions = h(`
    <div class="deck-actions">
      <button class="circle pass" title="Pass (←)">✕</button>
      <button class="circle like" title="Like (→)">♥</button>
    </div>`);
  stage.appendChild(actions);
  wireImages(stage);
  actions.querySelector('.pass').addEventListener('click', () => doSwipe(card, 'pass'));
  actions.querySelector('.like').addEventListener('click', () => doSwipe(card, 'like'));
}

async function doSwipe(card, direction) {
  state.deck.shift();
  paintDeckCard();
  try {
    const data = await api('POST', '/api/swipe', { targetDogId: card.id, direction });
    if (data.match) { showMatch(data.match); updateBadge(); }
  } catch (err) { toast(err.message); }
}

function showMatch(m) {
  state.lastMatch = m;
  const dog = m.otherDogs[0];
  $('#matchText').innerHTML = `You and <b>${esc(m.otherUser.displayName)}</b>${dog ? ` (with ${esc(dog.name)})` : ''} both want to walk together.`;
  $('#matchModal').classList.remove('hidden');
}

// ---------------- matches ----------------
async function renderMatches() {
  const app = $('#app');
  app.innerHTML = '';
  app.appendChild(h(`<h2 class="section-title">Your matches</h2>`));
  const list = h(`<div class="match-list"></div>`);
  app.appendChild(list);
  try {
    const data = await api('GET', '/api/matches');
    if (data.matches.length === 0) {
      list.appendChild(h(`<div class="empty-state"><div class="big">💛</div><h2>No matches yet</h2><p>Head to Discover and like some dogs!</p></div>`));
      return;
    }
    for (const m of data.matches) {
      const dog = m.otherDogs[0];
      const av = dog?.photoUrl
        ? `<img class="match-avatar" data-fallback="🐕" data-fbclass="match-avatar" src="${esc(dog.photoUrl)}">`
        : `<div class="match-avatar">🐕</div>`;
      const last = m.lastMessage ? (m.lastMessage.mine ? 'You: ' : '') + m.lastMessage.body : 'Say hello 👋';
      const row = h(`<div class="match-row">${av}<div class="match-meta"><h3>${esc(m.otherUser.displayName)}${dog ? ` &amp; ${esc(dog.name)}` : ''}</h3><div class="match-last">${esc(last)}</div></div></div>`);
      row.addEventListener('click', () => openChat(m.id));
      list.appendChild(row);
    }
    wireImages(list);
  } catch (err) { toast(err.message); }
}

// ---------------- chat ----------------
function openChat(matchId) { state.currentMatchId = matchId; state.view = 'chat'; render(); }

async function renderChat() {
  const app = $('#app');
  app.innerHTML = '';
  let payload;
  try { payload = await api('GET', '/api/matches/' + state.currentMatchId + '/messages'); }
  catch (err) { toast(err.message); setView('matches'); return; }
  const match = payload.match;

  const head = h(`<div class="chat-head">
      <button class="back-btn" id="chatBack">←</button>
      <div><h2>${esc(match.otherUser.displayName)}${match.otherDogs[0] ? ` &amp; ${esc(match.otherDogs[0].name)}` : ''}</h2><div class="muted">${esc(match.otherUser.city || 'Nearby')}</div></div>
      <div style="flex:1"></div>
      <button class="back-btn" id="chatReport">⚠ Report</button>
    </div>`);
  app.appendChild(head);
  $('#chatBack').addEventListener('click', () => setView('matches'));
  $('#chatReport').addEventListener('click', () => openReport(match.otherUser));

  const grid = h(`<div class="chat-grid"></div>`);
  app.appendChild(grid);
  grid.appendChild(h(`
    <div class="chat-box">
      <div class="messages" id="messages"></div>
      <form class="chat-input" id="msgForm">
        <input id="msgInput" placeholder="Message ${esc(match.otherUser.displayName)}…" autocomplete="off">
        <button class="btn" type="submit">Send</button>
      </form>
    </div>`));
  grid.appendChild(buildWalkPanel(match));

  paintMessages(payload.messages);
  $('#msgForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const input = $('#msgInput');
    const body = input.value.trim();
    if (!body) return;
    input.value = '';
    try { await api('POST', '/api/matches/' + state.currentMatchId + '/messages', { body }); await refreshMessages(); }
    catch (err) { toast(err.message); }
  });

  loadWalks(match);
  startChatPoll();
}

function paintMessages(messages) {
  const box = $('#messages');
  if (!box) return;
  box.innerHTML = messages.map((m) => `<div class="msg ${m.mine ? 'me' : 'them'}">${esc(m.body)}<span class="t">${fmtTime(m.createdAt)}</span></div>`).join('');
  box.scrollTop = box.scrollHeight;
}
async function refreshMessages() {
  if (!state.currentMatchId) return;
  try { paintMessages((await api('GET', '/api/matches/' + state.currentMatchId + '/messages')).messages); }
  catch { /* ignore transient */ }
}
function startChatPoll() { stopChatPoll(); state.chatPoll = setInterval(refreshMessages, 3000); }
function stopChatPoll() { if (state.chatPoll) { clearInterval(state.chatPoll); state.chatPoll = null; } }

function buildWalkPanel(match) {
  const panel = h(`
    <div class="walk-panel">
      <h3>Plan a walk 🌳</h3>
      <p class="muted">Pick a public, dog-friendly spot.</p>
      <form id="walkForm">
        <label>Where<input name="locationName" placeholder="e.g. Hyde Park, by the Italian Gardens" required></label>
        <label>When<input name="scheduledAt" type="datetime-local" required></label>
        <button class="btn block" type="submit" style="margin-top:12px">Propose walk</button>
      </form>
      <div id="walkList"></div>
      <div class="safety-note">🛡️ Safety first: meet in a busy public place, tell a friend where you'll be, and trust your instincts.</div>
    </div>`);
  panel.querySelector('#walkForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = Object.fromEntries(new FormData(e.target).entries());
    try {
      await api('POST', '/api/matches/' + match.id + '/walks', fd);
      e.target.reset();
      await loadWalks(match);
      await refreshMessages();
      toast('Walk proposed 🐾');
    } catch (err) { toast(err.message); }
  });
  return panel;
}

async function loadWalks(match) {
  const list = $('#walkList');
  if (!list) return;
  let walks = [];
  try { walks = (await api('GET', '/api/matches/' + match.id + '/walks')).walks; }
  catch { return; }
  if (walks.length === 0) { list.innerHTML = ''; return; }
  list.innerHTML = '<h4 style="margin:16px 0 4px">Walks</h4>';
  for (const w of walks) {
    const mine = w.proposedBy === state.user.id;
    const el = h(`<div class="walk">
        <div class="where">${esc(w.locationName)}</div>
        <div class="when">${fmtDateTime(w.scheduledAt)}</div>
        <span class="walk-status s-${w.status}">${w.status}</span>
        <div class="walk-actions"></div>
      </div>`);
    const acts = el.querySelector('.walk-actions');
    if (w.status === 'proposed' && !mine) {
      acts.appendChild(actBtn('Accept', 'btn', () => respondWalk(w, 'accepted', match)));
      acts.appendChild(actBtn('Decline', 'btn ghost', () => respondWalk(w, 'declined', match)));
    } else if (w.status === 'proposed' && mine) {
      acts.appendChild(h(`<span class="muted">Waiting for ${esc(match.otherUser.displayName)}…</span>`));
      acts.appendChild(actBtn('Cancel', 'btn ghost', () => respondWalk(w, 'cancelled', match)));
    } else if (w.status === 'accepted') {
      acts.appendChild(actBtn('Mark done', 'btn ghost', () => respondWalk(w, 'completed', match)));
      acts.appendChild(actBtn('Cancel', 'btn ghost', () => respondWalk(w, 'cancelled', match)));
    }
    list.appendChild(el);
  }
}
function actBtn(label, cls, fn) {
  const b = h(`<button class="${cls}">${label}</button>`);
  b.addEventListener('click', fn);
  return b;
}
async function respondWalk(w, status, match) {
  try { await api('POST', '/api/walks/' + w.id + '/respond', { status }); await loadWalks(match); toast('Walk ' + status); }
  catch (err) { toast(err.message); }
}

// ---------------- profile ----------------
async function renderProfile() {
  const app = $('#app');
  app.innerHTML = '';
  await loadMe();
  const u = state.user;
  app.appendChild(h(`<h2 class="section-title">Your profile</h2>`));
  const panel = h(`<div class="panel"></div>`);
  const cityOpts = CITIES.map((c) => `<option ${u.city === c.name ? 'selected' : ''} value="${c.name}">${c.name}</option>`).join('');
  const form = h(`<form id="meForm">
      <div class="row">
        <label>Name<input name="displayName" value="${esc(u.displayName)}" required></label>
        <label>City<select name="city"><option value="">—</option>${cityOpts}</select></label>
      </div>
      <label>Photo URL (optional)<input name="photoUrl" value="${esc(u.photoUrl || '')}" placeholder="https://..."></label>
      <label>Bio<textarea name="bio" rows="2" placeholder="A bit about you">${esc(u.bio || '')}</textarea></label>
      <button class="btn" type="submit" style="margin-top:14px">Save profile</button>
    </form>`);
  panel.appendChild(form);
  app.appendChild(panel);
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = Object.fromEntries(new FormData(form).entries());
    const city = CITIES.find((c) => c.name === fd.city);
    if (city) { fd.lat = city.lat; fd.lng = city.lng; }
    try { await api('PUT', '/api/me', fd); await loadMe(); toast('Profile saved'); }
    catch (err) { toast(err.message); }
  });

  app.appendChild(h(`<div class="divider"></div>`));
  app.appendChild(h(`<h2 class="section-title">Your dogs</h2>`));
  const grid = h(`<div class="dog-grid"></div>`);
  for (const d of state.dogs) {
    const img = d.photoUrl ? `<img data-fallback="🐕" data-fbclass="ph" src="${esc(d.photoUrl)}">` : `<div class="ph">🐕</div>`;
    const card = h(`<div class="dog-card">${img}<div class="body"><h4>${esc(d.name)}</h4><div class="muted">${esc(d.breed || '')} · ${esc(d.size || '')}</div><div style="display:flex;gap:8px;margin-top:10px"><button class="btn ghost edit" style="padding:7px 12px">Edit</button><button class="btn ghost del" style="padding:7px 12px">Delete</button></div></div></div>`);
    card.querySelector('.edit').addEventListener('click', () => openDogEditor(d));
    card.querySelector('.del').addEventListener('click', () => delDog(d));
    grid.appendChild(card);
  }
  app.appendChild(grid);
  wireImages(grid);

  const addPanel = h(`<div class="panel" style="margin-top:18px"><h3 style="margin-top:0">Add another dog</h3></div>`);
  addPanel.appendChild(dogForm());
  app.appendChild(addPanel);
}

function openDogEditor(dog) {
  const modal = h(`<div class="modal"><div class="modal-card" style="max-height:90vh;overflow:auto"><h3>Edit ${esc(dog.name)}</h3></div></div>`);
  const card = modal.querySelector('.modal-card');
  const form = dogForm(dog);
  form.addEventListener('submit', () => setTimeout(() => modal.remove(), 60));
  card.appendChild(form);
  const close = h(`<button class="btn ghost" style="margin-top:10px;width:100%">Close</button>`);
  close.addEventListener('click', () => modal.remove());
  card.appendChild(close);
  document.body.appendChild(modal);
}

async function delDog(d) {
  if (!confirm('Delete ' + d.name + '?')) return;
  try { await api('DELETE', '/api/dogs/' + d.id); await loadMe(); render(); toast('Deleted'); }
  catch (err) { toast(err.message); }
}

// ---------------- report / block ----------------
function openReport(user) {
  state.reportUser = user;
  $('#reportWho').textContent = 'Reporting ' + user.displayName;
  $('#reportDetails').value = '';
  $('#reportModal').classList.remove('hidden');
}
async function submitReport() {
  const u = state.reportUser;
  if (!u) return;
  try {
    await api('POST', '/api/report', { userId: u.id, reason: $('#reportReason').value, details: $('#reportDetails').value });
    await api('POST', '/api/block', { userId: u.id });
    $('#reportModal').classList.add('hidden');
    toast('Reported & blocked');
    await updateBadge();
    setView('matches');
  } catch (err) { toast(err.message); }
}

// ---------------- boot ----------------
async function logout() {
  try { await api('POST', '/api/auth/logout'); } catch { /* ignore */ }
  state.token = null; state.user = null; state.dogs = [];
  localStorage.removeItem('waggle_token');
  render();
}

function wireGlobal() {
  document.querySelectorAll('[data-nav]').forEach((b) => b.addEventListener('click', () => setView(b.dataset.nav)));
  $('#logoutBtn').addEventListener('click', logout);
  $('#matchSayHi').addEventListener('click', () => { $('#matchModal').classList.add('hidden'); if (state.lastMatch) openChat(state.lastMatch.matchId); });
  $('#matchKeepSwiping').addEventListener('click', () => $('#matchModal').classList.add('hidden'));
  $('#reportCancel').addEventListener('click', () => $('#reportModal').classList.add('hidden'));
  $('#reportSubmit').addEventListener('click', submitReport);
  document.addEventListener('keydown', (e) => {
    if (state.view !== 'deck' || !state.deck[0]) return;
    if (e.key === 'ArrowLeft') doSwipe(state.deck[0], 'pass');
    if (e.key === 'ArrowRight') doSwipe(state.deck[0], 'like');
  });
}

async function boot() {
  wireGlobal();
  if (state.token) {
    try { await loadMe(); state.view = 'deck'; }
    catch { state.token = null; localStorage.removeItem('waggle_token'); }
  }
  render();
}
boot();
