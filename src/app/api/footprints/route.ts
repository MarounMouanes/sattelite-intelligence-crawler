/**
 * GET /api/footprints
 *
 * Fetch footprint data from the database.
 * Paginates internally to bypass Supabase's 1000-row default limit.
 *
 * Query params:
 *   ?satellite_ids=id1,id2,... — filter by satellite IDs (comma-separated)
 *   ?band=C|Ku|Ka — filter by band
 *   ?limit=5000
 */

import { NextRequest, NextResponse } from 'next/server';
import { createServerClient, isSupabaseConfigured } from '@/lib/supabase/client';

const PAGE_SIZE = 1000; // Supabase max rows per request

export async function GET(request: NextRequest) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ success: true, data: [] });
  }

  const supabase = createServerClient();
  const { searchParams } = new URL(request.url);

  const satelliteIds = searchParams.get('satellite_ids')?.split(',').filter(Boolean);
  const band = searchParams.get('band');
  const limit = parseInt(searchParams.get('limit') || '5000');

  try {
    const allData: any[] = [];
    let offset = 0;

    while (offset < limit) {
      const pageEnd = Math.min(offset + PAGE_SIZE, limit) - 1;

      let query = supabase
        .from('footprints')
        .select('id, satellite_id, band, beam_name, image_url, image_path, source_url, bounds, eirp_peak, coverage_regions');

      if (satelliteIds && satelliteIds.length > 0) {
        query = query.in('satellite_id', satelliteIds);
      }

      if (band) {
        query = query.eq('band', band);
      }

      query = query.range(offset, pageEnd);

      const { data, error } = await query;
      if (error) throw error;

      if (!data || data.length === 0) break; // No more rows

      allData.push(...data);

      // If we got fewer rows than PAGE_SIZE, we've reached the end
      if (data.length < PAGE_SIZE) break;

      offset += PAGE_SIZE;
    }

    return NextResponse.json({
      success: true,
      data: allData,
      count: allData.length,
    });
  } catch (error: any) {
    console.error('[API Footprints] Error:', error);
    return NextResponse.json(
      { success: false, error: error.message },
      { status: 500 }
    );
  }
}
