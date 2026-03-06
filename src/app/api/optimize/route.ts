/**
 * POST /api/optimize
 *
 * Run the ground station optimizer on the current footprint data.
 *
 * Body (optional):
 *   { resolution: 2 } — grid resolution in degrees (default: 2)
 */

import { NextRequest, NextResponse } from 'next/server';
import { createServerClient } from '@/lib/supabase/client';
import { optimizeGroundStations } from '@/lib/analysis/ground-station';

export const maxDuration = 60;

export async function POST(request: NextRequest) {
  const supabase = createServerClient();

  try {
    const body = await request.json().catch(() => ({}));
    const resolution = body.resolution || 2;

    // Get all footprints with satellite names
    const { data: footprints, error } = await supabase
      .from('footprints')
      .select('*, satellites(name)')
      .not('bounds', 'is', null);

    if (error) throw error;
    if (!footprints || footprints.length === 0) {
      return NextResponse.json({
        success: false,
        error: 'No footprint data with bounds available. Run the footprint crawler first.',
      });
    }

    // Add satellite names
    const enrichedFootprints = footprints.map((fp: any) => ({
      ...fp,
      satellite_name: fp.satellites?.name || 'Unknown',
    }));

    // Run optimization
    const stations = optimizeGroundStations(enrichedFootprints, resolution);

    // Save results
    const { data: result } = await supabase
      .from('optimization_results')
      .insert({
        filter_params: { resolution },
        locations: stations,
        total_satellites_covered: stations.reduce((sum, s) => sum + s.satellite_count, 0),
        total_locations: stations.length,
        algorithm: 'greedy_set_cover',
      })
      .select()
      .single();

    return NextResponse.json({
      success: true,
      data: {
        stations,
        totalStations: stations.length,
        totalSatellitesCovered: new Set(stations.flatMap((s) => s.satellites_visible)).size,
        resultId: result?.id,
      },
    });
  } catch (error: any) {
    console.error('[Optimize] Error:', error);
    return NextResponse.json(
      { success: false, error: error.message },
      { status: 500 }
    );
  }
}
