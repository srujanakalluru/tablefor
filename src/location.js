const REVERSE_GEOCODE_URL = 'https://nominatim.openstreetmap.org/reverse';

const POSITION_FAILURES = { 1: 'denied', 2: 'unavailable', 3: 'timeout' };

// Rejects with an error whose kind says why: denied, unavailable, timeout
// or unsupported.
export function getDevicePosition() {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) {
      reject(Object.assign(new Error('unsupported'), { kind: 'unsupported' }));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => resolve({ lat: coords.latitude, lng: coords.longitude }),
      (error) => {
        const kind = POSITION_FAILURES[error.code] || 'unavailable';
        reject(Object.assign(new Error(kind), { kind }));
      },
      { timeout: 10000 }
    );
  });
}

// Names a coordinate by its neighbourhood, for example "Indiranagar".
export async function describePlace({ lat, lng }) {
  const query = `?format=jsonv2&zoom=16&lat=${lat}&lon=${lng}`;
  try {
    const response = await fetch(REVERSE_GEOCODE_URL + query, {
      signal: AbortSignal.timeout(6000),
    });
    const { address = {} } = await response.json();
    return (
      address.suburb ||
      address.neighbourhood ||
      address.city_district ||
      address.city ||
      'Pinned location'
    );
  } catch {
    return 'Pinned location';
  }
}
