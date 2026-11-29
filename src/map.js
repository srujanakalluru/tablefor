import { FALLBACK_MAP_VIEW } from './config.js';
import { getDevicePosition } from './location.js';

const LEAFLET_URL = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet';
const TILE_URL = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';

const CITY_ZOOM = 13;

let leafletLoaded;

function loadLeaflet() {
  if (!leafletLoaded) {
    leafletLoaded = new Promise((resolve, reject) => {
      const style = document.createElement('link');
      style.rel = 'stylesheet';
      style.href = `${LEAFLET_URL}.css`;
      const script = document.createElement('script');
      script.src = `${LEAFLET_URL}.js`;
      script.onload = () => resolve(window.L);
      script.onerror = () => {
        leafletLoaded = null;
        style.remove();
        script.remove();
        reject(new Error('Leaflet failed to load'));
      };
      document.head.append(style, script);
    });
  }
  return leafletLoaded;
}

async function startingView(place) {
  try {
    return { ...(place || (await getDevicePosition())), zoom: CITY_ZOOM };
  } catch {
    return FALLBACK_MAP_VIEW;
  }
}

// Opens a map in a dialog. Resolves with { lat, lng }, or null if dismissed.
export async function pickOnMap(place) {
  const L = await loadLeaflet();
  const view = await startingView(place);

  return new Promise((resolve) => {
    const dialog = document.createElement('dialog');
    dialog.className = 'map-dialog';
    dialog.setAttribute('aria-label', 'Pick a location on the map');
    dialog.innerHTML = `
      <div class="map-canvas"></div>
      <div class="map-bar">
        <span class="map-hint">Tap the map to drop a pin</span>
        <button type="button" class="btn btn-ghost" data-action="cancel">
          Cancel
        </button>
        <button type="button" class="btn" data-action="use" disabled>
          Use this location
        </button>
      </div>`;
    document.body.append(dialog);
    dialog.showModal();

    const map = L.map(dialog.querySelector('.map-canvas'));
    map.setView([view.lat, view.lng], view.zoom);
    L.tileLayer(TILE_URL, {
      maxZoom: 19,
      attribution: '© OpenStreetMap',
    }).addTo(map);

    const useButton = dialog.querySelector('[data-action="use"]');
    let marker = null;
    let chosen = null;

    function close(result) {
      map.remove();
      dialog.remove();
      resolve(result);
    }

    map.on('click', ({ latlng }) => {
      chosen = { lat: latlng.lat, lng: latlng.lng };
      if (marker) marker.setLatLng(latlng);
      else marker = L.marker(latlng).addTo(map);
      useButton.disabled = false;
    });
    dialog.addEventListener('cancel', () => close(null));
    dialog.addEventListener('click', ({ target }) => {
      const action = target.closest('[data-action]')?.dataset.action;
      if (action === 'cancel') close(null);
      if (action === 'use') close(chosen);
    });
  });
}
