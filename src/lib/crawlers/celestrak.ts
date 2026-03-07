/**
 * CelesTrak Crawler
 *
 * Fetches the list of active geosynchronous satellites from CelesTrak's free API.
 * Returns orbital elements in OMM JSON format.
 *
 * API docs: https://celestrak.org/NORAD/documentation/gp-data-formats.php
 * GEO satellites: https://celestrak.org/NORAD/elements/gp.php?GROUP=geo&FORMAT=json
 */

import { CelesTrakGPData } from '@/types';
import { fetchJSON, delay } from './utils';

const GEO_API_URL = 'https://celestrak.org/NORAD/elements/gp.php?GROUP=geo&FORMAT=json';
const SATCAT_URL = 'https://celestrak.org/satcat/records.php?GROUP=geo&FORMAT=json';

/**
 * Fetch all active GEO satellites from CelesTrak
 */
export async function fetchGeoSatellites(): Promise<CelesTrakGPData[]> {
  console.log('[CelesTrak] Fetching active GEO satellite list...');

  try {
    const data = await fetchJSON<CelesTrakGPData[]>(GEO_API_URL);
    console.log(`[CelesTrak] Retrieved ${data.length} GEO satellites`);

    // Compute approximate longitude from orbital elements
    // For GEO satellites, we can derive the sub-satellite longitude from the mean anomaly
    // and right ascension of ascending node
    const enriched = data.map((sat) => ({
      ...sat,
      longitude: computeGeoLongitude(sat),
    }));

    return enriched;
  } catch (error) {
    console.error('[CelesTrak] Failed to fetch GEO satellites:', error);
    throw error;
  }
}

/**
 * Fetch SATCAT data for GEO satellites (includes launch dates, decay dates)
 */
export async function fetchSatcatData(): Promise<any[]> {
  console.log('[CelesTrak] Fetching SATCAT data for GEO satellites...');

  try {
    const data = await fetchJSON<any[]>(SATCAT_URL);
    console.log(`[CelesTrak] Retrieved SATCAT data for ${data.length} objects`);
    return data;
  } catch (error) {
    console.error('[CelesTrak] Failed to fetch SATCAT data:', error);
    // Non-fatal: return empty array
    return [];
  }
}

/**
 * Compute approximate sub-satellite longitude for a GEO satellite
 *
 * For a true geosynchronous satellite (period ≈ 1436 minutes),
 * the sub-satellite point longitude can be approximated from the
 * right ascension and mean anomaly, adjusted for Greenwich sidereal time.
 */
function computeGeoLongitude(sat: CelesTrakGPData): number | undefined {
  try {
    // Use the epoch to compute Greenwich Mean Sidereal Time
    const epoch = new Date(sat.EPOCH);
    const J2000 = new Date('2000-01-01T12:00:00Z');
    const daysSinceJ2000 = (epoch.getTime() - J2000.getTime()) / 86400000;

    // GMST in degrees (approximate)
    const gmst = (280.46061837 + 360.98564736629 * daysSinceJ2000) % 360;

    // Sub-satellite longitude = RAAN + argument_of_perigee + mean_anomaly - GMST
    let lon = sat.RA_OF_ASC_NODE + sat.ARG_OF_PERICENTER + sat.MEAN_ANOMALY - gmst;

    // Normalize to -180 to 180
    lon = ((lon % 360) + 540) % 360 - 180;

    return Math.round(lon * 10) / 10;
  } catch {
    return undefined;
  }
}

/**
 * Check if a satellite appears to be in inclined orbit
 * GEO satellites should have inclination near 0°
 * Inclination > 1° suggests station-keeping has stopped (inclined orbit)
 */
export function isLikelyInclined(inclination: number): boolean {
  return inclination > 1.0;
}

/**
 * Convert CelesTrak data to our satellite database format
 */
export function celestrakToSatellite(gp: CelesTrakGPData) {
  const inclined = isLikelyInclined(gp.INCLINATION);

  return {
    norad_id: gp.NORAD_CAT_ID,
    name: gp.OBJECT_NAME.trim(),
    orbital_position: gp.longitude ?? null,
    orbital_position_text: gp.longitude
      ? `${Math.abs(gp.longitude).toFixed(1)}°${gp.longitude >= 0 ? 'E' : 'W'}`
      : null,
    is_inclined: inclined,
    status: inclined ? 'inclined' as const : 'active' as const,
    // These will be enriched from other sources
    operator: null as string | null,
    launch_date: null as string | null,
    in_service_date: null as string | null,
    expected_eol: null as string | null,
    design_life_years: null as number | null,
    bands: [] as string[],
    country: null as string | null,
    purpose: 'Communications' as string | null,
    notes: `Inclination: ${gp.INCLINATION.toFixed(2)}°, Period: ${gp.PERIOD?.toFixed(1) ?? 'N/A'} min` as string | null,
    eol_confidence: null as string | null,
    health_score: null as number | null,
  };
}
