import { LOOKS } from './config.js';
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
import {
  BusyError,
  clearCache,
  createDineoutSource,
} from './mcp/dineout.js';
import { pickOnMap } from './map.js';
import { renderPage } from './views.js';

const app = document.getElementById('app');
let busy = false;

const demo = new URLSearchParams(window.location.search).has('demo');
const dineout = createDineoutSource();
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
  filtersOpen: true,
  page: 1,
  location: null,
  locationError: '',
  connectError: '',
  signedIn: isSignedIn(),
  restaurants: [],
  loading: false,
  loadFailed: false,
};

function setCompany(id) {
  state.company = id;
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
  searches.clear();
  clearCache();
  state.signedIn = false;
  state.restaurants = [];
}

function handleAuthError(error) {
  if (error.kind !== 'expired') return false;
  searches.clear();
  clearCache();
  state.signedIn = false;
  state.restaurants = [];
  state.connectError = error.message;
  return true;
}

// Results are kept per look, company and place, so switching back is
// instant. Signing out or a failed search does not fill the cache.
const searches = new Map();

async function loadRestaurants() {
  const source = currentSource();
  if (!source || !state.location) return;
  const { lat, lng } = state.location;
  const { look, company } = state;
  const key = `${source.kind}|${look}|${company}|${lat},${lng}`;
  if (searches.has(key)) {
    state.restaurants = searches.get(key);
    state.loadFailed = false;
    return;
  }
  state.loading = true;
  state.loadFailed = false;
  render();
  try {
    state.restaurants = await source.search(state.location, { look, company });
    searches.set(key, state.restaurants);
  } catch (error) {
    if (!handleAuthError(error)) {
      state.loadFailed = error instanceof BusyError ? 'busy' : 'failed';
    }
  }
  state.loading = false;
}

function resultsStatus() {
  if (!currentSource()) return 'connect';
  if (state.locating) return 'locating';
  if (!state.location) return 'locate';
  if (state.loading) return 'loading';
  if (state.loadFailed) return state.loadFailed;
  if (!state.restaurants.length) return 'none';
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
  const { meal, company, cuisines, maxKm, look } = state;
  const vibe = LOOKS.find((l) => l.id === look).vibe;
  const prefs = { meal, company, vibe, cuisines, maxKm, look };
  app.innerHTML = renderPage({
    ...state,
    vibe,
    status: resultsStatus(),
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

function scrollToResults() {
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  document.querySelector('.results')?.scrollIntoView({
    behavior: still ? 'auto' : 'smooth',
    block: 'start',
  });
}

async function handleClick({ set, toggle, value, action }) {
  const previousLocation = state.location;
  // Paging keeps the page; any other choice changes the list, so it starts
  // again from the first page.
  if (action === 'page') {
    state.page = Number(value);
    requestAnimationFrame(scrollToResults);
    return;
  }
  state.page = 1;
  if (set === 'company') {
    setCompany(value);
    await loadRestaurants();
  } else if (set === 'look') {
    state.look = value;
    applyLook(value);
    saveLook(value);
    await loadRestaurants();
  } else if (set === 'maxKm') state.maxKm = Number(value);
  else if (set) state[set] = value;
  if (toggle) toggleChoice(toggle, value);
  if (action === 'toggle-filters') state.filtersOpen = !state.filtersOpen;
  if (action === 'connect') await connect();
  if (action === 'sign-out') await disconnect();
  if (action === 'near-me') await useDeviceLocation();
  if (action === 'pick-map') await useMapLocation();
  if (state.location !== previousLocation) await loadRestaurants();
}

async function start() {
  applyLook(state.look);
  try {
    // A new sign-in may be a different account, so nothing old is reused.
    if (await completeSignIn()) {
      state.signedIn = true;
      clearCache();
    }
  } catch (error) {
    state.connectError = error.message;
  }
  state.signedIn = isSignedIn();
  render();

  // Near me is the default: once places can be searched, the device location
  // is tried straight away. A refusal shows the usual location message.
  if (!currentSource()) return;
  busy = true;
  state.locating = true;
  render();
  try {
    await useDeviceLocation();
    state.locating = false;
    if (state.location) await loadRestaurants();
  } finally {
    busy = false;
    state.locating = false;
    render();
  }
}

start();
