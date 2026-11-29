import { PRESETS } from './config.js';
import {
  describePlace,
  getDevicePosition,
} from './location.js';
import { pickOnMap } from './map.js';
import { renderPage } from './views.js';

const app = document.getElementById('app');

const state = {
  company: 'small-family',
  meal: 'brunch',
  maxKm: 10,
  cuisines: [],
  filtersOpen: false,
  vibe: PRESETS['small-family'].vibe,
  musts: [...PRESETS['small-family'].musts],
  location: null,
  locationError: '',
};

function setCompany(id) {
  state.company = id;
  state.vibe = PRESETS[id].vibe;
  state.musts = [...PRESETS[id].musts];
}

async function useDeviceLocation() {
  try {
    const position = await getDevicePosition();
    const label = await describePlace(position);
    state.location = { source: 'device', ...position, label };
    state.locationError = '';
  } catch {
    state.locationError =
      'Location is blocked. Allow it in your browser or pick on the map.';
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
  app.innerHTML = renderPage(state);
  if (selector) app.querySelector(selector)?.focus();
}

app.addEventListener('click', async (event) => {
  const button = event.target.closest(
    '[data-set], [data-toggle], [data-action]'
  );
  if (!button) return;
  const { set, toggle, value, action } = button.dataset;
  if (set === 'company') setCompany(value);
  else if (set === 'maxKm') state.maxKm = Number(value);
  else if (set) state[set] = value;
  if (toggle) toggleChoice(toggle, value);
  if (action === 'toggle-filters') state.filtersOpen = !state.filtersOpen;
  if (action === 'near-me') await useDeviceLocation();
  if (action === 'pick-map') await useMapLocation();
  render();
});

render();
