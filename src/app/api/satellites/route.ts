/**
 * GET /api/satellites
 *
 * Fetch satellites from the database with optional filtering.
 *
 * Query params:
 *   ?status=active|inclined|decommissioned
 *   ?eol=true — only satellites approaching EOL (2 years)
 *   ?search=text — search by name or operator
 *   ?sort=name|eol|health|position
 *   ?order=asc|desc
 *   ?limit=50
 *   ?offset=0
 */

import { NextRequest, NextResponse } from 'next/server';
import { createServerClient, isSupabaseConfigured } from '@/lib/supabase/client';

export async function GET(request: NextRequest) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ success: true, data: [], total: 0, limit: 0, offset: 0 });
  }

  const supabase = createServerClient();
  const { searchParams } = new URL(request.url);

  const status = searchParams.get('status');
  const eolFilter = searchParams.get('eol') === 'true';
  const search = searchParams.get('search');
  const sort = searchParams.get('sort') || 'name';
  const order = searchParams.get('order') || 'asc';
  const limit = parseInt(searchParams.get('limit') || '100');
  const offset = parseInt(searchParams.get('offset') || '0');

  try {
    let query = supabase
      .from('satellites')
      .select('*, customers(count), footprints(count)', { count: 'exact' });

    // Apply filters
    if (status) {
      query = query.eq('status', status);
    }

    if (eolFilter) {
      const twoYearsFromNow = new Date();
      twoYearsFromNow.setFullYear(twoYearsFromNow.getFullYear() + 2);
      query = query.or(
        `is_inclined.eq.true,status.eq.inclined,expected_eol.lte.${twoYearsFromNow.toISOString().split('T')[0]}`
      );
    }

    if (search) {
      query = query.or(`name.ilike.%${search}%,operator.ilike.%${search}%`);
    }

    // Apply sorting
    const sortColumn = {
      name: 'name',
      eol: 'expected_eol',
      health: 'health_score',
      position: 'orbital_position',
      launch: 'launch_date',
      status: 'status',
    }[sort] || 'name';

    query = query.order(sortColumn, { ascending: order === 'asc', nullsFirst: false });
    query = query.range(offset, offset + limit - 1);

    const { data: satellites, error, count } = await query;
    if (error) throw error;

    return NextResponse.json({
      success: true,
      data: satellites,
      total: count,
      limit,
      offset,
    });
  } catch (error: any) {
    console.error('[API Satellites] Error:', error);
    return NextResponse.json(
      { success: false, error: error.message },
      { status: 500 }
    );
  }
}
