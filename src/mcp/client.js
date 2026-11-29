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

export const DINEOUT_MCP_URL = 'https://mcp.swiggy.com/dineout';

// TODO: browser auth - The Dineout MCP uses OAuth 2.1 with PKCE and is
// invite-only, so this site's redirect URI needs approval before sign-in
// works. Whether the server allows requests straight from a browser is not
// confirmed.
export async function connectDineout() {
  throw new Error('Swiggy Dineout connection is not available yet');
}
