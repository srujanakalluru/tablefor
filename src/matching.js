import { MEALS } from './config.js';

const VIBE_RANK = { quiet: 0, balanced: 1, lively: 2 };

const GOOD_FOR_COPY = {
  date: 'Good for couples',
  'small-family': 'Loved by parents',
  'big-family': 'Great for big families',
  friends: 'Great for groups',
  work: 'Easy to talk business',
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
  'small-family': 'mid',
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
    if (TIER_COPY[r.tier]) why.push(TIER_COPY[r.tier]);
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

  const look = lookTaste(r, p.look);
  const company = companyTaste(r, p.company);
  score += look.score + company.score;
  why.unshift(...company.why, ...look.why);

  const rating = Number.isFinite(r.rating) ? r.rating : WEIGHTS.baseRating;
  const km = hasDistance ? r.distanceKm : WEIGHTS.unknownKm;
  score +=
    (rating - WEIGHTS.baseRating) * WEIGHTS.perRatingPoint -
    km * WEIGHTS.perKm;

  return { score, why: [...new Set(why)].slice(0, 4) };
}

// Each look pulls the ranking strongly toward its own kind of place, enough
// to outweigh small differences in distance and rating: Calm Table toward
// quiet, upscale, well-rated rooms; Social Club toward easygoing mid-range
// places; Tiffin Pop toward quick, casual, low-cost ones.
const LOOK_TASTE = {
  calm: {
    tier: { high: 3, mid: 1, local: -6 },
    crowd: { calm: 3, busy: -5 },
    vibe: { quiet: 3, lively: -4 },
    perRatingPoint: 4,
  },
  social: {
    tier: { mid: 3, high: 0, local: -2 },
    crowd: { calm: 1, busy: -2 },
    vibe: { quiet: 0, lively: -1 },
    unknownVibe: 2,
    perRatingPoint: 0,
  },
  pop: {
    tier: { local: 4, mid: 1, high: -10 },
    crowd: { busy: 3, calm: -3 },
    vibe: { lively: 1, quiet: -2 },
    cheap: 3,
    quick: 3,
    perRatingPoint: 0,
  },
};

const QUICK_CUISINES =
  /south indian|north indian|biryani|chaat|street food|fast food|rolls|momos/i;

function lookTaste(r, look) {
  const taste = LOOK_TASTE[look];
  if (!taste) return { score: 0, why: [] };
  const why = [];
  let score = (taste.tier[r.tier] || 0) + (taste.crowd[r.crowd] || 0);
  score += r.vibe ? taste.vibe[r.vibe] || 0 : taste.unknownVibe || 0;
  if (Number.isFinite(r.rating)) {
    score += (r.rating - WEIGHTS.baseRating) * taste.perRatingPoint;
  }

  if (look === 'calm') {
    if (r.vibe === 'quiet') why.push(VIBE_GUESS_COPY.quiet);
    if (r.tier === 'high') why.push(TIER_COPY.high);
    if (r.crowd === 'calm') why.push('Likely less crowded');
  }
  if (look === 'social' && r.tier === 'mid' && r.vibe !== 'lively') {
    why.push(VIBE_COPY.balanced);
  }
  if (look === 'pop') {
    const quick = QUICK_CUISINES.test((r.cuisineNames || []).join(' '));
    if (quick && r.tier !== 'high') score += taste.quick;
    if (r.costForTwo && r.costForTwo <= 700) score += taste.cheap;
    if (r.tier === 'local') why.push('Likely casual');
    if (quick && r.tier !== 'high') why.push('Quick bite');
  }
  return { score, why };
}

// Who is coming also shapes the pick, since Dineout says nothing about who a
// place suits: a date leans to intimate, upscale, specialty rooms; a small
// family to relaxed Indian places away from pubs; a big table to roomy,
// mid-priced Indian places; friends to lively bars; work to quiet, polished
// rooms. The tags are estimates, so they say "Likely".
const BAR_WORDS = /\b(pub|bar|brew\w*|lounge|taproom|club)\b/i;
const INDIAN = /indian|biryani|mughlai|andhra|kerala|chettinad|punjabi/i;
const SPECIALTY =
  /italian|japanese|sushi|european|mediterranean|french|continental|asian/i;

const COMPANY_TASTE = {
  date: {
    tier: { high: 4, mid: 2, local: -2 },
    vibe: { quiet: 6, lively: -6 },
    crowd: { calm: 4, busy: -8 },
    specialty: 6,
    indian: -2,
    bar: 2,
    tag: 'Likely good for couples',
  },
  'small-family': {
    tier: { mid: 6, high: -4, local: 2 },
    vibe: { quiet: 2, lively: -4 },
    crowd: { busy: -4 },
    specialty: 0,
    indian: 6,
    bar: -8,
    tag: 'Likely family friendly',
  },
  'big-family': {
    tier: { mid: 6, local: 2, high: 0 },
    vibe: { lively: 2 },
    crowd: {},
    specialty: -2,
    indian: 6,
    bar: -6,
    tag: 'Likely good for big groups',
  },
  friends: {
    tier: { mid: 2 },
    vibe: { lively: 6, quiet: -2 },
    crowd: { busy: 2 },
    specialty: 0,
    indian: 0,
    bar: 6,
    tag: 'Likely good for groups',
  },
  work: {
    tier: { high: 1, mid: 6, local: -4 },
    vibe: { quiet: 6, lively: -6 },
    crowd: { calm: 4, busy: -6 },
    specialty: 0,
    indian: 0,
    bar: -4,
    tag: 'Likely easy to talk',
  },
};

function companyTaste(r, company) {
  const taste = COMPANY_TASTE[company];
  if (!taste) return { score: 0, why: [] };
  const text = `${r.name} ${(r.cuisineNames || []).join(' ')}`;
  const bar = r.features.includes('bar') || BAR_WORDS.test(text);
  let score =
    (taste.tier[r.tier] || 0) +
    (taste.crowd[r.crowd] || 0) +
    (r.vibe ? taste.vibe[r.vibe] || 0 : 0);
  if (SPECIALTY.test(text)) score += taste.specialty;
  if (INDIAN.test(text)) score += taste.indian;
  if (bar) score += taste.bar;
  if (company === 'work') {
    if (r.features.includes('wifi')) score += 4;
    if (/cafe|café|coffee|bistro/i.test(text)) score += 4;
  }
  return { score, why: score >= 10 ? [taste.tag] : [] };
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
