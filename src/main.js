import { MEALS, PRESETS } from './config.js';
import { describePlace, getDevicePosition } from './location.js';
import { applyLook, loadLook, saveLook } from './look.js';
import { rankRestaurants } from './matching.js';
import {
  completeSignIn,
  isSignedIn,
  signOut,
  startSignIn,
} from './mcp/auth.js';
import { createSampleSource } from './mcp/client.js';
import { createDineoutSource } from './mcp/dineout.js';
import { pickOnMap } from './map.js';
import { renderPage } from './views.js';

const app = document.getElementById('app');
let busy = false;

const demo = new URLSearchParams(window.location.search).has('demo');
const dineout = createDineoutSource();
const GUESTS = {
  date: 2,
  'small-family': 4,
  'big-family': 8,
  friends: 4,
  work: 4,
};

// Sample restaurants show only with ?demo; otherwise a signed-in visitor
// searches their own Swiggy Dineout account.
function currentSource() {
  if (demo) return createSampleSource();
  return isSignedIn() ? dineout : null;
}

const state = {
  look: loadLook(),
  company: 'small-family',
  meal: 'brunch',
  maxKm: 10,
  cuisines: [],
  filtersOpen: false,
  vibe: PRESETS['small-family'].vibe,
  musts: [...PRESETS['small-family'].musts],
  location: null,
  locationError: '',
  connectError: '',
  signedIn: isSignedIn(),
  reserve: null,
  restaurants: [],
  loading: false,
  loadFailed: false,
};

function setCompany(id) {
  state.company = id;
  state.vibe = PRESETS[id].vibe;
  state.musts = [...PRESETS[id].musts];
}

const LOCATION_ERRORS = {
  denied:
    'Location is off for this site. Click the icon left of the address bar, ' +
    'set Location to Allow, then reload. On a Mac, also check System ' +
    'Settings > Privacy & Security > Location Services for your browser. ' +
    'Or pick on the map.',
  unavailable:
    'Your device could not work out where you are. Check that Location ' +
    'Services is on, or pick on the map.',
  timeout: 'Finding your location took too long. Try again or pick on the map.',
  unsupported: 'This browser cannot share your location. Pick on the map.',
};

async function useDeviceLocation() {
  try {
    const position = await getDevicePosition();
    const label = await describePlace(position);
    state.location = { source: 'device', ...position, label };
    state.locationError = '';
  } catch (error) {
    state.locationError =
      LOCATION_ERRORS[error.kind] || LOCATION_ERRORS.unavailable;
  }
}

async function useMapLocation() {
  try {
    const pin = await pickOnMap(state.location);
    if (!pin) return;
    const place = { ...pin, label: await describePlace(pin) };
    state.location = { source: 'map', ...place };
    state.locationError = '';
  } catch {
    state.locationError = 'The map could not load. Check your connection.';
  }
}

async function connect() {
  try {
    await startSignIn();
  } catch (error) {
    state.connectError = error.message || 'Could not connect Swiggy Dineout.';
  }
}

async function disconnect() {
  await signOut();
  state.signedIn = false;
  state.restaurants = [];
  state.reserve = null;
}

function handleAuthError(error) {
  if (error.kind !== 'expired') return false;
  state.signedIn = false;
  state.restaurants = [];
  state.reserve = null;
  state.connectError = error.message;
  return true;
}

function todayIso() {
  const now = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  const month = pad(now.getMonth() + 1);
  return `${now.getFullYear()}-${month}-${pad(now.getDate())}`;
}

function slotsForMeal(slots) {
  const { hours } = MEALS.find((m) => m.id === state.meal);
  const now = Date.now();
  const upcoming = slots
    .map((slot) => ({
      ...slot,
      at: new Date(
        (slot.reservationTime < 1e12 ? slot.reservationTime * 1000
          : slot.reservationTime)
      ),
    }))
    .filter((slot) => slot.at.getTime() > now)
    .map((slot) => ({
      ...slot,
      deal: (slot.deals || []).find((d) => d.isFree || slot.isFree),
    }));
  const inMeal = upcoming.filter((slot) => {
    const hour = slot.at.getHours() + slot.at.getMinutes() / 60;
    return hour >= hours[0] && hour < hours[1];
  });
  return (inMeal.length ? inMeal : upcoming).slice(0, 8);
}

async function openReserve(id) {
  state.reserve = { id, status: 'loading', guests: GUESTS[state.company] };
  render();
  try {
    const slots = await dineout.slots(id, todayIso(), state.location);
    state.reserve = {
      ...state.reserve,
      status: 'slots',
      slots: slotsForMeal(slots),
    };
  } catch (error) {
    if (handleAuthError(error)) return;
    state.reserve = { ...state.reserve, status: 'error' };
  }
}

async function confirmBooking() {
  const { id, pick, guests } = state.reserve;
  state.reserve = { ...state.reserve, status: 'booking' };
  render();
  try {
    const booked = await dineout.book({
      restaurantId: id,
      deal: pick.deal,
      slot: pick,
      guests,
      place: state.location,
    });
    state.reserve = { ...state.reserve, status: 'done', booked };
  } catch (error) {
    if (handleAuthError(error)) return;
    state.reserve = { ...state.reserve, status: 'failed' };
  }
}

function changeGuests(step) {
  const guests = Math.min(20, Math.max(1, state.reserve.guests + step));
  state.reserve = { ...state.reserve, guests };
}

function pickSlot(slotId) {
  const pick = state.reserve.slots.find((s) => String(s.slotId) === slotId);
  if (pick?.deal) state.reserve = { ...state.reserve, status: 'confirm', pick };
}

async function loadRestaurants() {
  const source = currentSource();
  if (!source || !state.location) return;
  state.loading = true;
  state.loadFailed = false;
  render();
  try {
    state.restaurants = await source.search(state.location);
  } catch (error) {
    if (!handleAuthError(error)) state.loadFailed = true;
  }
  state.loading = false;
}

function resultsStatus() {
  if (!currentSource()) return 'connect';
  if (!state.location) return 'locate';
  if (state.loading) return 'loading';
  if (state.loadFailed) return 'failed';
  return 'ready';
}

function toggleChoice(key, value) {
  if (key === 'cuisines' && !value) {
    state.cuisines = [];
    return;
  }
  const chosen = state[key];
  state[key] = chosen.includes(value)
    ? chosen.filter((item) => item !== value)
    : [...chosen, value];
}

function focusSelector({ set, toggle, value, action }) {
  if (set) return `[data-set="${set}"][data-value="${value}"]`;
  if (toggle) return `[data-toggle="${toggle}"][data-value="${value}"]`;
  if (action) return `[data-action="${action}"]`;
  return null;
}

// Rendering replaces the markup, so keyboard focus is put back afterwards.
function render() {
  const selector = focusSelector(document.activeElement.dataset);
  const { meal, company, vibe, cuisines, musts, maxKm, look } = state;
  const prefs = { meal, company, vibe, cuisines, musts, maxKm, look };
  app.innerHTML = renderPage({
    ...state,
    status: resultsStatus(),
    canReserve: state.signedIn && !demo,
    ranked: rankRestaurants(state.restaurants, prefs),
  });
  if (selector) app.querySelector(selector)?.focus();
}

app.addEventListener('click', async (event) => {
  const button = event.target.closest(
    '[data-set], [data-toggle], [data-action]'
  );
  if (!button || busy) return;
  busy = true;
  try {
    await handleClick(button.dataset);
  } finally {
    busy = false;
    render();
  }
});

async function handleClick({ set, toggle, value, action }) {
  const previousLocation = state.location;
  if (set === 'company') setCompany(value);
  else if (set === 'look') {
    state.look = value;
    applyLook(value);
    saveLook(value);
  } else if (set === 'maxKm') state.maxKm = Number(value);
  else if (set) state[set] = value;
  if (toggle) toggleChoice(toggle, value);
  if (action === 'toggle-filters') state.filtersOpen = !state.filtersOpen;
  if (action === 'connect') await connect();
  if (action === 'sign-out') await disconnect();
  if (action === 'reserve') await openReserve(value);
  if (action === 'pick-slot') pickSlot(value);
  if (action === 'confirm-booking') await confirmBooking();
  if (action === 'cancel-reserve') state.reserve = null;
  if (action === 'guests-less') changeGuests(-1);
  if (action === 'guests-more') changeGuests(1);
  if (action === 'back-to-slots') {
    state.reserve = { ...state.reserve, status: 'slots', pick: null };
  }
  if (action === 'near-me') await useDeviceLocation();
  if (action === 'pick-map') await useMapLocation();
  if (state.location !== previousLocation) await loadRestaurants();
}

async function start() {
  applyLook(state.look);
  try {
    if (await completeSignIn()) state.signedIn = true;
  } catch (error) {
    state.connectError = error.message;
  }
  state.signedIn = isSignedIn();
  render();
}

start();
