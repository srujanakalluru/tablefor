import { MEALS } from './config.js';

const VIBE_RANK = { quiet: 0, balanced: 1, lively: 2 };

const GOOD_FOR_COPY = {
  date: 'Good for couples',
  'small-family': 'Loved by parents',
  'big-family': 'Great for big families',
  friends: 'Great for groups',
  work: 'Easy to talk business',
};

const FEATURE_COPY = {
  bar: 'Full bar',
};

const VIBE_COPY = {
  quiet: 'Quiet room',
  balanced: 'Relaxed buzz',
  lively: 'Lively crowd',
};

const VIBE_GUESS_COPY = {
  quiet: 'Likely quiet',
  balanced: 'Likely relaxed',
  lively: 'Likely lively',
};

const TIER_COPY = { high: 'Upscale' };

// The tier each kind of company usually wants. Friends are happy with any.
const WANTED_TIER = {
  date: 'high',
  'small-family': 'high',
  work: 'high',
};

const WEIGHTS = {
  vibeGap: [4, 1, -4],
  goodFor: 4,
  wantedTier: 2,
  busyForQuiet: 6,
  calmForQuiet: 2,
  busyForFriends: 1,
  baseRating: 4,
  perRatingPoint: 4,
  perKm: 0.15,
  unknownKm: 5,
  minimum: 2,
};

// A place must be open for at least this many hours of the meal's window.
const MIN_MEAL_HOURS = 1.5;

// A place that opens too late in the meal, or closes too early, is out.
// Places with no known hours or meals stay in.
function servesMeal(r, meal) {
  if (r.meals) return r.meals.includes(meal);
  const [from, to] = MEALS.find((m) => m.id === meal).hours;
  const { opensAt, closesAt } = r.hours || {};
  if (opensAt != null && opensAt > to - MIN_MEAL_HOURS) return false;
  if (closesAt != null && closesAt < from + MIN_MEAL_HOURS) return false;
  return true;
}

// Returns { out } when a restaurant is excluded, null when a cuisine filter
// hides it, otherwise { score, why }.
export function scoreRestaurant(r, p) {
  const hasDistance = Number.isFinite(r.distanceKm);
  if (p.maxKm && hasDistance && r.distanceKm > p.maxKm) {
    return { out: 'too far' };
  }
  if (!servesMeal(r, p.meal)) return { out: 'wrong meal' };
  if (p.cuisines.length && !p.cuisines.some((c) => r.cuisines.includes(c))) {
    return null;
  }
  if (p.company === 'date' && r.crowd === 'busy' && !r.crowdGuessed) {
    return { out: 'too busy' };
  }
  if (p.musts.some((m) => !r.features.includes(m))) {
    return { out: 'missing a must-have' };
  }

  let score = 0;
  const why = [];

  // Places with no vibe data count as a middle match.
  const gap = r.vibe ? Math.abs(VIBE_RANK[r.vibe] - VIBE_RANK[p.vibe]) : 1;
  score += WEIGHTS.vibeGap[gap];
  if (r.vibe && gap === 0) {
    why.push((r.vibeGuessed ? VIBE_GUESS_COPY : VIBE_COPY)[p.vibe]);
  }

  if (r.goodFor.includes(p.company)) {
    score += WEIGHTS.goodFor;
    why.push(GOOD_FOR_COPY[p.company]);
  }

  if (r.tier && r.tier === WANTED_TIER[p.company]) {
    score += WEIGHTS.wantedTier;
    why.push(TIER_COPY[r.tier]);
  }

  if (p.company === 'small-family' || p.company === 'date') {
    if (r.crowd === 'busy') score -= WEIGHTS.busyForQuiet;
    if (r.crowd === 'calm') {
      score += WEIGHTS.calmForQuiet;
      why.push(r.crowdGuessed ? 'Likely less crowded' : 'Rarely crowded');
    }
  }
  if (p.company === 'friends' && r.crowd === 'busy') {
    score += WEIGHTS.busyForFriends;
  }

  score += lookTaste(r, p.look, why);

  p.musts.forEach((m) => why.push(FEATURE_COPY[m]));

  const rating = Number.isFinite(r.rating) ? r.rating : WEIGHTS.baseRating;
  const km = hasDistance ? r.distanceKm : WEIGHTS.unknownKm;
  score +=
    (rating - WEIGHTS.baseRating) * WEIGHTS.perRatingPoint -
    km * WEIGHTS.perKm;
  if (score < WEIGHTS.minimum) return { out: 'weak fit' };

  return { score, why: [...new Set(why)].slice(0, 4) };
}

// Each look nudges the ranking toward its own kind of place.
const LOOK_TASTE = {
  calm: { vibe: { quiet: 2, lively: -2 }, crowd: { calm: 1, busy: -3 },
    tier: { high: 2, local: -1 } },
  social: { vibe: { lively: 2, quiet: -1 }, crowd: {},
    tier: { high: 1, mid: 1, local: -2 } },
  pop: { vibe: { lively: 1 }, crowd: { busy: 1 },
    tier: { local: 3, mid: 1, high: -3 } },
};

function lookTaste(r, look, why) {
  const taste = LOOK_TASTE[look];
  if (!taste) return 0;
  const vibeGain = taste.vibe[r.vibe] || 0;
  const tierGain = taste.tier[r.tier] || 0;
  if (vibeGain > 0 && r.vibe) {
    why.push((r.vibeGuessed ? VIBE_GUESS_COPY : VIBE_COPY)[r.vibe]);
  }
  if (tierGain > 0 && r.tier === 'high') why.push(TIER_COPY.high);
  if (tierGain > 0 && r.tier === 'local') why.push('Likely casual');
  return vibeGain + tierGain + (taste.crowd[r.crowd] || 0);
}

export function rankRestaurants(list, prefs) {
  const ranked = [];
  list.forEach((restaurant) => {
    const result = scoreRestaurant(restaurant, prefs);
    if (result && !result.out) ranked.push({ restaurant, ...result });
  });
  return ranked.sort((a, b) => b.score - a.score);
}

export function distanceKm(a, b) {
  const rad = (deg) => (deg * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}
