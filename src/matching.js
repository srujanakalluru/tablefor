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

const WEIGHTS = {
  vibeGap: [4, 1, -4],
  goodFor: 4,
  busyForQuiet: 6,
  calmForQuiet: 2,
  busyForFriends: 1,
  baseRating: 4,
  perRatingPoint: 4,
  perKm: 0.15,
  unknownKm: 5,
  minimum: 2,
};

// Returns { out } when a restaurant is excluded, null when a cuisine filter
// hides it, otherwise { score, why }.
export function scoreRestaurant(r, p) {
  const hasDistance = Number.isFinite(r.distanceKm);
  if (p.maxKm && hasDistance && r.distanceKm > p.maxKm) {
    return { out: 'too far' };
  }
  if (r.meals && !r.meals.includes(p.meal)) return { out: 'wrong meal' };
  if (p.cuisines.length && !p.cuisines.some((c) => r.cuisines.includes(c))) {
    return null;
  }
  if (p.company === 'date' && r.crowd === 'busy') return { out: 'too busy' };
  if (p.musts.some((m) => !r.features.includes(m))) {
    return { out: 'missing a must-have' };
  }

  let score = 0;
  const why = [];

  // Places with no vibe data count as a middle match.
  const gap = r.vibe ? Math.abs(VIBE_RANK[r.vibe] - VIBE_RANK[p.vibe]) : 1;
  score += WEIGHTS.vibeGap[gap];
  if (r.vibe && gap === 0) why.push(VIBE_COPY[p.vibe]);

  if (r.goodFor.includes(p.company)) {
    score += WEIGHTS.goodFor;
    why.push(GOOD_FOR_COPY[p.company]);
  }

  if (p.company === 'small-family' || p.company === 'date') {
    if (r.crowd === 'busy') score -= WEIGHTS.busyForQuiet;
    if (r.crowd === 'calm') {
      score += WEIGHTS.calmForQuiet;
      why.push('Rarely crowded');
    }
  }
  if (p.company === 'friends' && r.crowd === 'busy') {
    score += WEIGHTS.busyForFriends;
  }

  p.musts.forEach((m) => why.push(FEATURE_COPY[m]));

  const rating = Number.isFinite(r.rating) ? r.rating : WEIGHTS.baseRating;
  const km = hasDistance ? r.distanceKm : WEIGHTS.unknownKm;
  score +=
    (rating - WEIGHTS.baseRating) * WEIGHTS.perRatingPoint -
    km * WEIGHTS.perKm;
  if (score < WEIGHTS.minimum) return { out: 'weak fit' };

  return { score, why: [...new Set(why)].slice(0, 4) };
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
