import { SWIGGY_API } from '../config.js';
import { AuthError, getAccessToken } from './auth.js';
import { normalizeDineoutList } from './normalize.js';

const ENDPOINT = `${SWIGGY_API || 'https://mcp.swiggy.com'}/dineout`;
// Who is coming adds the kinds of place that suit them.
const COMPANY_TERMS = {
  date: ['rooftop', 'fine dining'],
  'small-family': ['family restaurant', 'multi cuisine'],
  'big-family': ['buffet', 'multi cuisine'],
  friends: ['pub', 'brewery'],
  work: ['business lunch', 'bistro'],
};

// Each look adds the kinds of place it is after to the cuisine searches.
const LOOK_TERMS = {
  calm: ['fine dining', 'rooftop'],
  social: ['bistro', 'lounge'],
  pop: ['street food', 'biryani'],
};

export class BusyError extends Error {}

// Swiggy answers are kept for a while, in memory and in this browser's
// storage, so changing a choice or reloading reuses them instead of calling
// Swiggy again. Searches keep for 30 minutes. Details keep for 10, since
// their "Open now" and "Closes at" text goes stale. Failures are never kept,
// and the same call made twice at once is sent once.
const CACHE_KEY = 'table-for:cache';
const CACHE_LIMIT = 60;
const SEARCH_TTL = 30 * 60 * 1000;
const DETAILS_TTL = 10 * 60 * 1000;
const inFlight = new Map();
let cache = loadCache();

function loadCache() {
  try {
    return new Map(JSON.parse(localStorage.getItem(CACHE_KEY)) || []);
  } catch {
    return new Map();
  }
}

function saveCache() {
  const recent = [...cache].sort((a, b) => b[1].at - a[1].at);
  cache = new Map(recent.slice(0, CACHE_LIMIT));
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify([...cache]));
  } catch {
    // Storage can be full or blocked; the cache then lasts for this page.
  }
}

export function clearCache() {
  cache = new Map();
  inFlight.clear();
  try {
    localStorage.removeItem(CACHE_KEY);
  } catch {
    // Nothing was stored.
  }
}

async function cached(key, ttl, fetchValue) {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < ttl) return hit.value;
  if (inFlight.has(key)) return inFlight.get(key);
  const pending = fetchValue()
    .then((value) => {
      cache.set(key, { at: Date.now(), value });
      saveCache();
      return value;
    })
    .finally(() => inFlight.delete(key));
  inFlight.set(key, pending);
  return pending;
}

// About 100 m, so small moves of the pin reuse the same answers.
function spot(place) {
  return `${place.lat.toFixed(3)},${place.lng.toFixed(3)}`;
}

// Runs the tasks a few at a time and keeps every outcome.
async function inBatches(items, task) {
  const results = [];
  for (let i = 0; i < items.length; i += PARALLEL) {
    const batch = items.slice(i, i + PARALLEL);
    results.push(...(await Promise.allSettled(batch.map(task))));
  }
  return results;
}
// Swiggy rate-limits each account (HTTP 429), so one search stays small:
// a few broad terms plus two for the look and two for who is coming, at most
// three requests at a time, and details for the closest twelve places only.
const BASE_TERMS = ['North Indian', 'South Indian', 'cafe'];
const DETAIL_LIMIT = 12;
const PARALLEL = 3;
const ENDED = 'Your Swiggy connection ended. Connect again.';

let nextId = 1;

async function send(method, params, token) {
  const response = await fetch(ENDPOINT, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json, text/event-stream',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ jsonrpc: '2.0', id: nextId++, method, params }),
  });
  if (response.status === 401 || response.status === 419) {
    throw new AuthError('expired', ENDED);
  }
  if (response.status === 429) throw new BusyError('Swiggy is busy');
  if (!response.ok) throw new Error(`Dineout ${response.status}`);
  const text = await response.text();
  const body = text.trimStart().startsWith('{')
    ? JSON.parse(text)
    : JSON.parse(text.split('\n').find((l) => l.startsWith('data:')).slice(5));
  // Auth failures can also arrive as JSON-RPC error -32001 with HTTP 200.
  if (body.error?.code === -32001) throw new AuthError('expired', ENDED);
  if (body.error?.code === -32000) throw new BusyError('Swiggy is busy');
  if (body.error) throw new Error(body.error.message);
  return body.result;
}

// Dineout sometimes omits structuredContent and sends the JSON envelope
// { success, data } as the first text block instead, so both are read.
function readToolData(name, result) {
  const text = result.content?.find((block) => block.type === 'text')?.text;
  let envelope;
  try {
    envelope = text ? JSON.parse(text) : undefined;
  } catch {
    // A prose summary, not data.
  }
  const structured = result.structuredContent;
  const failed = (payload) => payload?.success === false;
  if (result.isError || failed(structured) || failed(envelope)) {
    const error = structured?.error ?? envelope?.error;
    throw new Error(error?.message || text || `${name} failed`);
  }
  const payload =
    structured && Object.keys(structured).length ? structured : envelope;
  return payload?.data ?? payload;
}

async function call(name, args) {
  let token = await getAccessToken();
  let result;
  try {
    result = await send('tools/call', { name, arguments: args }, token);
  } catch (error) {
    if (error.kind !== 'expired') throw error;
    token = await getAccessToken({ force: true });
    result = await send('tools/call', { name, arguments: args }, token);
  }
  return readToolData(name, result);
}

function kmFrom(distance) {
  const match = String(distance ?? '').match(/[\d.]+/);
  return match ? Number(match[0]) : null;
}

function searchTerm(term, place) {
  return cached(`search|${term}|${spot(place)}`, SEARCH_TTL, async () => {
    const data = await call('search_restaurants_dineout', {
      query: term,
      latitude: place.lat,
      longitude: place.lng,
      limit: 30,
    });
    return data?.restaurants || [];
  });
}

async function detailsOf(item, place) {
  const key = `details|${item.id}|${spot(place)}`;
  try {
    return await cached(key, DETAILS_TTL, async () => {
      const data = await call('get_restaurant_details', {
        restaurantId: String(item.id),
        latitude: place.lat,
        longitude: place.lng,
      });
      return data?.data ?? data;
    });
  } catch (error) {
    if (error.kind) throw error;
    return null;
  }
}

// Searches several single-term queries, keeps the closest places,
// then adds opening times and amenities from each restaurant's details.
export function createDineoutSource() {
  return {
    kind: 'dineout',
    async search(place, { look, company } = {}) {
      const terms = [
        ...new Set([
          ...BASE_TERMS,
          ...(LOOK_TERMS[look] || []),
          ...(COMPANY_TERMS[company] || []),
        ]),
      ];
      const outcomes = await inBatches(terms, (t) => searchTerm(t, place));
      const found = outcomes.filter((o) => o.status === 'fulfilled');
      // Some terms may fail; the rest still give results. Only when every
      // term fails is the first reason passed on.
      if (!found.length) throw outcomes[0].reason;
      const byId = new Map();
      found
        .flatMap((o) => o.value)
        .forEach((item) => byId.set(String(item.id), item));
      const closest = [...byId.values()]
        .filter((item) => item.costForTwo || (item.cuisine || []).length)
        .sort((a, b) => (kmFrom(a.distance) ?? 99) - (kmFrom(b.distance) ?? 99))
        .slice(0, DETAIL_LIMIT);

      const detailed = await inBatches(closest, async (item) => {
        const details = await detailsOf(item, place);
        const info = details?.restaurant || {};
        return {
          ...item,
          cuisines: info.cuisines || item.cuisine || [],
          avgRating: info.avgRating ?? item.rating?.value,
          address: info.address || '',
          timings: info.timings || '',
          amenities: details?.amenities || [],
          offers: item.offers || [],
          km: kmFrom(item.distance),
        };
      });
      // Details only add to a place, so only a lapsed sign-in stops here.
      const ended = detailed.find((o) => o.reason?.kind);
      if (ended) throw ended.reason;
      const raws = detailed
        .filter((o) => o.status === 'fulfilled')
        .map((o) => o.value);
      return normalizeDineoutList(raws).map((r) => ({
        ...r,
        distanceKm: raws.find((raw) => String(raw.id) === r.id)?.km ?? null,
      }));
    },
  };
}
