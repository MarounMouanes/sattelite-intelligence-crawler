/**
 * GET /api/analytics
 *
 * Returns aggregated analytics for the dashboard:
 * - EOL timeline (satellites per year)
 * - Operator breakdown (top operators by satellite count)
 * - Health distribution
 * - Data coverage stats
 */

import { NextResponse } from 'next/server';
import { createServerClient, isSupabaseConfigured } from '@/lib/supabase/client';

export const dynamic = 'force-dynamic';

export async function GET() {
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ success: true, data: null });
  }

  const supabase = createServerClient();

  try {
    // Fetch all satellites with relation counts
    const { data: satellites, error } = await supabase
      .from('satellites')
      .select('id, name, operator, expected_eol, health_score, status, is_inclined, bands, customers(count), footprints(count)')
      .order('expected_eol', { ascending: true });

    if (error) throw error;

    const sats = satellites || [];
    const currentYear = new Date().getFullYear();

    // --- EOL Timeline ---
    const eolByYear: Record<string, { total: number; inclined: number }> = {};
    for (const s of sats) {
      if (!s.expected_eol) continue;
      const year = s.expected_eol.substring(0, 4);
      const y = parseInt(year);
      // Only show future-relevant range (past 2 years to 15 years out)
      if (y < currentYear - 2 || y > currentYear + 15) continue;
      if (!eolByYear[year]) eolByYear[year] = { total: 0, inclined: 0 };
      eolByYear[year].total++;
      if (s.is_inclined || s.status === 'inclined') eolByYear[year].inclined++;
    }

    // Fill gaps
    const eolTimeline = [];
    for (let y = currentYear - 2; y <= currentYear + 15; y++) {
      const key = String(y);
      eolTimeline.push({
        year: key,
        total: eolByYear[key]?.total || 0,
        inclined: eolByYear[key]?.inclined || 0,
        isPast: y < currentYear,
      });
    }

    // --- Operator Breakdown ---
    const operatorMap: Record<string, { total: number; inclined: number; customers: number }> = {};
    for (const s of sats) {
      const op = s.operator || 'Unknown';
      if (!operatorMap[op]) operatorMap[op] = { total: 0, inclined: 0, customers: 0 };
      operatorMap[op].total++;
      if (s.is_inclined || s.status === 'inclined') operatorMap[op].inclined++;
      operatorMap[op].customers += s.customers?.[0]?.count || 0;
    }
    const topOperators = Object.entries(operatorMap)
      .sort((a, b) => b[1].total - a[1].total)
      .slice(0, 12)
      .map(([name, data]) => ({ name, ...data }));

    // --- Health Distribution ---
    const healthBuckets = { critical: 0, warning: 0, watch: 0, healthy: 0 };
    for (const s of sats) {
      const h = s.health_score ?? 50;
      if (h <= 25) healthBuckets.critical++;
      else if (h <= 50) healthBuckets.warning++;
      else if (h <= 75) healthBuckets.watch++;
      else healthBuckets.healthy++;
    }

    // --- Data Coverage ---
    let withCustomers = 0;
    let withFootprints = 0;
    let totalCustomers = 0;
    let totalFootprints = 0;
    for (const s of sats) {
      const cc = s.customers?.[0]?.count || 0;
      const fc = s.footprints?.[0]?.count || 0;
      if (cc > 0) withCustomers++;
      if (fc > 0) withFootprints++;
      totalCustomers += cc;
      totalFootprints += fc;
    }

    // --- Upcoming EOL (next 2 years, sorted) ---
    const twoYearsOut = new Date();
    twoYearsOut.setFullYear(twoYearsOut.getFullYear() + 2);
    const upcomingEol = sats
      .filter(s => {
        if (!s.expected_eol) return false;
        const eolDate = new Date(s.expected_eol);
        return eolDate <= twoYearsOut;
      })
      .map(s => ({
        id: s.id,
        name: s.name,
        operator: s.operator,
        expected_eol: s.expected_eol,
        health_score: s.health_score,
        is_inclined: s.is_inclined || s.status === 'inclined',
        customer_count: s.customers?.[0]?.count || 0,
      }))
      .slice(0, 20);

    return NextResponse.json({
      success: true,
      data: {
        eolTimeline,
        topOperators,
        healthDistribution: healthBuckets,
        coverage: {
          totalSatellites: sats.length,
          withCustomers,
          withFootprints,
          totalCustomers,
          totalFootprints,
        },
        upcomingEol,
      },
    });
  } catch (error: any) {
    console.error('[Analytics] Error:', error);
    return NextResponse.json(
      { success: false, error: error.message },
      { status: 500 }
    );
  }
}
