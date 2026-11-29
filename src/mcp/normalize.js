// Dineout gives no crowd level or vibe, so both are estimates, and an
// unclear estimate stays null (unknown) instead of false.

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
  [/wi-?fi/i, 'wifi'],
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

const LIVELY_WORDS = new RegExp(
  '\\b(bar|pub|brewery|brewhouse|brewgarden|taproom|lounge|club|sports|' +
    'live music|dj)\\b',
  'i'
);
const QUIET_WORDS =
  /\b(cafe|café|bakery|patisserie|tea|coffee|dessert|fine dining)\b/i;
const SPECIALTY_CUISINES = new RegExp(
  '\\b(japanese|sushi|european|mediterranean|french|italian|spanish|' +
    'lebanese|turkish|steak|fine dining)\\b',
  'i'
);
const QUICK_CUISINES =
  /\b(fast food|street food|biryani|chaat|rolls|burger|shawarma|momos)\b/i;

const HOTEL_BRANDS = new RegExp(
  '\\b(leela|conrad|hilton|doubletree|taj|itc|oberoi|marriott|hyatt|ritz|' +
    'westin|sheraton|four seasons|st regis|jw|radisson|novotel|zuri|grand)\\b',
  'i'
);
const CASUAL_NAMES = new RegExp(
  '\\b(thela|dhaba|bhavan|tiffins?|mess|stall|chai|sweets?|' +
    'family restaurant)\\b',
  'i'
);

// "100 Feet Road, Indiranagar, Bangalore" becomes "Indiranagar".
function localityOf(raw) {
  const parts = String(raw.locality || raw.area || '')
    .split(',')
    .map((part) => part.trim());
  return parts.length >= 3 ? parts[parts.length - 2] : parts[0];
}

function median(numbers) {
  const sorted = numbers.filter(Number.isFinite).sort((a, b) => a - b);
  return sorted.length ? sorted[Math.floor(sorted.length / 2)] : null;
}

// Lines up the other places loaded together, so price can be judged against
// the area: the median for the whole set and for each locality with at least
// three places.
function areaContext(rawList) {
  const costs = rawList.map((raw) => parseCost(raw.costForTwo));
  const byLocality = {};
  rawList.forEach((raw, i) => {
    const key = localityOf(raw);
    if (!key) return;
    (byLocality[key] = byLocality[key] || []).push(costs[i]);
  });
  const localityMedians = {};
  Object.entries(byLocality).forEach(([key, list]) => {
    if (list.filter(Number.isFinite).length >= 3) {
      localityMedians[key] = median(list);
    }
  });
  const known = costs.filter(Number.isFinite);
  return {
    medianCost: known.length >= 5 ? median(known) : null,
    localityMedians,
  };
}

// Splits high-end restaurants from mid-range and local or casual ones, mainly
// by price for two. Price is judged against the median of nearby places, so
// the split works in cheaper and pricier areas alike, with fixed limits as a
// backstop. A locality that is pricey for the area, a hotel name or a casual
// name such as "thela" or "dhaba" moves the score further.
function guessTier(raw, costForTwo, area) {
  if (!costForTwo) return HOTEL_BRANDS.test(raw.name) ? 'high' : null;
  if (costForTwo >= 3000) return 'high';
  if (costForTwo <= 800) return 'local';

  let score = 0;
  if (area.medianCost) {
    const ratio = costForTwo / area.medianCost;
    if (ratio >= 1.5) score += 2;
    else if (ratio >= 1.2) score += 1;
    else if (ratio <= 0.6) score -= 2;
    else if (ratio <= 0.8) score -= 1;
    const locality = area.localityMedians[localityOf(raw)];
    if (locality / area.medianCost >= 1.3) score += 1;
    if (locality / area.medianCost <= 0.7) score -= 1;
  }
  if (costForTwo >= 1500 && HOTEL_BRANDS.test(raw.name)) score += 2;
  if (CASUAL_NAMES.test(raw.name)) score -= 2;
  if (QUICK_CUISINES.test((raw.cuisines || []).join(' '))) score -= 1;
  if (score >= 3) return 'high';
  if (score <= -2) return 'local';
  return 'mid';
}

function describe(raw) {
  const amenities = (raw.amenities || []).join(' ');
  const cuisines = (raw.cuisines || []).join(' ');
  return { amenities, cuisines, text: `${raw.name} ${cuisines} ${amenities}` };
}

// Dineout has no vibe field, so this estimates one from the tier, cuisines,
// name and amenities. It returns null when the signals do not clearly agree.
function guessVibe(raw, tier) {
  const { amenities, cuisines, text } = describe(raw);
  let lively = 0;
  let quiet = 0;
  if (LIVELY_WORDS.test(text)) lively += 2;
  if (/alcohol/i.test(amenities)) lively += 1;
  if (/smoking/i.test(amenities)) lively += 1;
  if (QUICK_CUISINES.test(cuisines)) lively += 1;
  if (QUIET_WORDS.test(text)) quiet += 2;
  if (SPECIALTY_CUISINES.test(cuisines)) quiet += 1;
  if (amenities && !/alcohol/i.test(amenities)) quiet += 1;
  if (tier === 'high') quiet += 3;
  if (tier === 'local') lively += 1;
  if (lively - quiet >= 2) return 'lively';
  if (quiet - lively >= 2) return 'quiet';
  return null;
}

// Pricey specialty places are usually less crowded, cheap quick-service ones
// more so. Returns 'calm', 'busy' or null when it is unclear.
function guessCrowd(raw, tier) {
  const { cuisines, text } = describe(raw);
  let score = 0;
  if (tier === 'high') score += 2;
  if (tier === 'local') score -= 2;
  if (SPECIALTY_CUISINES.test(cuisines)) score += 1;
  if (QUICK_CUISINES.test(cuisines)) score -= 1;
  if (LIVELY_WORDS.test(text)) score -= 1;
  if (score >= 2) return 'calm';
  if (score <= -2) return 'busy';
  return null;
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

// Reads "Closed, Opens at 10:30AM" or "Open now, Closes at 11PM" into hours
// of the day. Anything not mentioned stays null, which means unknown.
function parseHours(text) {
  const hours = { opensAt: null, closesAt: null };
  const pattern =
    /\b(opens?|closes?)(?:\s+at)?\s+(\d{1,2})(?::(\d\d))?\s*(am|pm)/gi;
  for (const [, word, h, m, half] of String(text).matchAll(pattern)) {
    let at = (Number(h) % 12) + (half.toLowerCase() === 'pm' ? 12 : 0);
    at += Number(m || 0) / 60;
    if (/^open/i.test(word)) hours.opensAt = at;
    else hours.closesAt = at < 6 ? at + 24 : at;
  }
  return hours;
}

// Prefers the restaurant's own deal over bank and wallet promos.
function pickOffer(offers) {
  const own = offers.find((o) => o.offerCategory !== 'addon');
  return (own || offers[0] || {}).title || '';
}

// Dineout lists places it takes no bookings for with no price or cuisine, so
// they are left out.
export function normalizeDineoutList(rawList) {
  const bookable = rawList.filter(
    (raw) => parseCost(raw.costForTwo) || (raw.cuisines || []).length
  );
  const area = areaContext(bookable);
  return bookable.map((raw) => normalizeDineout(raw, area));
}

export function normalizeDineout(raw, area = areaContext([raw])) {
  const costForTwo = parseCost(raw.costForTwo);
  const tier = guessTier(raw, costForTwo, area);
  return {
    id: String(raw.id),
    name: raw.name,
    area: localityOf(raw),
    cuisines: matchLabels(raw.cuisines || [], CUISINE_PATTERNS),
    cuisineNames: raw.cuisines || [],
    costForTwo,
    rating: Number(raw.avgRating),
    distanceKm: parseDistanceKm(raw.address),
    features: matchLabels(raw.amenities || [], AMENITY_PATTERNS),
    tier,
    vibe: guessVibe(raw, tier),
    vibeGuessed: true,
    crowd: guessCrowd(raw, tier),
    crowdGuessed: true,
    meals: null,
    hours: parseHours(raw.timings || ''),
    timings: raw.timings || '',
    goodFor: [],
    offer: pickOffer(raw.offers || []),
    photo: raw.imageUrl || null,
  };
}
