/**
 * POST /api/crawl/customers
 *
 * Stage 2: Crawl LyngSat to find TV channels/broadcasters for each satellite.
 * Processes satellites in batches to respect Vercel timeout limits.
 *
 * Query params:
 *   ?batch=0  — batch index (default: 0)
 *   ?size=5   — batch size (default: 5)
 *   ?filtered=true — only process EOL-filtered satellites (default: true)
 */

import { NextRequest, NextResponse } from 'next/server';
import { createServerClient } from '@/lib/supabase/client';
import { scrapeChannels } from '@/lib/crawlers/lyngsat';
import { delay } from '@/lib/crawlers/utils';

export const maxDuration = 300;

export async function POST(request: NextRequest) {
  const supabase = createServerClient();
  const { searchParams } = new URL(request.url);

  const batch = parseInt(searchParams.get('batch') || '0');
  const size = parseInt(searchParams.get('size') || '20');
  const filteredOnly = searchParams.get('filtered') !== 'false';

  try {
    // Get satellites to process
    let query = supabase.from('satellites').select('id, name, norad_id, status, is_inclined, expected_eol');

    if (filteredOnly) {
      // Only process satellites approaching EOL or inclined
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

    // Get total count for progress tracking
    let countQuery = supabase.from('satellites').select('id', { count: 'exact', head: true });
    if (filteredOnly) {
      const twoYearsFromNow = new Date();
      twoYearsFromNow.setFullYear(twoYearsFromNow.getFullYear() + 2);
      countQuery = countQuery.or(
        `is_inclined.eq.true,status.eq.inclined,expected_eol.lte.${twoYearsFromNow.toISOString().split('T')[0]}`
      );
    }
    const { count: totalCount } = await countQuery;

    let totalCustomers = 0;

    for (const sat of satellites) {
      try {
        const channels = await scrapeChannels(sat.name);

        if (channels.length > 0) {
          // Delete old customers for this satellite
          await supabase.from('customers').delete().eq('satellite_id', sat.id);

          // Insert new customers
          const customerRecords = channels.map((ch) => ({
            satellite_id: sat.id,
            name: ch.channelName,
            type: 'broadcaster' as const,
            service_type: 'TV',
            frequency_mhz: ch.frequency ? parseFloat(ch.frequency) : null,
            polarization: ch.polarization || null,
            source: 'lyngsat',
            last_verified_at: new Date().toISOString(),
          }));

          await supabase.from('customers').insert(customerRecords);
          totalCustomers += channels.length;
        }

        await delay(300); // Brief delay between satellites
      } catch (err: any) {
        console.error(`[Crawl Customers] Error for ${sat.name}:`, err.message);
      }
    }

    const processed = (batch + 1) * size;
    const done = !satellites || satellites.length < size;

    return NextResponse.json({
      success: true,
      data: {
        batch,
        processed: satellites.length,
        customersFound: totalCustomers,
        done,
        progress: totalCount ? Math.min(100, Math.round((processed / totalCount) * 100)) : 100,
        nextBatch: done ? null : batch + 1,
      },
    });
  } catch (error: any) {
    console.error('[Crawl Customers] Error:', error);
    return NextResponse.json(
      { success: false, error: error.message },
      { status: 500 }
    );
  }
}
