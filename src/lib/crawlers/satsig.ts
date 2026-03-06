/**
 * SatSig Crawler
 *
 * Scrapes the comprehensive GEO satellite list from satsig.net
 * This gives us launch dates, operators, and inclined orbit status
 * that CelesTrak doesn't provide.
 *
 * Source: https://www.satsig.net/sslist.htm
 */

import * as cheerio from 'cheerio';
import { fetchHTML } from './utils';

export interface SatSigSatellite {
  name: string;
  position: string;
  positionDeg: number | null;
  operator: string;
  launchDate: string | null;
  launchVehicle: string;
  status: string;
  isInclined: boolean;
  bands: string[];
  notes: string;
}

/**
 * Scrape the full GEO satellite list from SatSig
 */
export async function scrapeSatSigList(): Promise<SatSigSatellite[]> {
  console.log('[SatSig] Scraping GEO satellite list...');

  try {
    const html = await fetchHTML('https://www.satsig.net/sslist.htm');
    const $ = cheerio.load(html);
    const satellites: SatSigSatellite[] = [];

    // SatSig uses a large HTML table
    $('table tr').each((_, row) => {
      const cells = $(row).find('td');
      if (cells.length < 4) return;

      const posText = cells.eq(0).text().trim();
      const name = cells.eq(1).text().trim();
      const operator = cells.eq(2)?.text().trim() || '';
      const extraInfo = cells.eq(3)?.text().trim() || '';

      // Skip header rows and empty rows
      if (!name || name.length < 2 || name.toLowerCase() === 'satellite') return;
      if (posText.toLowerCase().includes('position')) return;

      // Parse orbital position
      const posMatch = posText.match(/([\d.]+)\s*°?\s*([EeWw])/);
      let positionDeg: number | null = null;
      let positionText = posText;

      if (posMatch) {
        const deg = parseFloat(posMatch[1]);
        const dir = posMatch[2].toUpperCase();
        positionDeg = dir === 'W' ? -deg : deg;
        positionText = `${deg}°${dir}`;
      }

      // Detect inclined orbit from text
      const fullText = `${name} ${extraInfo}`.toLowerCase();
      const isInclined = fullText.includes('inclined') ||
        fullText.includes('drifting') ||
        fullText.includes('drift');

      // Detect bands from text
      const bands: string[] = [];
      if (fullText.includes('c-band') || fullText.includes('c band')) bands.push('C');
      if (fullText.includes('ku-band') || fullText.includes('ku band') || fullText.includes('ku')) bands.push('Ku');
      if (fullText.includes('ka-band') || fullText.includes('ka band') || fullText.includes('ka')) bands.push('Ka');

      // Try to extract launch date
      const dateMatch = extraInfo.match(/(\d{1,2})\s*(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\w*\s*(\d{4})/i);
      let launchDate: string | null = null;
      if (dateMatch) {
        try {
          const d = new Date(`${dateMatch[2]} ${dateMatch[1]}, ${dateMatch[3]}`);
          if (!isNaN(d.getTime())) {
            launchDate = d.toISOString().split('T')[0];
          }
        } catch { }
      }

      satellites.push({
        name: name.trim(),
        position: positionText,
        positionDeg,
        operator,
        launchDate,
        launchVehicle: '',
        status: isInclined ? 'inclined' : 'active',
        isInclined,
        bands: [...new Set(bands)],
        notes: extraInfo,
      });
    });

    console.log(`[SatSig] Found ${satellites.length} GEO satellites`);
    return satellites;
  } catch (error) {
    console.error('[SatSig] Failed to scrape satellite list:', error);
    return [];
  }
}

/**
 * Match a SatSig satellite to a CelesTrak satellite by name similarity
 */
export function matchSatelliteName(
  celestrakName: string,
  satsigName: string
): boolean {
  const normalize = (s: string) =>
    s.toUpperCase()
      .replace(/[^A-Z0-9]/g, '')
      .replace(/INTELSAT/g, 'IS')
      .replace(/EUTELSAT/g, 'ES')
      .replace(/ASTRA/g, 'ASTRA')
      .replace(/SES/g, 'SES');

  const a = normalize(celestrakName);
  const b = normalize(satsigName);

  // Exact match after normalization
  if (a === b) return true;

  // One contains the other
  if (a.includes(b) || b.includes(a)) return true;

  // Try matching just the number part
  const numA = celestrakName.match(/(\d+[A-Z]?)\s*$/)?.[1];
  const numB = satsigName.match(/(\d+[A-Z]?)\s*$/)?.[1];
  if (numA && numB && numA === numB) {
    // Check if operator prefix is similar
    const prefixA = celestrakName.replace(/[\d\s-]+[A-Z]?$/, '').trim().toUpperCase();
    const prefixB = satsigName.replace(/[\d\s-]+[A-Z]?$/, '').trim().toUpperCase();
    if (prefixA.includes(prefixB) || prefixB.includes(prefixA)) return true;
  }

  return false;
}
