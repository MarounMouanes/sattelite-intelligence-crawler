import { NextRequest, NextResponse } from 'next/server';
import { createServerClient, isSupabaseConfigured } from '@/lib/supabase/client';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ error: 'Supabase not configured' });
  }

  const supabase = createServerClient();
  const { searchParams } = new URL(request.url);
  const mode = searchParams.get('mode') || 'overview';

  if (mode === 'cleanup') {
    // Delete garbage "Home" footprints (old crawl logo entries)
    const { data: deleted, error, count } = await supabase
      .from('footprints')
      .delete()
      .eq('beam_name', 'Home')
      .select('id', { count: 'exact' });

    // Count remaining
    const { count: remaining } = await supabase
      .from('footprints')
      .select('id', { count: 'exact' })
      .limit(0);

    return NextResponse.json({
      deletedCount: deleted?.length || 0,
      error,
      remainingFootprints: remaining,
    });
  }

  if (mode === 'customers') {
    const { data: customers } = await supabase
      .from('customers')
      .select('id, name, satellite_id, frequency_mhz, polarization')
      .order('name')
      .limit(5000);

    const suspicious: string[] = [];
    const good: string[] = [];
    for (const c of customers || []) {
      const name = c.name;
      const lower = name.toLowerCase().trim();
      const isGarbage =
        name.length > 60 || name.trim().length < 2 ||
        /adsbygoogle|window\.|push\(|document\.|function\(/i.test(name) ||
        /^DVB-S/i.test(name) || /lyngsat/i.test(name) ||
        /^\d[\d\s./-]+$/.test(name) || /^\d{4,5}\s*[HhVvLlRr]/.test(name) ||
        /^MPEG-/i.test(name) || /news at /i.test(name) ||
        /^\d*[A-Z]*PSK$/i.test(name.trim()) || /^\d+\s+\d+\/\d+$/.test(name) ||
        /\d{4,}\/\d/.test(name) ||
        lower === 'advertisements' || lower === 'advertisement' ||
        ['frequency', 'beam', 'access', 'system', 'encryption', 'source',
         'updated', 'logo', 'vpid', 'audio', 'onid', 'compression', 'format',
         'eirp', 'sr', 'fec', 'sid', 'provider name', 'channel name'
        ].includes(lower.replace(/:$/, ''));
      if (isGarbage) suspicious.push(name);
      else good.push(name);
    }

    return NextResponse.json({
      total: (customers || []).length,
      goodCount: good.length,
      suspiciousCount: suspicious.length,
      suspiciousNames: suspicious.slice(0, 50),
      sampleGood: good.slice(0, 50),
    });
  }

  if (mode === 'footprints') {
    const { count: realCount } = await supabase
      .from('footprints')
      .select('id', { count: 'exact' })
      .neq('beam_name', 'Home')
      .limit(0);

    const { count: garbageCount } = await supabase
      .from('footprints')
      .select('id', { count: 'exact' })
      .eq('beam_name', 'Home')
      .limit(0);

    const { data: realSamples } = await supabase
      .from('footprints')
      .select('band, beam_name, source_url')
      .neq('beam_name', 'Home')
      .limit(20);

    return NextResponse.json({
      totalFootprints: (realCount || 0) + (garbageCount || 0),
      realFootprints: realCount,
      garbageHomeEntries: garbageCount,
      realSamples: realSamples?.map(f => ({
        band: f.band,
        beam: f.beam_name,
        sourceUrl: f.source_url,
      })),
    });
  }

  // Default overview
  const [custCount, fpCount, satCount] = await Promise.all([
    supabase.from('customers').select('id', { count: 'exact' }).limit(0),
    supabase.from('footprints').select('id', { count: 'exact' }).limit(0),
    supabase.from('satellites').select('id', { count: 'exact' }).limit(0),
  ]);

  return NextResponse.json({
    satellites: satCount.count,
    customers: custCount.count,
    footprints: fpCount.count,
  });
}
