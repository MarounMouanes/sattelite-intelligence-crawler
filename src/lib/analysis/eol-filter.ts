/**
 * EOL & Inclined Orbit Filter
 *
 * Identifies satellites that are:
 * 1. Expected to reach EOL within 1.5-2 years
 * 2. Expected to move to inclined orbit within 1.5-2 years
 * 3. Already in inclined orbit
 * 4. Past their design life (potential unannounced EOL)
 */

import { Satellite } from '@/types';

export interface FilterResult {
  satellite: Satellite;
  reason: string;
  urgency: 'critical' | 'warning' | 'watch';
  yearsRemaining: number | null;
}

/**
 * Filter satellites approaching EOL or inclined orbit
 *
 * @param satellites - All tracked satellites
 * @param windowYears - How far ahead to look (default: 2 years)
 */
export function filterApproachingEol(
  satellites: Satellite[],
  windowYears: number = 2
): FilterResult[] {
  const now = new Date();
  const windowEnd = new Date(now);
  windowEnd.setFullYear(windowEnd.getFullYear() + windowYears);

  const results: FilterResult[] = [];

  for (const sat of satellites) {
    // Skip already decommissioned
    if (sat.status === 'decommissioned' || sat.status === 'graveyard') continue;

    // Check 1: Already in inclined orbit
    if (sat.is_inclined || sat.status === 'inclined') {
      results.push({
        satellite: sat,
        reason: 'Currently in inclined orbit — station-keeping fuel likely depleted',
        urgency: 'critical',
        yearsRemaining: estimateRemainingYears(sat),
      });
      continue;
    }

    // Check 2: Expected EOL within window
    if (sat.expected_eol) {
      const eolDate = new Date(sat.expected_eol);
      if (eolDate <= windowEnd) {
        const yearsLeft = (eolDate.getTime() - now.getTime()) / (365.25 * 24 * 60 * 60 * 1000);
        results.push({
          satellite: sat,
          reason: `Expected EOL: ${sat.expected_eol}`,
          urgency: yearsLeft <= 1 ? 'critical' : yearsLeft <= 1.5 ? 'warning' : 'watch',
          yearsRemaining: Math.round(yearsLeft * 10) / 10,
        });
        continue;
      }
    }

    // Check 3: Expected inclined orbit transition within window
    if (sat.expected_inclined_date) {
      const inclinedDate = new Date(sat.expected_inclined_date);
      if (inclinedDate <= windowEnd) {
        const yearsLeft = (inclinedDate.getTime() - now.getTime()) / (365.25 * 24 * 60 * 60 * 1000);
        results.push({
          satellite: sat,
          reason: `Expected inclined orbit: ${sat.expected_inclined_date}`,
          urgency: yearsLeft <= 1 ? 'critical' : 'warning',
          yearsRemaining: Math.round(yearsLeft * 10) / 10,
        });
        continue;
      }
    }

    // Check 4: Past design life (potential unannounced EOL)
    if (sat.launch_date && sat.design_life_years) {
      const launchDate = new Date(sat.launch_date);
      const designEol = new Date(launchDate);
      designEol.setFullYear(designEol.getFullYear() + sat.design_life_years);

      if (designEol <= now) {
        const yearsOver = (now.getTime() - designEol.getTime()) / (365.25 * 24 * 60 * 60 * 1000);
        results.push({
          satellite: sat,
          reason: `${Math.round(yearsOver * 10) / 10} years past ${sat.design_life_years}-year design life`,
          urgency: yearsOver >= 3 ? 'critical' : yearsOver >= 1 ? 'warning' : 'watch',
          yearsRemaining: 0,
        });
      } else if (designEol <= windowEnd) {
        const yearsLeft = (designEol.getTime() - now.getTime()) / (365.25 * 24 * 60 * 60 * 1000);
        results.push({
          satellite: sat,
          reason: `Design life ends: ${designEol.toISOString().split('T')[0]}`,
          urgency: 'watch',
          yearsRemaining: Math.round(yearsLeft * 10) / 10,
        });
      }
    }
  }

  // Sort: critical first, then by years remaining
  results.sort((a, b) => {
    const urgencyOrder = { critical: 0, warning: 1, watch: 2 };
    const urgDiff = urgencyOrder[a.urgency] - urgencyOrder[b.urgency];
    if (urgDiff !== 0) return urgDiff;
    return (a.yearsRemaining ?? 99) - (b.yearsRemaining ?? 99);
  });

  return results;
}

function estimateRemainingYears(sat: Satellite): number | null {
  if (sat.expected_eol) {
    const eol = new Date(sat.expected_eol);
    const now = new Date();
    return Math.round(((eol.getTime() - now.getTime()) / (365.25 * 24 * 60 * 60 * 1000)) * 10) / 10;
  }
  // Inclined satellites typically operate 3-5 more years before graveyard
  if (sat.inclined_since) {
    const since = new Date(sat.inclined_since);
    const now = new Date();
    const yearsInclined = (now.getTime() - since.getTime()) / (365.25 * 24 * 60 * 60 * 1000);
    return Math.max(0, Math.round((5 - yearsInclined) * 10) / 10);
  }
  return null;
}
