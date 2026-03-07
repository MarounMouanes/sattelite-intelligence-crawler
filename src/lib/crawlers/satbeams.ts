/**
 * SatBeams Crawler
 *
 * Scrapes satellite details and footprint images from satbeams.com.
 * SatBeams has individual pages for each satellite with:
 * - Transponder details (frequency, polarization, beam)
 * - Footprint maps (downloadable PNG images)
 * - Beam coverage information
 *
 * Main satellite list: https://www.satbeams.com/satellites
 * Individual satellite: https://www.satbeams.com/satellites?norad={norad_id}
 * Footprints: https://www.satbeams.com/footprints?norad={norad_id}
 */

import * as cheerio from 'cheerio';
import { fetchHTML, fetchWithRetry, delay } from './utils';

export interface SatBeamsSatellite {
  name: string;
  noradId: number | null;
  position: string;
  operator: string;
  launchDate: string | null;
  bands: string[];
  status: string;
}

export interface SatBeamsFootprint {
  satelliteName: string;
  band: string;
  beamName: string;
  imageUrl: string;
  tileUrlPattern: string | null; // e.g. https://static.satbeams.com/tiles/{beamId}/{z}/{x}/{y}.png
  beamId: string; // raw beam name for tile lookups, e.g. "103W-Ka-A1B1"
  eirpPeak: number | null;
  bounds: { west: number; south: number; east: number; north: number } | null;
}

/**
 * Scrape the SatBeams satellite list page to get operator and launch info
 */
export async function scrapeSatelliteList(): Promise<SatBeamsSatellite[]> {
  console.log('[SatBeams] Scraping satellite list...');

  try {
    const html = await fetchHTML('https://www.satbeams.com/satellites');
    const $ = cheerio.load(html);
    const satellites: SatBeamsSatellite[] = [];

    // SatBeams lists satellites in a table
    $('table.satellites-table tr, table tbody tr').each((_, row) => {
      const cells = $(row).find('td');
      if (cells.length < 3) return;

      const nameCell = cells.eq(0);
      const name = nameCell.text().trim();
      if (!name || name === 'Name') return; // Skip header

      // Try to extract NORAD ID from link
      const link = nameCell.find('a').attr('href') || '';
      const noradMatch = link.match(/norad=(\d+)/);

      satellites.push({
        name,
        noradId: noradMatch ? parseInt(noradMatch[1]) : null,
        position: cells.eq(1)?.text().trim() || '',
        operator: cells.eq(2)?.text().trim() || '',
        launchDate: cells.eq(3)?.text().trim() || null,
        bands: extractBands(cells.eq(4)?.text().trim() || ''),
        status: cells.eq(5)?.text().trim() || 'active',
      });
    });

    console.log(`[SatBeams] Found ${satellites.length} satellites`);
    return satellites;
  } catch (error) {
    console.error('[SatBeams] Failed to scrape satellite list:', error);
    return [];
  }
}

/**
 * Scrape footprint data for a specific satellite.
 *
 * SatBeams embeds beam data as a JSON object in the raw HTML:
 *   "footprint_data":{"beams":[{id, name, band, fullname, satellite, norad, ...}, ...]}
 *
 * Each beam has a `name` field like "7W-Ka-201" or "19E-Ku-MENA" which maps
 * to a thumbnail URL: /images/foot_thumbs/{name}_tn.gif
 *
 * We parse this JSON from the raw HTML to extract all beams reliably,
 * without needing JavaScript execution.
 */
export async function scrapeFootprints(
  noradId: number,
  satelliteName: string,
  fetchMetadata: boolean = false
): Promise<SatBeamsFootprint[]> {
  console.log(`[SatBeams] Scraping footprints for ${satelliteName} (NORAD: ${noradId})...`);

  try {
    await delay(500);
    const html = await fetchHTML(`https://www.satbeams.com/footprints?norad=${noradId}`);
    const footprints: SatBeamsFootprint[] = [];

    // Extract the beams array from the embedded JSON: "beams":[...]
    const beams = extractBeamsFromJson(html);

    if (beams.length > 0) {
      for (const beam of beams) {
        const beamName = beam.name; // e.g. "7W-Ka-201", "19E-Ku-MENA"
        if (!beamName) continue;

        // Parse the beam name to extract band and display name
        const parts = beamName.split('-');
        let band = beam.band || 'Unknown';
        let displayName = beam.alternatename || beam.fullname || beamName;

        // If band not in beam data, derive from the name
        if (!band || band === 'Unknown') {
          if (parts.length >= 2) {
            band = parts[1]; // Second part is typically the band
          }
        }

        // Use alternatename for cleaner display, fallback to last part of name
        if (!displayName && parts.length >= 3) {
          displayName = parts.slice(2).join('-');
        }

        const imageUrl = `https://www.satbeams.com/images/foot_thumbs/${beamName}_tn.gif`;
        const tileUrlPattern = `https://static.satbeams.com/tiles/${beamName}/{z}/{x}/{y}.png`;

        // Optionally fetch metadata for bounds and signal levels
        let bounds: SatBeamsFootprint['bounds'] = null;
        let eirpPeak: number | null = null;
        if (fetchMetadata) {
          try {
            const metaRes = await fetchWithRetry(
              `https://static.satbeams.com/tiles84/${beamName}/metadata.json`
            );
            if (metaRes.ok) {
              const meta = await metaRes.json();
              if (meta.bounds && Array.isArray(meta.bounds) && meta.bounds.length === 4) {
                bounds = {
                  west: meta.bounds[0],
                  south: meta.bounds[1],
                  east: meta.bounds[2],
                  north: meta.bounds[3],
                };
              }
              if (meta.maxSignalLevel) {
                eirpPeak = parseFloat(meta.maxSignalLevel);
              }
            }
          } catch {
            // Metadata not available for this beam — continue without it
          }
        }

        footprints.push({
          satelliteName: beam.satellite || satelliteName,
          band,
          beamName: displayName || beamName,
          beamId: beamName,
          imageUrl,
          tileUrlPattern,
          eirpPeak,
          bounds,
        });
      }
    } else {
      // Fallback: try the old regex approach for backwards compatibility
      console.log(`[SatBeams] No JSON beams found, trying regex fallback for ${satelliteName}`);
      const thumbRegex = /foot_thumbs\/([^"'\s]+?)_tn\.gif/g;
      let match;
      const seen = new Set<string>();

      while ((match = thumbRegex.exec(html)) !== null) {
        const beamId = match[1];
        if (seen.has(beamId)) continue;
        seen.add(beamId);

        const lowerBeamId = beamId.toLowerCase();
        if (lowerBeamId === 'home' || lowerBeamId === 'logo' || lowerBeamId === 'satbeams') continue;
        if (lowerBeamId.includes('banner') || lowerBeamId.includes('header')) continue;

        const parts = beamId.split('-');
        let band = 'Unknown';
        let displayName = beamId;

        if (parts.length >= 3) {
          band = parts[1];
          displayName = parts.slice(2).join('-');
        }

        footprints.push({
          satelliteName,
          band,
          beamName: displayName,
          beamId,
          imageUrl: `https://www.satbeams.com/images/foot_thumbs/${beamId}_tn.gif`,
          tileUrlPattern: `https://static.satbeams.com/tiles/${beamId}/{z}/{x}/{y}.png`,
          eirpPeak: null,
          bounds: null,
        });
      }
    }

    console.log(`[SatBeams] Found ${footprints.length} footprints for ${satelliteName}`);
    return footprints;
  } catch (error) {
    console.error(`[SatBeams] Failed to scrape footprints for ${satelliteName}:`, error);
    return [];
  }
}

/**
 * Extract the beams array from the embedded JSON in SatBeams HTML.
 * Looks for the pattern: "beams":[{...}, {...}, ...]
 */
function extractBeamsFromJson(html: string): Array<{
  id?: string;
  name: string;
  band?: string;
  fullname?: string;
  alternatename?: string;
  satellite?: string;
  norad?: string;
  mapcount?: number;
}> {
  const marker = '"beams":[';
  const startIdx = html.indexOf(marker);
  if (startIdx === -1) return [];

  const arrayStart = startIdx + marker.length - 1; // include the [

  // Find matching closing ]
  let depth = 0;
  let end = -1;
  for (let i = arrayStart; i < html.length; i++) {
    if (html[i] === '[') depth++;
    else if (html[i] === ']') {
      depth--;
      if (depth === 0) { end = i + 1; break; }
    }
  }

  if (end === -1) return [];

  try {
    const beamsStr = html.substring(arrayStart, end);
    return JSON.parse(beamsStr);
  } catch (error) {
    console.error('[SatBeams] Failed to parse beams JSON:', error);
    return [];
  }
}

/**
 * Scrape detailed satellite info from individual satellite page
 */
export async function scrapeSatelliteDetail(noradId: number): Promise<{
  operator?: string;
  launchDate?: string;
  bands?: string[];
  designLife?: number;
  manufacturer?: string;
} | null> {
  try {
    await delay(1500);
    const html = await fetchHTML(`https://www.satbeams.com/satellites?norad=${noradId}`);
    const $ = cheerio.load(html);

    const info: Record<string, string> = {};

    // Parse detail table / info cards
    $('table.info tr, .detail-row, .satellite-info tr').each((_, row) => {
      const label = $(row).find('th, td:first-child, .label').text().trim().toLowerCase();
      const value = $(row).find('td:last-child, .value').text().trim();
      if (label && value) info[label] = value;
    });

    // Also try definition-list style
    $('dt, .info-label').each((_, el) => {
      const label = $(el).text().trim().toLowerCase();
      const value = $(el).next('dd, .info-value').text().trim();
      if (label && value) info[label] = value;
    });

    return {
      operator: info['operator'] || info['owner'] || undefined,
      launchDate: parseDate(info['launch date'] || info['launched'] || ''),
      bands: extractBands(Object.values(info).join(' ')),
      designLife: parseDesignLife(info['design life'] || info['expected life'] || ''),
      manufacturer: info['manufacturer'] || info['builder'] || undefined,
    };
  } catch (error) {
    console.error(`[SatBeams] Failed to scrape detail for NORAD ${noradId}:`, error);
    return null;
  }
}

/**
 * Download a footprint image and return it as a Buffer
 */
export async function downloadFootprintImage(imageUrl: string): Promise<Buffer | null> {
  try {
    const response = await fetchWithRetry(imageUrl);
    const arrayBuffer = await response.arrayBuffer();
    return Buffer.from(arrayBuffer);
  } catch (error) {
    console.error(`[SatBeams] Failed to download image ${imageUrl}:`, error);
    return null;
  }
}

// ============================================================
// Helper Functions
// ============================================================

function extractBands(text: string): string[] {
  const bands: string[] = [];
  const upper = text.toUpperCase();
  if (upper.includes('C-BAND') || upper.includes('C BAND') || /\bC\b/.test(upper)) bands.push('C');
  if (upper.includes('KU-BAND') || upper.includes('KU BAND') || /\bKU\b/.test(upper)) bands.push('Ku');
  if (upper.includes('KA-BAND') || upper.includes('KA BAND') || /\bKA\b/.test(upper)) bands.push('Ka');
  if (upper.includes('L-BAND') || upper.includes('L BAND')) bands.push('L');
  return Array.from(new Set(bands));
}

function detectBand(text: string): string {
  const upper = text.toUpperCase();
  if (upper.includes('KU')) return 'Ku';
  if (upper.includes('KA')) return 'Ka';
  if (upper.includes('C-BAND') || upper.includes('C BAND')) return 'C';
  if (upper.includes('L-BAND') || upper.includes('L BAND')) return 'L';
  return 'Unknown';
}

function parseDate(dateStr: string): string | undefined {
  if (!dateStr) return undefined;
  try {
    const d = new Date(dateStr);
    if (!isNaN(d.getTime())) return d.toISOString().split('T')[0];
  } catch { }
  return undefined;
}

function parseDesignLife(text: string): number | undefined {
  if (!text) return undefined;
  const match = text.match(/(\d+)/);
  return match ? parseInt(match[1]) : undefined;
}
