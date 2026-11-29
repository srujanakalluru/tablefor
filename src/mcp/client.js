import { SAMPLE } from './sample-data.js';
import { distanceKm } from '../matching.js';

const SAMPLE_ORIGIN = { lat: 12.9352, lng: 77.6245 };

// Sample restaurants keep their layout but are placed around the chosen spot,
// so the demo works wherever the user is.
export function createSampleSource() {
  return {
    kind: 'sample',
    async search(place) {
      return SAMPLE.map((r) => {
        const spot = {
          lat: place.lat + r.lat - SAMPLE_ORIGIN.lat,
          lng: place.lng + r.lng - SAMPLE_ORIGIN.lng,
        };
        const km = Math.round(distanceKm(place, spot) * 10) / 10;
        return { ...r, ...spot, distanceKm: km };
      });
    },
  };
}
