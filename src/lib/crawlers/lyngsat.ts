/**
 * LyngSat Crawler
 *
 * Scrapes TV channel / broadcaster data from lyngsat.com
 * LyngSat organizes satellites by region and lists all channels per satellite.
 *
 * Main pages:
 * - https://www.lyngsat.com/asia.html
 * - https://www.lyngsat.com/europe.html
 * - https://www.lyngsat.com/atlantic.html
 * - https://www.lyngsat.com/america.html
 *
 * Individual satellite pages:
 * - https://www.lyngsat.com/{satellite-name}.html
 */

import * as cheerio from 'cheerio';
import { fetchHTML, delay } from './utils';

export interface LyngSatChannel {
  channelName: string;
  broadcaster: string;
  frequency: string;
  polarization: string;
  system: string;
  encryption: string;
  language: string;
}

/**
 * Scrape the channel list for a given satellite from LyngSat
 *
 * @param satelliteName - The satellite name as used in LyngSat URLs
 *   (usually hyphenated, e.g., "Eutelsat-7B" or "Intelsat-20")
 */
export async function scrapeChannels(
  satelliteName: string
): Promise<LyngSatChannel[]> {
  // LyngSat URLs use various naming conventions. Try multiple formats.
  const urlVariants = generateLyngSatUrls(satelliteName);

  for (const url of urlVariants) {
    try {
      await delay(500); // Brief delay between requests
      const html = await fetchHTML(url);
      const channels = parseChannelPage(html);

      if (channels.length > 0) {
        console.log(`[LyngSat] Found ${channels.length} channels for ${satelliteName}`);
        return channels;
      }
    } catch (error: any) {
      // Try next URL variant
      continue;
    }
  }

  console.log(`[LyngSat] No channels found for ${satelliteName}`);
  return [];
}

/**
 * Parse a LyngSat satellite page to extract channel information
 */
function parseChannelPage(html: string): LyngSatChannel[] {
  const $ = cheerio.load(html);
  const channels: LyngSatChannel[] = [];
  const seen = new Set<string>();

  // LyngSat uses tables with specific structure for channel listings
  $('table').each((_, table) => {
    $(table).find('tr').each((_, row) => {
      const cells = $(row).find('td');
      if (cells.length < 3) return;

      // Try to identify channel rows (they typically have frequency info)
      const text = $(row).text();

      // Look for frequency patterns (e.g., "11727 H" or "3840 V")
      const freqMatch = text.match(/(\d{4,5})\s*([HhVvLlRr])/);
      if (!freqMatch) return;

      // Extract channel/broadcaster name from the first substantive cell
      let channelName = '';
      cells.each((i, cell) => {
        const cellText = $(cell).text().trim();
        // Skip cells that are just numbers, frequencies, or very short
        if (cellText.length > 2 && !cellText.match(/^\d+$/) && !cellText.match(/^\d{4,5}\s*[HhVvLlRr]/)) {
          if (!channelName) channelName = cellText;
        }
      });

      if (!channelName || channelName.length < 2) return;

      // Deduplicate
      const key = `${channelName}-${freqMatch[1]}`;
      if (seen.has(key)) return;
      seen.add(key);

      channels.push({
        channelName: cleanChannelName(channelName),
        broadcaster: extractBroadcaster(channelName),
        frequency: freqMatch[1],
        polarization: freqMatch[2].toUpperCase(),
        system: extractSystem(text),
        encryption: extractEncryption(text),
        language: '',
      });
    });
  });

  return channels;
}

/**
 * Generate possible LyngSat URL variants for a satellite name
 */
function generateLyngSatUrls(name: string): string[] {
  // Clean parentheticals e.g. "ABS-4 (MOBISAT-1)" → "ABS-4"
  const baseName = name.replace(/\s*\(.*?\)\s*/g, '').trim();

  const urls: string[] = [];
  const seen = new Set<string>();

  // LyngSat most common patterns (prioritized):
  const variants = [
    // "Intelsat-20" style (capitalized, hyphenated)
    baseName.split(/\s+/).map(w => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()).join('-'),
    // "INTELSAT-20" style (uppercase, hyphenated)
    baseName.replace(/\s+/g, '-'),
    // "Intelsat 20" → "Intelsat20" (no separator)
    baseName.split(/\s+/).map(w => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()).join(''),
  ];

  for (const v of variants) {
    const url = `https://www.lyngsat.com/${v}.html`;
    if (!seen.has(url.toLowerCase())) {
      urls.push(url);
      seen.add(url.toLowerCase());
    }
  }

  return urls;
}

/**
 * Scrape the LyngSat regional index pages to build a satellite → URL mapping
 */
export async function scrapeRegionalIndex(): Promise<
  Map<string, string>
> {
  const regions = ['asia', 'europe', 'atlantic', 'america'];
  const satelliteUrls = new Map<string, string>();

  for (const region of regions) {
    try {
      await delay(2000);
      const html = await fetchHTML(`https://www.lyngsat.com/${region}.html`);
      const $ = cheerio.load(html);

      $('a[href]').each((_, link) => {
        const href = $(link).attr('href') || '';
        const text = $(link).text().trim();

        // Links to satellite pages typically end with .html and contain the satellite name
        if (href.endsWith('.html') && !href.includes('/') && text.length > 3) {
          const fullUrl = `https://www.lyngsat.com/${href}`;
          satelliteUrls.set(text, fullUrl);
        }
      });
    } catch (error) {
      console.error(`[LyngSat] Failed to scrape ${region} index:`, error);
    }
  }

  console.log(`[LyngSat] Found ${satelliteUrls.size} satellite URLs from regional indexes`);
  return satelliteUrls;
}

// ============================================================
// Helpers
// ============================================================

function cleanChannelName(name: string): string {
  return name
    .replace(/\s+/g, ' ')
    .replace(/[\r\n\t]/g, '')
    .trim()
    .slice(0, 100); // Limit length
}

function extractBroadcaster(channelName: string): string {
  // Try to extract the main broadcaster/network name
  // e.g., "BBC World News HD" → "BBC"
  // e.g., "Al Jazeera English" → "Al Jazeera"
  const parts = channelName.split(/\s+/);
  if (parts.length <= 2) return channelName;

  // Return first 1-2 words as broadcaster
  return parts.slice(0, 2).join(' ');
}

function extractSystem(text: string): string {
  if (text.includes('DVB-S2')) return 'DVB-S2';
  if (text.includes('DVB-S')) return 'DVB-S';
  if (text.includes('DVB-T')) return 'DVB-T';
  return '';
}

function extractEncryption(text: string): string {
  const encryptions = ['Irdeto', 'Nagravision', 'Conax', 'Viaccess', 'VideoGuard', 'PowerVu', 'BISS'];
  for (const enc of encryptions) {
    if (text.toLowerCase().includes(enc.toLowerCase())) return enc;
  }
  if (text.toLowerCase().includes('fta') || text.toLowerCase().includes('free')) return 'FTA';
  return '';
}
