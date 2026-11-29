const REVERSE_GEOCODE_URL = 'https://nominatim.openstreetmap.org/reverse';

export function getDevicePosition() {
  return new Promise((resolve, reject) => {
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => resolve({ lat: coords.latitude, lng: coords.longitude }),
      reject,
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
