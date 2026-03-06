/**
 * POST /api/crawl/satellites
 *
 * Stage 1: Fetch the full list of GEO satellites from CelesTrak
 * and merge with SatSig data for enrichment.
 */

import { NextResponse } from 'next/server';
import { createServerClient } from '@/lib/supabase/client';
import { fetchGeoSatellites, fetchSatcatData, celestrakToSatellite } from '@/lib/crawlers/celestrak';
import { scrapeSatSigList, matchSatelliteName } from '@/lib/crawlers/satsig';
import { computeHealthScore, estimateEol } from '@/lib/crawlers/utils';

export const maxDuration = 300; // 5 minutes (Vercel Pro)

export async function POST() {
  const supabase = createServerClient();

  try {
    // Create a crawl job to track progress
    const { data: job } = await supabase
      .from('crawl_jobs')
      .insert({ job_type: 'satellites', status: 'running', started_at: new Date().toISOString() })
      .select()
      .single();

    const jobId = job?.id;

    // Step 1: Fetch from CelesTrak (API - fast)
    console.log('[Crawl] Fetching CelesTrak GEO data...');
    const geoData = await fetchGeoSatellites();
    console.log(`[Crawl] Got ${geoData.length} satellites from CelesTrak`);

    // Step 2: Fetch SATCAT data for launch dates (non-fatal if fails)
    console.log('[Crawl] Fetching SATCAT data...');
    let satcatData: any[] = [];
    try {
      satcatData = await fetchSatcatData();
    } catch (e) {
      console.warn('[Crawl] SATCAT fetch failed, continuing without it');
    }
    const satcatMap = new Map(satcatData.map((s: any) => [s.NORAD_CAT_ID, s]));

    // Step 3: Scrape SatSig for additional enrichment (non-fatal if fails)
    console.log('[Crawl] Scraping SatSig...');
    let satsigData: Awaited<ReturnType<typeof scrapeSatSigList>> = [];
    try {
      satsigData = await scrapeSatSigList();
    } catch (e) {
      console.warn('[Crawl] SatSig scrape failed, continuing without it');
    }
    console.log(`[Crawl] Got ${satsigData.length} entries from SatSig`);

    // Step 4: Merge all data sources
    const satellites = geoData.map((gp) => {
      const base = celestrakToSatellite(gp);

      // Enrich from SATCAT
      const satcat = satcatMap.get(gp.NORAD_CAT_ID) as any;
      if (satcat) {
        base.launch_date = satcat.LAUNCH_DATE || base.launch_date;
        base.country = satcat.COUNTRY_CODE || base.country;
        base.operator = satcat.OWNER || base.operator;
      }

      // Enrich from SatSig
      const satsigMatch = satsigData.find((s) => matchSatelliteName(gp.OBJECT_NAME, s.name));
      if (satsigMatch) {
        base.operator = base.operator || satsigMatch.operator;
        base.launch_date = base.launch_date || satsigMatch.launchDate;
        base.is_inclined = base.is_inclined || satsigMatch.isInclined;
        base.status = base.is_inclined ? 'inclined' : base.status;
        if (satsigMatch.bands.length > 0) {
          base.bands = [...new Set([...base.bands, ...satsigMatch.bands])];
        }
      }

      // Estimate EOL if we have launch date (typical GEO design life: 15 years)
      if (!base.expected_eol && base.launch_date) {
        base.expected_eol = estimateEol(base.launch_date, base.design_life_years || 15);
        base.design_life_years = base.design_life_years || 15;
        base.eol_confidence = 'low';
      }

      // Compute health score
      base.health_score = computeHealthScore(base as any);

      return base;
    });

    // Step 5: Bulk upsert into database (single operation instead of 500+ individual queries)
    const now = new Date().toISOString();
    const records = satellites.map((sat) => ({
      ...sat,
      last_crawled_at: now,
      updated_at: now,
    }));

    // Upsert in batches of 100 to avoid payload limits
    let totalUpserted = 0;
    for (let i = 0; i < records.length; i += 100) {
      const batch = records.slice(i, i + 100);
      const { error: upsertError } = await supabase
        .from('satellites')
        .upsert(batch, { onConflict: 'norad_id', ignoreDuplicates: false });

      if (upsertError) {
        console.error(`[Crawl] Batch upsert error at ${i}:`, upsertError.message);
      } else {
        totalUpserted += batch.length;
      }
    }

    // Update crawl job
    if (jobId) {
      await supabase
        .from('crawl_jobs')
        .update({
          status: 'completed',
          progress: 100,
          total_items: satellites.length,
          processed_items: satellites.length,
          completed_at: new Date().toISOString(),
        })
        .eq('id', jobId);
    }

    return NextResponse.json({
      success: true,
      data: {
        total: satellites.length,
        upserted: totalUpserted,
        sources: {
          celestrak: geoData.length,
          satcat: satcatData.length,
          satsig: satsigData.length,
        },
      },
    });
  } catch (error: any) {
    console.error('[Crawl Satellites] Error:', error);
    return NextResponse.json(
      { success: false, error: error.message },
      { status: 500 }
    );
  }
}
