/**
 * POST /api/enrich/bounds
 *
 * Fetches bounds metadata from SatBeams tile server for footprints
 * that don't have bounds data yet. This is a separate enrichment pass
 * that can run independently of the main crawl.
 *
 * Query params:
 *   ?batch=0    — batch index (0-based)
 *   ?size=50    — how many footprints to process per batch
 */

import { NextRequest, NextResponse } from 'next/server';
import { createServerClient } from '@/lib/supabase/client';
import { fetchWithRetry, delay } from '@/lib/crawlers/utils';

export const maxDuration = 300;

export async function POST(request: NextRequest) {
  const supabase = createServerClient();
  const { searchParams } = new URL(request.url);

  const batch = parseInt(searchParams.get('batch') || '0');
  const size = parseInt(searchParams.get('size') || '50');

  try {
    // Fetch footprints that have no bounds data and have a valid image_path (beamId)
    const { data: footprints, error } = await supabase
      .from('footprints')
      .select('id, image_path, beam_name, band')
      .is('bounds', null)
      .not('image_path', 'is', null)
      .order('id')
      .range(batch * size, (batch + 1) * size - 1);

    if (error) throw error;
    if (!footprints || footprints.length === 0) {
      return NextResponse.json({
        success: true,
        data: { batch, processed: 0, updated: 0, done: true },
      });
    }

    let updated = 0;
    let failed = 0;

    for (const fp of footprints) {
      const beamId = fp.image_path;
      if (!beamId) continue;

      try {
        // Fetch metadata from SatBeams tile server
        const metaRes = await fetchWithRetry(
          `https://static.satbeams.com/tiles84/${beamId}/metadata.json`
        );

        if (metaRes.ok) {
          const meta = await metaRes.json();

          const updateData: any = {};

          // Extract bounds
          if (meta.bounds && Array.isArray(meta.bounds) && meta.bounds.length === 4) {
            updateData.bounds = {
              west: meta.bounds[0],
              south: meta.bounds[1],
              east: meta.bounds[2],
              north: meta.bounds[3],
            };
          }

          // Extract EIRP peak
          if (meta.maxSignalLevel) {
            updateData.eirp_peak = parseFloat(meta.maxSignalLevel);
          }

          if (Object.keys(updateData).length > 0) {
            await supabase.from('footprints').update(updateData).eq('id', fp.id);
            updated++;
          }
        } else {
          failed++;
        }
      } catch {
        failed++;
      }

      // Small delay to avoid rate limiting
      await delay(100);
    }

    const done = footprints.length < size;

    return NextResponse.json({
      success: true,
      data: {
        batch,
        processed: footprints.length,
        updated,
        failed,
        done,
        nextBatch: done ? null : batch + 1,
      },
    });
  } catch (error: any) {
    console.error('[Enrich Bounds] Error:', error);
    return NextResponse.json(
      { success: false, error: error.message },
      { status: 500 }
    );
  }
}
