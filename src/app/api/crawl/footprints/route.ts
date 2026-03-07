/**
 * POST /api/crawl/footprints
 *
 * Stage 3: Download footprint images from SatBeams for filtered satellites.
 * Stores images in Supabase Storage.
 *
 * Query params:
 *   ?batch=0  — batch index
 *   ?size=3   — batch size (smaller because image downloads are slower)
 */

import { NextRequest, NextResponse } from 'next/server';
import { createServerClient } from '@/lib/supabase/client';
import { scrapeFootprints } from '@/lib/crawlers/satbeams';
import { delay } from '@/lib/crawlers/utils';

export const maxDuration = 300;

export async function POST(request: NextRequest) {
  const supabase = createServerClient();
  const { searchParams } = new URL(request.url);

  const batch = parseInt(searchParams.get('batch') || '0');
  const size = parseInt(searchParams.get('size') || '10');
  const scope = searchParams.get('scope') || 'filtered'; // 'all' or 'filtered'

  try {
    // Build query based on scope
    let query = supabase
      .from('satellites')
      .select('id, name, norad_id');

    if (scope !== 'all') {
      // Default: only EOL/inclined satellites
      const twoYearsFromNow = new Date();
      twoYearsFromNow.setFullYear(twoYearsFromNow.getFullYear() + 2);
      query = query.or(
        `is_inclined.eq.true,status.eq.inclined,expected_eol.lte.${twoYearsFromNow.toISOString().split('T')[0]}`
      );
    }

    const { data: satellites, error } = await query
      .order('name')
      .range(batch * size, (batch + 1) * size - 1);

    if (error) throw error;
    if (!satellites || satellites.length === 0) {
      return NextResponse.json({
        success: true,
        data: { processed: 0, batch, done: true },
      });
    }

    let totalFootprints = 0;

    for (const sat of satellites) {
      if (!sat.norad_id) continue;

      try {
        // Scrape footprint info from SatBeams
        const footprints = await scrapeFootprints(sat.norad_id, sat.name);

        if (footprints.length > 0) {
          // Delete old footprints for this satellite before inserting fresh data
          await supabase.from('footprints').delete().eq('satellite_id', sat.id);
        }

        for (const fp of footprints) {
          // Store footprint with tile URL pattern and metadata
          // The tile URL allows rendering high-res maps on-demand via Leaflet
          const tileUrl = fp.tileUrlPattern || `https://static.satbeams.com/tiles/${fp.beamId}/{z}/{x}/{y}.png`;

          await supabase.from('footprints').insert({
            satellite_id: sat.id,
            band: fp.band,
            beam_name: fp.beamName,
            image_url: tileUrl, // Store tile URL pattern instead of thumbnail
            image_path: fp.beamId, // Store beamId for tile lookups
            source: 'satbeams',
            source_url: fp.imageUrl, // Original thumbnail URL as reference
            bounds: fp.bounds,
            eirp_peak: fp.eirpPeak,
            coverage_regions: [],
          });

          totalFootprints++;
          await delay(100);
        }
        // Update satellite bands array from downloaded footprints
        if (footprints.length > 0) {
          const uniqueBands = [...new Set(footprints.map(fp => fp.band))].sort();
          await supabase
            .from('satellites')
            .update({ bands: uniqueBands })
            .eq('id', sat.id);
        }
      } catch (err: any) {
        console.error(`[Footprints] Error for ${sat.name}:`, err.message);
      }
    }

    const done = satellites.length < size;

    return NextResponse.json({
      success: true,
      data: {
        batch,
        processed: satellites.length,
        footprintsDownloaded: totalFootprints,
        done,
        nextBatch: done ? null : batch + 1,
      },
    });
  } catch (error: any) {
    console.error('[Crawl Footprints] Error:', error);
    return NextResponse.json(
      { success: false, error: error.message },
      { status: 500 }
    );
  }
}
