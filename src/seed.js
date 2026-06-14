// Seeds demo owners + dogs so the discovery deck is never empty.
// Owners flagged `autoLikeBack: true` will instantly like one of your dogs back when
// you like theirs — that lets you experience a "match" the moment you start swiping.
import { db, save, id } from './db.js';
import { hashPassword } from './auth.js';

// Central London-ish coordinates with small jitter so distances look realistic.
const LONDON = { lat: 51.5074, lng: -0.1278 };
function near(base, kmJitter = 6) {
  const dLat = (Math.random() - 0.5) * (kmJitter / 111);
  const dLng = (Math.random() - 0.5) * (kmJitter / (111 * Math.cos((base.lat * Math.PI) / 180)));
  return { lat: +(base.lat + dLat).toFixed(5), lng: +(base.lng + dLng).toFixed(5) };
}

const SEED = [
  { owner: 'Maya', city: 'London', dog: { name: 'Biscuit', breed: 'Golden Retriever', ageYears: 3, size: 'large', sex: 'female', isFixed: true, energy: 'high', temperament: ['friendly', 'playful', 'good with dogs'], bio: 'Lives for tennis balls and muddy puddles.' }, autoLikeBack: true },
  { owner: 'Tom', city: 'London', dog: { name: 'Pixel', breed: 'French Bulldog', ageYears: 2, size: 'small', sex: 'male', isFixed: true, energy: 'medium', temperament: ['chill', 'cuddly', 'snorts a lot'], bio: 'Short walks, long naps. Will trade snacks for belly rubs.' }, autoLikeBack: true },
  { owner: 'Priya', city: 'London', dog: { name: 'Mochi', breed: 'Shiba Inu', ageYears: 4, size: 'medium', sex: 'female', isFixed: true, energy: 'medium', temperament: ['independent', 'curious', 'sassy'], bio: 'Judges you, but politely. Loves a brisk morning loop.' }, autoLikeBack: true },
  { owner: 'Leah', city: 'London', dog: { name: 'Rocco', breed: 'Border Collie', ageYears: 5, size: 'medium', sex: 'male', isFixed: true, energy: 'high', temperament: ['smart', 'energetic', 'needs a job'], bio: 'Will herd your other dogs. Frisbee world champion (self-declared).' }, autoLikeBack: true },
  { owner: 'Sam', city: 'London', dog: { name: 'Luna', breed: 'Cockapoo', ageYears: 1, size: 'small', sex: 'female', isFixed: false, energy: 'high', temperament: ['bouncy', 'friendly', 'puppy energy'], bio: 'Everyone is my best friend. Especially you.' }, autoLikeBack: true },
  { owner: 'Dani', city: 'London', dog: { name: 'Bear', breed: 'Bernese Mountain Dog', ageYears: 6, size: 'large', sex: 'male', isFixed: true, energy: 'low', temperament: ['gentle giant', 'calm', 'good with kids'], bio: 'Slow strolls and a good sniff. No drama, ever.' }, autoLikeBack: false },
  { owner: 'Noah', city: 'London', dog: { name: 'Pepper', breed: 'Miniature Schnauzer', ageYears: 7, size: 'small', sex: 'female', isFixed: true, energy: 'medium', temperament: ['talkative', 'loyal', 'opinionated'], bio: 'Beard goals. Will bark at exactly one specific bin.' }, autoLikeBack: false },
  { owner: 'Ava', city: 'London', dog: { name: 'Diesel', breed: 'Staffordshire Bull Terrier', ageYears: 4, size: 'medium', sex: 'male', isFixed: true, energy: 'high', temperament: ['affectionate', 'strong', 'people-lover'], bio: 'A muscle hippo who thinks he is a lapdog.' }, autoLikeBack: true },
  { owner: 'Kai', city: 'London', dog: { name: 'Willow', breed: 'Whippet', ageYears: 3, size: 'medium', sex: 'female', isFixed: true, energy: 'high', temperament: ['fast', 'sweet', 'sofa connoisseur'], bio: '0-30mph then immediately needs a blanket.' }, autoLikeBack: false },
  { owner: 'Ines', city: 'London', dog: { name: 'Olive', breed: 'Dachshund', ageYears: 2, size: 'small', sex: 'female', isFixed: true, energy: 'medium', temperament: ['brave', 'stubborn', 'burrows'], bio: 'Long dog, big personality. Tunnels under blankets.' }, autoLikeBack: true },
];

export function seedIfEmpty() {
  if (db.users.length > 0) return false;
  return doSeed();
}

export function doSeed() {
  let photoId = 10;
  for (const entry of SEED) {
    const loc = near(LONDON);
    const userId = id();
    db.users.push({
      id: userId,
      email: `${entry.owner.toLowerCase()}@demo.waggle`,
      displayName: entry.owner,
      passwordHash: hashPassword('password123'),
      bio: `${entry.owner} • dog person • here for good walks.`,
      city: entry.city,
      lat: loc.lat,
      lng: loc.lng,
      photoUrl: '',
      isSeed: true,
      autoLikeBack: entry.autoLikeBack,
      createdAt: new Date().toISOString(),
    });
    db.dogs.push({
      id: id(),
      ownerId: userId,
      ...entry.dog,
      photoUrl: `https://placedog.net/500/500?id=${photoId++}`,
      createdAt: new Date().toISOString(),
    });
  }
  save();
  return true;
}

// Allow `npm run seed` to (re)seed from a clean slate.
const isDirectRun = process.argv[1] && process.argv[1].endsWith('seed.js');
if (isDirectRun) {
  if (process.argv.includes('--force')) {
    db.users = db.users.filter((u) => !u.isSeed);
    // Drop dogs whose owners no longer exist, then reseed.
    const ids = new Set(db.users.map((u) => u.id));
    db.dogs = db.dogs.filter((d) => ids.has(d.ownerId));
    save();
  }
  const did = seedIfEmpty();
  console.log(did ? `Seeded ${SEED.length} demo dogs.` : 'Database already has users — nothing seeded. Use `npm run seed` to force.');
}
