// Dineout gives no crowd level or vibe, so those stay null (unknown)
// instead of false.

const CUISINE_PATTERNS = [
  [/north indian|mughlai|punjabi|biryani/i, 'North Indian'],
  [/south indian|kerala|chettinad|andhra/i, 'South Indian'],
  [/continental|european|american/i, 'Continental'],
  [/chinese|thai|japanese|asian|korean|sushi|vietnamese/i, 'Pan-Asian'],
  [/italian|pizza|pasta/i, 'Italian'],
  [/cafe|café|bakery|dessert|coffee/i, 'Café & bakery'],
];

const AMENITY_PATTERNS = [
  [/alcohol|bar\b/i, 'bar'],
];

function matchLabels(values, patterns) {
  const labels = new Set();
  values.forEach((value) => {
    patterns.forEach(([pattern, label]) => {
      if (pattern.test(value)) labels.add(label);
    });
  });
  return [...labels];
}

function parseCost(text) {
  const match = String(text).replace(/,/g, '').match(/\d+/);
  return match ? Number(match[0]) : null;
}

// The distance only appears inside the address, as "0.2 km • 431, 8th Main".
function parseDistanceKm(address) {
  const match = String(address).match(/([\d.]+)\s*km/i);
  return match ? Number(match[1]) : null;
}

// Prefers the restaurant's own deal over bank and wallet promos.
function pickOffer(offers) {
  const own = offers.find((o) => o.offerCategory !== 'addon');
  return (own || offers[0] || {}).title || '';
}

export function normalizeDineout(raw) {
  return {
    id: String(raw.id),
    name: raw.name,
    area: String(raw.locality || raw.area || '').split(',')[0].trim(),
    cuisines: matchLabels(raw.cuisines || [], CUISINE_PATTERNS),
    costForTwo: parseCost(raw.costForTwo),
    rating: Number(raw.avgRating),
    distanceKm: parseDistanceKm(raw.address),
    features: matchLabels(raw.amenities || [], AMENITY_PATTERNS),
    vibe: null,
    crowd: null,
    meals: null,
    goodFor: [],
    offer: pickOffer(raw.offers || []),
    photo: raw.imageUrl || null,
  };
}
