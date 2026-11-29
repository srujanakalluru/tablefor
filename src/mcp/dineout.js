import { CUISINES, SWIGGY_API } from '../config.js';
import { AuthError, getAccessToken } from './auth.js';
import { normalizeDineoutList } from './normalize.js';

const ENDPOINT = `${SWIGGY_API || 'https://mcp.swiggy.com'}/dineout`;
const SEARCH_TERMS = [...CUISINES, 'cafe', 'bar'];
const DETAIL_LIMIT = 24;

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
    throw new AuthError('expired', 'Your Swiggy connection ended. Connect again.');
  }
  if (!response.ok) throw new Error(`Dineout ${response.status}`);
  const text = await response.text();
  const body = text.trimStart().startsWith('{')
    ? JSON.parse(text)
    : JSON.parse(text.split('\n').find((l) => l.startsWith('data:')).slice(5));
  if (body.error) throw new Error(body.error.message);
  return body.result;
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
  if (result.isError) throw new Error(`${name} failed`);
  return result.structuredContent?.data ?? result.structuredContent;
}

function kmFrom(distance) {
  const match = String(distance ?? '').match(/[\d.]+/);
  return match ? Number(match[0]) : null;
}

async function searchTerm(term, place) {
  try {
    const data = await call('search_restaurants_dineout', {
      query: term,
      latitude: place.lat,
      longitude: place.lng,
      limit: 30,
    });
    return data?.restaurants || [];
  } catch (error) {
    if (error.kind) throw error;
    return [];
  }
}

async function detailsOf(item, place) {
  try {
    const data = await call('get_restaurant_details', {
      restaurantId: String(item.id),
      latitude: place.lat,
      longitude: place.lng,
    });
    return data?.data ?? data;
  } catch (error) {
    if (error.kind) throw error;
    return null;
  }
}

// Searches several single-term queries, keeps the closest bookable places,
// then adds opening times and amenities from each restaurant's details.
export function createDineoutSource() {
  return {
    kind: 'dineout',
    async search(place) {
      const lists = await Promise.all(
        SEARCH_TERMS.map((term) => searchTerm(term, place))
      );
      const byId = new Map();
      lists.flat().forEach((item) => byId.set(String(item.id), item));
      const closest = [...byId.values()]
        .filter((item) => item.costForTwo || (item.cuisine || []).length)
        .sort((a, b) => (kmFrom(a.distance) ?? 99) - (kmFrom(b.distance) ?? 99))
        .slice(0, DETAIL_LIMIT);

      const raws = await Promise.all(
        closest.map(async (item) => {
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
        })
      );
      return normalizeDineoutList(raws).map((r) => ({
        ...r,
        distanceKm: raws.find((raw) => String(raw.id) === r.id)?.km ?? null,
      }));
    },

    async slots(restaurantId, date, place) {
      const data = await call('get_available_slots', {
        restaurantId,
        date,
        latitude: place.lat,
        longitude: place.lng,
      });
      return data?.slots || [];
    },

    // Free reservations only; paid deals are paid for in the Swiggy app.
    async book({ restaurantId, deal, slot, guests, place }) {
      return call('book_table', {
        restaurantId,
        slotId: slot.slotId,
        itemId: deal.itemId,
        reservationTime: slot.reservationTime,
        guestCount: guests,
        latitude: place.lat,
        longitude: place.lng,
        paymentMethod: 'Cash',
      });
    },
  };
}
