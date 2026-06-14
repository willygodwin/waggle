import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { db, save, id } from './src/db.js';
import { hashPassword, verifyPassword, createToken, authMiddleware } from './src/auth.js';
import { seedIfEmpty } from './src/seed.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// ---------- helpers ----------
function publicUser(u) {
  if (!u) return null;
  const { passwordHash, autoLikeBack, isSeed, ...safe } = u;
  return safe;
}

function findUser(userId) {
  return db.users.find((u) => u.id === userId);
}

function dogsOf(userId) {
  return db.dogs.filter((d) => d.ownerId === userId);
}

function haversineKm(a, b) {
  if (a?.lat == null || a?.lng == null || b?.lat == null || b?.lng == null) return null;
  const R = 6371;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const lat1 = (a.lat * Math.PI) / 180;
  const lat2 = (b.lat * Math.PI) / 180;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  return +(R * 2 * Math.asin(Math.sqrt(h))).toFixed(1);
}

function isBlockedBetween(a, b) {
  return db.blocks.some(
    (x) => (x.blockerId === a && x.blockedId === b) || (x.blockerId === b && x.blockedId === a),
  );
}

function matchBetween(a, b) {
  return db.matches.find(
    (m) => (m.userAId === a && m.userBId === b) || (m.userAId === b && m.userBId === a),
  );
}

// Record (or update) a swipe. Returns true if it was a fresh like.
function recordSwipe(swiperUserId, targetDogId, direction) {
  const existing = db.swipes.find(
    (s) => s.swiperUserId === swiperUserId && s.targetDogId === targetDogId,
  );
  if (existing) {
    existing.direction = direction;
    existing.createdAt = new Date().toISOString();
    return false;
  }
  db.swipes.push({ id: id(), swiperUserId, targetDogId, direction, createdAt: new Date().toISOString() });
  return true;
}

// Has `userId` liked any dog owned by `ownerId`?
function hasLikedOwnersDog(userId, ownerId) {
  const ownerDogIds = new Set(dogsOf(ownerId).map((d) => d.id));
  return db.swipes.some(
    (s) => s.swiperUserId === userId && s.direction === 'like' && ownerDogIds.has(s.targetDogId),
  );
}

// Create a match between two users if one doesn't already exist.
function ensureMatch(userAId, userBId) {
  let m = matchBetween(userAId, userBId);
  if (m) return { match: m, isNew: false };
  m = { id: id(), userAId, userBId, createdAt: new Date().toISOString() };
  db.matches.push(m);
  return { match: m, isNew: true };
}

function matchView(m, meId) {
  const otherId = m.userAId === meId ? m.userBId : m.userAId;
  const other = findUser(otherId);
  const msgs = db.messages.filter((x) => x.matchId === m.id).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const last = msgs[msgs.length - 1] || null;
  return {
    id: m.id,
    createdAt: m.createdAt,
    otherUser: publicUser(other),
    otherDogs: dogsOf(otherId),
    lastMessage: last ? { body: last.body, createdAt: last.createdAt, mine: last.senderId === meId } : null,
    messageCount: msgs.length,
  };
}

// ---------- auth ----------
app.post('/api/auth/register', (req, res) => {
  const { email, password, displayName } = req.body || {};
  if (!email || !password || !displayName) return res.status(400).json({ error: 'email, password and displayName are required.' });
  if (String(password).length < 6) return res.status(400).json({ error: 'Password must be at least 6 characters.' });
  const exists = db.users.find((u) => u.email.toLowerCase() === String(email).toLowerCase());
  if (exists) return res.status(409).json({ error: 'An account with that email already exists.' });
  const user = {
    id: id(),
    email: String(email).toLowerCase(),
    displayName: String(displayName).trim(),
    passwordHash: hashPassword(String(password)),
    bio: '',
    city: '',
    lat: null,
    lng: null,
    photoUrl: '',
    createdAt: new Date().toISOString(),
  };
  db.users.push(user);
  const token = createToken(user.id);
  res.json({ token, user: publicUser(user) });
});

app.post('/api/auth/login', (req, res) => {
  const { email, password } = req.body || {};
  const user = db.users.find((u) => u.email.toLowerCase() === String(email || '').toLowerCase());
  if (!user || !verifyPassword(String(password || ''), user.passwordHash)) {
    return res.status(401).json({ error: 'Invalid email or password.' });
  }
  const token = createToken(user.id);
  res.json({ token, user: publicUser(user) });
});

app.post('/api/auth/logout', authMiddleware, (req, res) => {
  delete db.tokens[req.token];
  save();
  res.json({ ok: true });
});

// ---------- me / profile ----------
app.get('/api/me', authMiddleware, (req, res) => {
  res.json({ user: publicUser(req.user), dogs: dogsOf(req.user.id) });
});

app.put('/api/me', authMiddleware, (req, res) => {
  const { displayName, bio, city, lat, lng, photoUrl } = req.body || {};
  if (displayName !== undefined) req.user.displayName = String(displayName).trim();
  if (bio !== undefined) req.user.bio = String(bio);
  if (city !== undefined) req.user.city = String(city);
  if (photoUrl !== undefined) req.user.photoUrl = String(photoUrl);
  if (lat !== undefined) req.user.lat = lat === null ? null : Number(lat);
  if (lng !== undefined) req.user.lng = lng === null ? null : Number(lng);
  save();
  res.json({ user: publicUser(req.user) });
});

// ---------- dogs ----------
const DOG_FIELDS = ['name', 'breed', 'ageYears', 'size', 'sex', 'isFixed', 'energy', 'temperament', 'bio', 'photoUrl'];

app.post('/api/dogs', authMiddleware, (req, res) => {
  const body = req.body || {};
  if (!body.name) return res.status(400).json({ error: 'Your dog needs a name.' });
  const dog = { id: id(), ownerId: req.user.id, createdAt: new Date().toISOString(), temperament: [], photoUrl: '' };
  for (const f of DOG_FIELDS) if (body[f] !== undefined) dog[f] = body[f];
  if (typeof dog.temperament === 'string') dog.temperament = dog.temperament.split(',').map((s) => s.trim()).filter(Boolean);
  db.dogs.push(dog);
  save();
  res.json({ dog });
});

app.put('/api/dogs/:id', authMiddleware, (req, res) => {
  const dog = db.dogs.find((d) => d.id === req.params.id && d.ownerId === req.user.id);
  if (!dog) return res.status(404).json({ error: 'Dog not found.' });
  const body = req.body || {};
  for (const f of DOG_FIELDS) if (body[f] !== undefined) dog[f] = body[f];
  if (typeof dog.temperament === 'string') dog.temperament = dog.temperament.split(',').map((s) => s.trim()).filter(Boolean);
  save();
  res.json({ dog });
});

app.delete('/api/dogs/:id', authMiddleware, (req, res) => {
  const idx = db.dogs.findIndex((d) => d.id === req.params.id && d.ownerId === req.user.id);
  if (idx === -1) return res.status(404).json({ error: 'Dog not found.' });
  db.dogs.splice(idx, 1);
  save();
  res.json({ ok: true });
});

// ---------- discovery deck ----------
app.get('/api/deck', authMiddleware, (req, res) => {
  const me = req.user;
  const swipedDogIds = new Set(db.swipes.filter((s) => s.swiperUserId === me.id).map((s) => s.targetDogId));
  const cards = db.dogs
    .filter((d) => d.ownerId !== me.id)
    .filter((d) => !swipedDogIds.has(d.id))
    .filter((d) => !isBlockedBetween(me.id, d.ownerId))
    .map((d) => {
      const owner = findUser(d.ownerId);
      return {
        ...d,
        owner: publicUser(owner),
        distanceKm: haversineKm(me, owner),
      };
    })
    .sort((a, b) => {
      if (a.distanceKm == null) return 1;
      if (b.distanceKm == null) return -1;
      return a.distanceKm - b.distanceKm;
    });
  res.json({ deck: cards });
});

// ---------- swipe ----------
app.post('/api/swipe', authMiddleware, (req, res) => {
  const { targetDogId, direction } = req.body || {};
  if (!['like', 'pass'].includes(direction)) return res.status(400).json({ error: 'direction must be "like" or "pass".' });
  const target = db.dogs.find((d) => d.id === targetDogId);
  if (!target) return res.status(404).json({ error: 'Dog not found.' });
  if (target.ownerId === req.user.id) return res.status(400).json({ error: "That's your own dog." });
  if (isBlockedBetween(req.user.id, target.ownerId)) return res.status(403).json({ error: 'Unavailable.' });

  recordSwipe(req.user.id, targetDogId, direction);

  if (direction !== 'like') {
    save();
    return res.json({ match: null });
  }

  const owner = findUser(target.ownerId);

  // Demo magic: some seed owners like you straight back so you can feel a match.
  if (owner?.autoLikeBack) {
    const myDogs = dogsOf(req.user.id);
    if (myDogs.length > 0 && !hasLikedOwnersDog(owner.id, req.user.id)) {
      recordSwipe(owner.id, myDogs[0].id, 'like');
    }
  }

  // Mutual like? (each owner has liked at least one of the other's dogs)
  let matchPayload = null;
  if (hasLikedOwnersDog(owner.id, req.user.id) && hasLikedOwnersDog(req.user.id, owner.id)) {
    const { match, isNew } = ensureMatch(req.user.id, owner.id);
    if (isNew) {
      matchPayload = {
        matchId: match.id,
        otherUser: publicUser(owner),
        otherDogs: dogsOf(owner.id),
      };
    }
  }
  save();
  res.json({ match: matchPayload });
});

// ---------- matches ----------
app.get('/api/matches', authMiddleware, (req, res) => {
  const mine = db.matches
    .filter((m) => m.userAId === req.user.id || m.userBId === req.user.id)
    .filter((m) => {
      const otherId = m.userAId === req.user.id ? m.userBId : m.userAId;
      return !isBlockedBetween(req.user.id, otherId);
    })
    .map((m) => matchView(m, req.user.id))
    .sort((a, b) => {
      const at = a.lastMessage?.createdAt || a.createdAt;
      const bt = b.lastMessage?.createdAt || b.createdAt;
      return bt.localeCompare(at);
    });
  res.json({ matches: mine });
});

function getMyMatch(req, res) {
  const m = db.matches.find((x) => x.id === req.params.id);
  if (!m || (m.userAId !== req.user.id && m.userBId !== req.user.id)) {
    res.status(404).json({ error: 'Match not found.' });
    return null;
  }
  return m;
}

app.get('/api/matches/:id/messages', authMiddleware, (req, res) => {
  const m = getMyMatch(req, res);
  if (!m) return;
  const messages = db.messages
    .filter((x) => x.matchId === m.id)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
    .map((x) => ({ id: x.id, body: x.body, createdAt: x.createdAt, mine: x.senderId === req.user.id }));
  res.json({ messages, match: matchView(m, req.user.id) });
});

app.post('/api/matches/:id/messages', authMiddleware, (req, res) => {
  const m = getMyMatch(req, res);
  if (!m) return;
  const body = String(req.body?.body || '').trim();
  if (!body) return res.status(400).json({ error: 'Message is empty.' });
  const msg = { id: id(), matchId: m.id, senderId: req.user.id, body: body.slice(0, 2000), createdAt: new Date().toISOString() };
  db.messages.push(msg);
  save();
  res.json({ message: { ...msg, mine: true } });
});

// ---------- walks ----------
app.get('/api/matches/:id/walks', authMiddleware, (req, res) => {
  const m = getMyMatch(req, res);
  if (!m) return;
  const walks = db.walks.filter((w) => w.matchId === m.id).sort((a, b) => a.scheduledAt.localeCompare(b.scheduledAt));
  res.json({ walks });
});

app.post('/api/matches/:id/walks', authMiddleware, (req, res) => {
  const m = getMyMatch(req, res);
  if (!m) return;
  const { locationName, scheduledAt } = req.body || {};
  if (!locationName || !scheduledAt) return res.status(400).json({ error: 'A meeting spot and time are required.' });
  const walk = {
    id: id(),
    matchId: m.id,
    proposedBy: req.user.id,
    locationName: String(locationName).slice(0, 200),
    scheduledAt: String(scheduledAt),
    status: 'proposed',
    createdAt: new Date().toISOString(),
  };
  db.walks.push(walk);
  // Drop a system-style message into the chat so it's visible in context.
  db.messages.push({
    id: id(),
    matchId: m.id,
    senderId: req.user.id,
    body: `🐾 Proposed a walk at ${walk.locationName} on ${new Date(walk.scheduledAt).toLocaleString()}.`,
    createdAt: new Date().toISOString(),
  });
  save();
  res.json({ walk });
});

app.post('/api/walks/:id/respond', authMiddleware, (req, res) => {
  const walk = db.walks.find((w) => w.id === req.params.id);
  if (!walk) return res.status(404).json({ error: 'Walk not found.' });
  const m = db.matches.find((x) => x.id === walk.matchId);
  if (!m || (m.userAId !== req.user.id && m.userBId !== req.user.id)) return res.status(404).json({ error: 'Walk not found.' });
  const status = String(req.body?.status || '');
  if (!['accepted', 'declined', 'cancelled', 'completed'].includes(status)) return res.status(400).json({ error: 'Invalid status.' });
  // The proposer can't "accept" their own proposal.
  if ((status === 'accepted' || status === 'declined') && walk.proposedBy === req.user.id) {
    return res.status(400).json({ error: 'Wait for the other owner to respond to your proposal.' });
  }
  walk.status = status;
  save();
  res.json({ walk });
});

// ---------- safety: block & report ----------
app.post('/api/block', authMiddleware, (req, res) => {
  const blockedId = String(req.body?.userId || '');
  if (!findUser(blockedId)) return res.status(404).json({ error: 'User not found.' });
  if (!isBlockedBetween(req.user.id, blockedId)) {
    db.blocks.push({ blockerId: req.user.id, blockedId, createdAt: new Date().toISOString() });
    save();
  }
  res.json({ ok: true });
});

app.post('/api/report', authMiddleware, (req, res) => {
  const { userId, reason, details } = req.body || {};
  if (!findUser(String(userId || ''))) return res.status(404).json({ error: 'User not found.' });
  db.reports.push({
    id: id(),
    reporterId: req.user.id,
    reportedUserId: String(userId),
    reason: String(reason || 'unspecified'),
    details: String(details || '').slice(0, 1000),
    status: 'open',
    createdAt: new Date().toISOString(),
  });
  save();
  res.json({ ok: true });
});

// ---------- health check (used by Railway / uptime probes) ----------
app.get('/healthz', (req, res) => res.json({ ok: true, uptime: process.uptime() }));

// ---------- boot ----------
seedIfEmpty();
app.listen(PORT, () => {
  console.log(`\n🐾 Waggle is running → http://localhost:${PORT}\n`);
});
