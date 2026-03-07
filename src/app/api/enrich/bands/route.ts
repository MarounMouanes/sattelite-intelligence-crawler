/**
 * POST /api/enrich/bands
 *
 * Enriches satellite records with band information from their footprints.
 * Sets the `bands` array on each satellite based on distinct bands found
 * in its associated footprints.
 */

import { NextRequest, NextResponse } from 'next/server';
import { createServerClient, isSupabaseConfigured } from '@/lib/supabase/client';

export async function POST(request: NextRequest) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ success: false, error: 'Supabase not configured' });
  }

  const supabase = createServerClient();

  try {
    // Get all footprints grouped by satellite_id and band
    const { data: footprints, error: fpError } = await supabase
      .from('footprints')
      .select('satellite_id, band');

    if (fpError) throw fpError;

    // Build a map of satellite_id -> unique bands
    const bandsBySat: Record<string, Set<string>> = {};
    for (const fp of footprints || []) {
      if (!fp.band) continue;
      if (!bandsBySat[fp.satellite_id]) bandsBySat[fp.satellite_id] = new Set();
      bandsBySat[fp.satellite_id].add(fp.band);
    }

    let updated = 0;
    const entries = Object.entries(bandsBySat);

    for (const [satId, bandsSet] of entries) {
      const bands = Array.from(bandsSet).sort();
      const { error: updateError } = await supabase
        .from('satellites')
        .update({ bands })
        .eq('id', satId);

      if (updateError) {
        console.error(`[Enrich Bands] Failed to update ${satId}:`, updateError.message);
      } else {
        updated++;
      }
    }

    return NextResponse.json({
      success: true,
      data: {
        satellitesWithFootprints: entries.length,
        updated,
      },
    });
  } catch (error: any) {
    console.error('[Enrich Bands] Error:', error);
    return NextResponse.json(
      { success: false, error: error.message },
      { status: 500 }
    );
  }
}
