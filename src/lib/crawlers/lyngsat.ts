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
 * Parse a LyngSat satellite page to extract channel information.
 *
 * LyngSat table structure (typical columns):
 *   Frequency/Beam/EIRP | System/SR/FEC | Logo | Provider/Channel Name | ONID-TID/Format | VPID | Audio | Encryption | Source
 *
 * Channel names appear as bold text or <a> links inside the Provider/Channel Name column.
 * Rows that have a frequency (e.g. "10815 H") in the first column group are transponder headers;
 * subsequent rows with a channel number + bold name are the individual channels.
 */
function parseChannelPage(html: string): LyngSatChannel[] {
  const $ = cheerio.load(html);
  const channels: LyngSatChannel[] = [];
  const seen = new Set<string>();

  // Track the current transponder frequency/pol from header rows
  let currentFreq = '';
  let currentPol = '';
  let currentSystem = '';

  // LyngSat uses deeply nested tables. The actual channel data lives in
  // inner tables that have many direct child rows (>10). We need to iterate
  // only the DIRECT child rows of these content tables to avoid picking up
  // the entire page as one giant row.
  $('table').each((_, table) => {
    const $table = $(table);
    // Get direct child rows only (not nested table rows)
    const $rows = $table.children('tbody').children('tr');
    if ($rows.length === 0) return; // skip wrapper tables

    // Content tables have >10 rows — skip small nav/layout tables
    if ($rows.length < 5) return;

    $rows.each((_, row) => {
      const $row = $(row);
      // Use direct child td cells only
      const cells = $row.children('td');
      if (cells.length < 3) return;

      const cell0Text = $(cells[0]).text().trim();

      // Transponder header rows typically have ~10 cells with frequency in cell[0]
      // Format: "10815 H" or "10815 Htp A5MENA..." (freq + pol in first cell)
      const freqMatch = cell0Text.match(/^(\d{4,5})\s*([HhVvLlRr])/);
      if (freqMatch && cells.length >= 9) {
        currentFreq = freqMatch[1];
        currentPol = freqMatch[2].toUpperCase();
        // Extract system from the system/SR/FEC cell (cell[1] in transponder rows)
        const sysText = cells.length > 1 ? $(cells[1]).text() : '';
        if (sysText.includes('DVB-S2X')) currentSystem = 'DVB-S2X';
        else if (sysText.includes('DVB-S2')) currentSystem = 'DVB-S2';
        else if (sysText.includes('DVB-S')) currentSystem = 'DVB-S';
        return; // Don't try to extract a channel from the transponder row itself
      }

      // Channel rows have ~8 cells: [0]=number, [1]=channel name (bold link), ...
      // The channel name is in cell[1] as <b><a href="...">Name</a></b>
      if (!currentFreq) return; // Skip rows before the first transponder

      // Try cell[1] first (most common), then cell[0] for alternate layouts
      let channelName = '';
      const candidateCells = cells.length >= 8 ? [1] : [0, 1];

      for (const ci of candidateCells) {
        if (ci >= cells.length) continue;
        const $cell = $(cells[ci]);

        // Look for bold links (most reliable: <b><a>Name</a></b>)
        $cell.find('b a').each((_, el) => {
          if (channelName) return;
          const text = $(el).text().trim();
          if (text.length >= 2 && !isGarbageEntry(text)) {
            channelName = text;
          }
        });

        // Fallback: bold text without link
        if (!channelName) {
          $cell.find('b').each((_, el) => {
            if (channelName) return;
            const text = $(el).text().trim();
            if (text.length >= 2 && !isGarbageEntry(text)) {
              channelName = text;
            }
          });
        }

        if (channelName) break;
      }

      if (!channelName) return;

      // Deduplicate by channel name + frequency
      const key = `${channelName}-${currentFreq}-${currentPol}`;
      if (seen.has(key)) return;
      seen.add(key);

      const rowText = $row.text();
      channels.push({
        channelName: cleanChannelName(channelName),
        broadcaster: extractBroadcaster(channelName),
        frequency: currentFreq,
        polarization: currentPol,
        system: currentSystem || extractSystem(rowText),
        encryption: extractEncryption(rowText),
        language: '',
      });
    });
  });

  return channels;
}

/**
 * Filter out garbage entries scraped from ads, scripts, or navigation elements
 */
function isGarbageEntry(text: string): boolean {
  const lower = text.toLowerCase().trim();
  if (!text || text.trim().length === 0) return true;
  if (text.trim().length < 2) return true;

  // Filter ad scripts and JS code
  if (lower.includes('adsbygoogle') || lower.includes('window.') || lower.includes('push(')) return true;
  if (lower.includes('document.') || lower.includes('function(') || lower.includes('var ')) return true;

  // Filter DVB technical identifiers (not channel names)
  if (/^DVB-S/i.test(text)) return true;

  // Filter technical encoding identifiers: "8PSK", "16APSK", "QPSK" as standalone entries
  // but NOT in channel names like "Al Qamar TV"
  if (/^\d*[A-Z]*PSK$/i.test(text.trim())) return true;
  if (/^\d*APSK$/i.test(text.trim())) return true;
  if (/^QPSK$/i.test(text.trim())) return true;

  // Filter symbol rate / FEC patterns like "27500 3/4"
  if (/^\d+\s+\d+\/\d+$/.test(text)) return true;

  // Filter strings with digit-heavy technical patterns like "DVB-S28PSK55633/5"
  if (/\d{4,}\/\d/.test(text)) return true;

  // Filter navigation / header text
  if (lower === 'advertisements' || lower === 'advertisement') return true;
  if (lower.includes('lyngsat')) return true;
  if (lower.includes('sattracker')) return true;
  if (lower.includes('advertisements')) return true;

  // Filter "News at LyngSat" style concatenated garbage
  if (lower.includes('news at ')) return true;

  // Filter very long strings (likely scraped blocks of text)
  if (text.length > 60) return true;

  // Filter entries that are mostly numbers or look like frequencies
  if (/^\d[\d\s./-]+$/.test(text)) return true;
  if (/^\d{4,5}\s*[HhVvLlRr]/.test(text)) return true;

  // Filter MPEG/encoding identifiers
  if (/^MPEG-/i.test(text)) return true;

  // Filter navigation labels
  const navWords = ['europe', 'atlantic', 'america', 'asia', 'main', 'headlines', 'launches', 'uhd'];
  if (navWords.includes(lower)) return true;

  // Filter LyngSat table column headers (exact match, case-insensitive)
  const columnHeaders = [
    'frequency', 'beam', 'access', 'system', 'provider name', 'channel name',
    'encryption', 'source', 'updated', 'logo', 'vpid', 'audio', 'onid',
    'compression', 'format', 'eirp', 'sr', 'fec', 'sid',
  ];
  // Match exact header words with or without trailing colon
  const stripped = lower.replace(/:$/, '');
  if (columnHeaders.includes(stripped)) return true;

  // Filter orbital position patterns like "3.0°W" or "7W"
  if (/^\d+\.?\d*°?[EWew]$/.test(text.trim())) return true;
  if (/^\d+\.?\d*°?[EWew]\s/.test(text.trim())) return true;

  return false;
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
