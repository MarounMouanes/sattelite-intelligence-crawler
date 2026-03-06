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
  eirpPeak: number | null;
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
 * Scrape footprint data for a specific satellite
 */
export async function scrapeFootprints(
  noradId: number,
  satelliteName: string
): Promise<SatBeamsFootprint[]> {
  console.log(`[SatBeams] Scraping footprints for ${satelliteName} (NORAD: ${noradId})...`);

  try {
    await delay(500); // Brief delay
    const html = await fetchHTML(`https://www.satbeams.com/footprints?norad=${noradId}`);
    const $ = cheerio.load(html);
    const footprints: SatBeamsFootprint[] = [];

    // SatBeams shows footprint images in a gallery-style layout
    // Each footprint has a title (beam name), band info, and an image
    $('div.footprint, div.beam-footprint, .footprint-item').each((_, el) => {
      const title = $(el).find('h3, h4, .title, .beam-name').text().trim();
      const img = $(el).find('img').attr('src');

      if (!img) return;

      const imageUrl = img.startsWith('http') ? img : `https://www.satbeams.com${img}`;
      const band = detectBand(title);

      footprints.push({
        satelliteName,
        band,
        beamName: title || 'Unknown Beam',
        imageUrl,
        eirpPeak: null,
      });
    });

    // Also try to find footprints from direct image links
    if (footprints.length === 0) {
      $('img[src*="footprint"], img[src*="beam"], img[src*="coverage"]').each((_, img) => {
        const src = $(img).attr('src');
        if (!src) return;

        const imageUrl = src.startsWith('http') ? src : `https://www.satbeams.com${src}`;
        const alt = $(img).attr('alt') || '';
        const band = detectBand(alt);

        footprints.push({
          satelliteName,
          band,
          beamName: alt || 'Coverage',
          imageUrl,
          eirpPeak: null,
        });
      });
    }

    console.log(`[SatBeams] Found ${footprints.length} footprints for ${satelliteName}`);
    return footprints;
  } catch (error) {
    console.error(`[SatBeams] Failed to scrape footprints for ${satelliteName}:`, error);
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
  return [...new Set(bands)];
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
