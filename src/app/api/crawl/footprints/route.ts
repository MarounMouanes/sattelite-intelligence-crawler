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
import { scrapeFootprints, downloadFootprintImage } from '@/lib/crawlers/satbeams';
import { delay } from '@/lib/crawlers/utils';

export const maxDuration = 300;

export async function POST(request: NextRequest) {
  const supabase = createServerClient();
  const { searchParams } = new URL(request.url);

  const batch = parseInt(searchParams.get('batch') || '0');
  const size = parseInt(searchParams.get('size') || '10');

  try {
    // Get filtered satellites (approaching EOL / inclined)
    const twoYearsFromNow = new Date();
    twoYearsFromNow.setFullYear(twoYearsFromNow.getFullYear() + 2);

    const { data: satellites, error } = await supabase
      .from('satellites')
      .select('id, name, norad_id')
      .or(
        `is_inclined.eq.true,status.eq.inclined,expected_eol.lte.${twoYearsFromNow.toISOString().split('T')[0]}`
      )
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

        for (const fp of footprints) {
          // Download the image
          const imageBuffer = await downloadFootprintImage(fp.imageUrl);
          if (!imageBuffer) continue;

          // Upload to Supabase Storage
          const safeName = sat.name.replace(/[^a-zA-Z0-9-]/g, '_');
          const fileName = `${safeName}/${fp.band}_${fp.beamName.replace(/[^a-zA-Z0-9-]/g, '_')}.png`;

          const { error: uploadError } = await supabase.storage
            .from('footprints')
            .upload(fileName, imageBuffer, {
              contentType: 'image/png',
              upsert: true,
            });

          if (uploadError) {
            console.error(`[Footprints] Upload error for ${fileName}:`, uploadError.message);
            continue;
          }

          // Get public URL
          const { data: urlData } = supabase.storage
            .from('footprints')
            .getPublicUrl(fileName);

          // Store metadata in DB
          await supabase.from('footprints').insert({
            satellite_id: sat.id,
            band: fp.band,
            beam_name: fp.beamName,
            image_url: urlData.publicUrl,
            image_path: fileName,
            source: 'satbeams',
            source_url: fp.imageUrl,
            coverage_regions: [],
          });

          totalFootprints++;
          await delay(200);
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
