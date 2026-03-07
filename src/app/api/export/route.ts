/**
 * GET /api/export
 *
 * Export data as CSV or Excel.
 *
 * Query params:
 *   ?format=csv|excel
 *   ?type=satellites|customers|all
 *   ?eol=true — only EOL-filtered satellites
 */

import { NextRequest, NextResponse } from 'next/server';
import { createServerClient } from '@/lib/supabase/client';
import { satellitesToCsv, customersToCsv, toExcelBuffer } from '@/lib/export';

export async function GET(request: NextRequest) {
  const supabase = createServerClient();
  const { searchParams } = new URL(request.url);

  const format = searchParams.get('format') || 'csv';
  const type = searchParams.get('type') || 'satellites';
  const eolOnly = searchParams.get('eol') === 'true';

  try {
    // Fetch satellites
    let satQuery = supabase.from('satellites').select('*').order('name');
    if (eolOnly) {
      const twoYearsFromNow = new Date();
      twoYearsFromNow.setFullYear(twoYearsFromNow.getFullYear() + 2);
      satQuery = satQuery.or(
        `is_inclined.eq.true,status.eq.inclined,expected_eol.lte.${twoYearsFromNow.toISOString().split('T')[0]}`
      );
    }
    const { data: satellites } = await satQuery;

    if (!satellites) throw new Error('No satellite data found');

    // Fetch customers if needed
    let customers: any[] = [];
    if (type === 'customers' || type === 'all') {
      const satIds = satellites.map((s) => s.id);
      const { data } = await supabase
        .from('customers')
        .select('*, satellites(name)')
        .in('satellite_id', satIds);

      customers = (data || []).map((c: any) => ({
        ...c,
        satellite_name: c.satellites?.name,
      }));
    }

    // Fetch optimization results if available
    const { data: optResults } = await supabase
      .from('optimization_results')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(1);

    const groundStations = optResults?.[0]?.locations || [];

    // Generate export
    if (format === 'excel') {
      const buffer = toExcelBuffer(satellites, customers, groundStations);
      return new NextResponse(new Uint8Array(buffer), {
        headers: {
          'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          'Content-Disposition': `attachment; filename="satellite-intel-${new Date().toISOString().split('T')[0]}.xlsx"`,
        },
      });
    }

    // CSV
    let csv: string;
    if (type === 'customers') {
      csv = customersToCsv(customers);
    } else {
      csv = satellitesToCsv(satellites);
    }

    return new NextResponse(csv, {
      headers: {
        'Content-Type': 'text/csv',
        'Content-Disposition': `attachment; filename="${type}-${new Date().toISOString().split('T')[0]}.csv"`,
      },
    });
  } catch (error: any) {
    console.error('[Export] Error:', error);
    return NextResponse.json(
      { success: false, error: error.message },
      { status: 500 }
    );
  }
}
