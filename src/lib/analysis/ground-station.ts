/**
 * Ground Station Optimizer
 *
 * Solves the Minimum Set Cover Problem:
 * Find the smallest number of ground station locations that can
 * "see" (receive signal from) the maximum number of target satellites.
 *
 * Uses a greedy approximation algorithm:
 * 1. Create a grid of candidate locations across covered regions
 * 2. For each candidate, compute which satellites are visible
 * 3. Greedily pick the location covering the most uncovered satellites
 * 4. Repeat until all satellites are covered
 */

import { Footprint, GroundStation } from '@/types';

interface CandidatePoint {
  lat: number;
  lon: number;
  visibleSatellites: Set<string>;
}

/**
 * Run the ground station optimization
 *
 * @param footprints - Footprint data with bounds for each satellite
 * @param satelliteNames - Map of satellite_id to satellite name
 * @param gridResolution - Grid spacing in degrees (smaller = more precise but slower)
 */
export function optimizeGroundStations(
  footprints: (Footprint & { satellite_name?: string })[],
  gridResolution: number = 2
): GroundStation[] {
  console.log(`[Optimizer] Starting with ${footprints.length} footprints, resolution ${gridResolution}°`);

  // Group footprints by satellite
  const satFootprints = new Map<string, Footprint[]>();
  for (const fp of footprints) {
    const key = fp.satellite_id;
    if (!satFootprints.has(key)) satFootprints.set(key, []);
    satFootprints.get(key)!.push(fp);
  }

  // Compute the global bounding box of all footprints
  let minLat = 90, maxLat = -90, minLon = 180, maxLon = -180;
  for (const fp of footprints) {
    if (!fp.bounds) continue;
    minLat = Math.min(minLat, fp.bounds.south);
    maxLat = Math.max(maxLat, fp.bounds.north);
    minLon = Math.min(minLon, fp.bounds.west);
    maxLon = Math.max(maxLon, fp.bounds.east);
  }

  // If no valid bounds, use a default range (GEO satellites cover roughly -70 to 70 lat)
  if (minLat > maxLat) {
    minLat = -60;
    maxLat = 60;
    minLon = -180;
    maxLon = 180;
  }

  console.log(`[Optimizer] Coverage area: ${minLat.toFixed(1)}°-${maxLat.toFixed(1)}° lat, ${minLon.toFixed(1)}°-${maxLon.toFixed(1)}° lon`);

  // Generate candidate grid points
  const candidates: CandidatePoint[] = [];
  for (let lat = minLat; lat <= maxLat; lat += gridResolution) {
    for (let lon = minLon; lon <= maxLon; lon += gridResolution) {
      const visible = new Set<string>();

      // Check which satellites are visible from this point
      for (const [satId, fps] of satFootprints) {
        for (const fp of fps) {
          if (isPointInFootprint(lat, lon, fp)) {
            visible.add(satId);
            break; // Don't need to check other footprints of same satellite
          }
        }
      }

      if (visible.size > 0) {
        candidates.push({ lat, lon, visibleSatellites: visible });
      }
    }
  }

  console.log(`[Optimizer] Generated ${candidates.length} candidate points`);

  // Greedy set cover
  const uncoveredSatellites = new Set(satFootprints.keys());
  const selectedStations: GroundStation[] = [];

  while (uncoveredSatellites.size > 0 && candidates.length > 0) {
    // Find the candidate that covers the most uncovered satellites
    let bestCandidate: CandidatePoint | null = null;
    let bestCount = 0;

    for (const candidate of candidates) {
      let count = 0;
      for (const satId of candidate.visibleSatellites) {
        if (uncoveredSatellites.has(satId)) count++;
      }
      if (count > bestCount) {
        bestCount = count;
        bestCandidate = candidate;
      }
    }

    if (!bestCandidate || bestCount === 0) break;

    // Add this station
    const coveredHere: string[] = [];
    for (const satId of bestCandidate.visibleSatellites) {
      if (uncoveredSatellites.has(satId)) {
        uncoveredSatellites.delete(satId);
        coveredHere.push(satId);
      }
    }

    // Find names for the satellite IDs
    const satelliteNames = coveredHere.map((id) => {
      const fp = footprints.find((f) => f.satellite_id === id);
      return fp?.satellite_name || id;
    });

    selectedStations.push({
      lat: bestCandidate.lat,
      lon: bestCandidate.lon,
      name: `Station ${selectedStations.length + 1}`,
      satellites_visible: satelliteNames,
      satellite_count: satelliteNames.length,
    });
  }

  // Name stations by nearby city/region
  for (const station of selectedStations) {
    station.name = getLocationName(station.lat, station.lon);
  }

  console.log(
    `[Optimizer] Solution: ${selectedStations.length} stations covering ` +
    `${satFootprints.size - uncoveredSatellites.size}/${satFootprints.size} satellites`
  );

  return selectedStations;
}

/**
 * Check if a point falls within a footprint's bounds
 * (Simple rectangular bounds check — KML polygon check would be more accurate)
 */
function isPointInFootprint(lat: number, lon: number, fp: Footprint): boolean {
  if (!fp.bounds) return false;
  return (
    lat >= fp.bounds.south &&
    lat <= fp.bounds.north &&
    lon >= fp.bounds.west &&
    lon <= fp.bounds.east
  );
}

/**
 * Get a human-readable location name based on coordinates
 */
function getLocationName(lat: number, lon: number): string {
  // Simple region mapping for major areas
  const regions: { name: string; lat: [number, number]; lon: [number, number] }[] = [
    { name: 'London, UK', lat: [50, 53], lon: [-2, 2] },
    { name: 'Paris, France', lat: [47, 50], lon: [1, 4] },
    { name: 'Frankfurt, Germany', lat: [49, 52], lon: [7, 10] },
    { name: 'Dubai, UAE', lat: [23, 27], lon: [53, 57] },
    { name: 'Mumbai, India', lat: [17, 21], lon: [71, 75] },
    { name: 'Singapore', lat: [0, 3], lon: [102, 106] },
    { name: 'Lagos, Nigeria', lat: [5, 8], lon: [2, 5] },
    { name: 'Johannesburg, SA', lat: [-28, -24], lon: [26, 30] },
    { name: 'Nairobi, Kenya', lat: [-3, 0], lon: [35, 38] },
    { name: 'Cairo, Egypt', lat: [29, 32], lon: [30, 33] },
    { name: 'São Paulo, Brazil', lat: [-25, -21], lon: [-48, -44] },
    { name: 'Miami, USA', lat: [24, 28], lon: [-82, -78] },
    { name: 'Los Angeles, USA', lat: [32, 36], lon: [-120, -116] },
    { name: 'Tokyo, Japan', lat: [34, 37], lon: [138, 141] },
    { name: 'Beijing, China', lat: [38, 42], lon: [114, 118] },
    { name: 'Sydney, Australia', lat: [-35, -31], lon: [149, 153] },
    { name: 'Moscow, Russia', lat: [54, 57], lon: [36, 39] },
    { name: 'Istanbul, Turkey', lat: [40, 42], lon: [28, 30] },
    { name: 'Riyadh, Saudi Arabia', lat: [23, 26], lon: [45, 48] },
    { name: 'Jakarta, Indonesia', lat: [-8, -5], lon: [105, 108] },
  ];

  for (const region of regions) {
    if (
      lat >= region.lat[0] && lat <= region.lat[1] &&
      lon >= region.lon[0] && lon <= region.lon[1]
    ) {
      return region.name;
    }
  }

  // Fallback: use cardinal direction + rough area
  const ns = lat >= 0 ? 'N' : 'S';
  const ew = lon >= 0 ? 'E' : 'W';
  return `${Math.abs(lat).toFixed(1)}°${ns}, ${Math.abs(lon).toFixed(1)}°${ew}`;
}
