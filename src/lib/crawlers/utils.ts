/**
 * Shared crawling utilities
 * - Polite delays between requests
 * - Retry logic
 * - HTML fetching with proper headers
 */

const DEFAULT_DELAY = 1500; // 1.5s between requests to be polite
const MAX_RETRIES = 3;

export async function delay(ms: number = DEFAULT_DELAY): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function fetchWithRetry(
  url: string,
  options: RequestInit = {},
  retries = MAX_RETRIES
): Promise<Response> {
  const headers: Record<string, string> = {
    'User-Agent':
      'SatelliteIntelBot/1.0 (satellite research tool; contact: admin@example.com)',
    Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
    'Accept-Language': 'en-US,en;q=0.5',
    ...(options.headers as Record<string, string>),
  };

  for (let attempt = 0; attempt < retries; attempt++) {
    try {
      const response = await fetch(url, {
        ...options,
        headers,
        // Next.js fetch: no cache for crawling
        cache: 'no-store',
      });

      if (response.ok) return response;

      // Rate limited - wait and retry
      if (response.status === 429) {
        const waitTime = Math.pow(2, attempt) * 5000;
        console.warn(`Rate limited on ${url}, waiting ${waitTime}ms...`);
        await delay(waitTime);
        continue;
      }

      // Server error - retry
      if (response.status >= 500) {
        await delay(2000 * (attempt + 1));
        continue;
      }

      // Client error - don't retry
      throw new Error(`HTTP ${response.status}: ${response.statusText} for ${url}`);
    } catch (error: any) {
      if (attempt === retries - 1) throw error;
      await delay(2000 * (attempt + 1));
    }
  }

  throw new Error(`Failed to fetch ${url} after ${retries} retries`);
}

export async function fetchHTML(url: string, timeoutMs = 10000): Promise<string> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetchWithRetry(url, { signal: controller.signal }, 1);
    return response.text();
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchJSON<T = any>(url: string): Promise<T> {
  const response = await fetchWithRetry(url, {
    headers: { Accept: 'application/json' },
  });
  return response.json();
}

/**
 * Parse an orbital position string like "28.2E" or "97.0W" into degrees
 * East is positive, West is negative
 */
export function parseOrbitalPosition(posStr: string): {
  degrees: number;
  text: string;
} | null {
  if (!posStr) return null;
  const match = posStr.match(/([\d.]+)\s*°?\s*([EeWw])/);
  if (!match) return null;

  const deg = parseFloat(match[1]);
  const direction = match[2].toUpperCase();
  return {
    degrees: direction === 'W' ? -deg : deg,
    text: `${deg}°${direction}`,
  };
}

/**
 * Estimate EOL date from launch date + design life
 */
export function estimateEol(
  launchDate: string | null,
  designLifeYears: number | null
): string | null {
  if (!launchDate || !designLifeYears) return null;
  const launch = new Date(launchDate);
  launch.setFullYear(launch.getFullYear() + designLifeYears);
  return launch.toISOString().split('T')[0];
}

/**
 * Compute a simple health score (0-100) for a satellite
 */
export function computeHealthScore(satellite: {
  launch_date: string | null;
  design_life_years: number | null;
  expected_eol: string | null;
  is_inclined: boolean;
  status: string;
}): number {
  if (satellite.status === 'decommissioned' || satellite.status === 'graveyard') return 0;
  if (satellite.is_inclined) return 25;

  const now = new Date();

  // If we have an EOL date, use it
  if (satellite.expected_eol) {
    const eol = new Date(satellite.expected_eol);
    const yearsLeft = (eol.getTime() - now.getTime()) / (365.25 * 24 * 60 * 60 * 1000);
    if (yearsLeft <= 0) return 10;
    if (yearsLeft <= 1) return 30;
    if (yearsLeft <= 2) return 50;
    if (yearsLeft <= 5) return 70;
    return 90;
  }

  // Fallback: use launch date + design life
  if (satellite.launch_date && satellite.design_life_years) {
    const launch = new Date(satellite.launch_date);
    const ageYears = (now.getTime() - launch.getTime()) / (365.25 * 24 * 60 * 60 * 1000);
    const lifeUsed = ageYears / satellite.design_life_years;
    if (lifeUsed >= 1.0) return 20;
    if (lifeUsed >= 0.8) return 40;
    if (lifeUsed >= 0.6) return 60;
    return 80;
  }

  return 50; // Unknown
}

/**
 * Batch an array into chunks
 */
export function batchArray<T>(arr: T[], size: number): T[][] {
  const batches: T[][] = [];
  for (let i = 0; i < arr.length; i += size) {
    batches.push(arr.slice(i, i + size));
  }
  return batches;
}
