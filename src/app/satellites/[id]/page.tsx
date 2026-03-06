import { createServerClient, isSupabaseConfigured } from '@/lib/supabase/client';
import { notFound, redirect } from 'next/navigation';

export const dynamic = 'force-dynamic';

export default async function SatelliteDetailPage({
  params,
}: {
  params: { id: string };
}) {
  if (!isSupabaseConfigured()) redirect('/');
  const supabase = createServerClient();

  const { data: satellite } = await supabase
    .from('satellites')
    .select('*')
    .eq('id', params.id)
    .single();

  if (!satellite) notFound();

  const { data: customers } = await supabase
    .from('customers')
    .select('*')
    .eq('satellite_id', params.id)
    .order('name');

  const { data: footprints } = await supabase
    .from('footprints')
    .select('*')
    .eq('satellite_id', params.id);

  const { data: signals } = await supabase
    .from('eol_signals')
    .select('*')
    .eq('satellite_id', params.id)
    .order('created_at', { ascending: false });

  return (
    <div>
      {/* Header */}
      <div className="mb-6 flex items-start justify-between">
        <div>
          <div className="flex items-center gap-3">
            <a href="/satellites" className="text-slate-400 hover:text-white">
              ← Back
            </a>
          </div>
          <h1 className="text-2xl font-bold text-white mt-2">{satellite.name}</h1>
          <p className="text-sm text-slate-400 mt-1">
            {satellite.operator || 'Unknown Operator'} · {satellite.orbital_position_text || 'Unknown Position'}
          </p>
        </div>
        <div className="flex gap-2">
          <span
            className={`badge text-sm ${
              satellite.is_inclined ? 'badge-inclined' :
              satellite.status === 'active' ? 'badge-active' : 'badge-critical'
            }`}
          >
            {satellite.is_inclined ? 'Inclined Orbit' : satellite.status}
          </span>
          {satellite.health_score !== null && (
            <span
              className={`badge text-sm ${
                satellite.health_score >= 70 ? 'bg-emerald-500/20 text-emerald-400' :
                satellite.health_score >= 40 ? 'bg-amber-500/20 text-amber-400' :
                'bg-red-500/20 text-red-400'
              }`}
            >
              Health: {satellite.health_score}
            </span>
          )}
        </div>
      </div>

      {/* Info Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 mb-8">
        <InfoCard label="NORAD ID" value={satellite.norad_id?.toString()} />
        <InfoCard label="Launch Date" value={satellite.launch_date} />
        <InfoCard label="In Service" value={satellite.in_service_date} />
        <InfoCard label="Expected EOL" value={satellite.expected_eol} highlight={true} />
        <InfoCard label="Design Life" value={satellite.design_life_years ? `${satellite.design_life_years} years` : null} />
        <InfoCard label="Bands" value={(satellite.bands || []).join(', ')} />
        <InfoCard label="Country" value={satellite.country} />
        <InfoCard label="EOL Confidence" value={satellite.eol_confidence} />
        <InfoCard label="Last Crawled" value={satellite.last_crawled_at ? new Date(satellite.last_crawled_at).toLocaleDateString() : null} />
      </div>

      {satellite.notes && (
        <div className="card mb-8">
          <h3 className="text-sm font-medium text-slate-400 mb-2">Notes</h3>
          <p className="text-sm text-slate-300">{satellite.notes}</p>
        </div>
      )}

      {/* Customers */}
      <div className="card mb-8">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-lg font-semibold text-white">
            Customers / Broadcasters ({customers?.length || 0})
          </h2>
          {customers && customers.length > 0 && (
            <a
              href={`/api/export?format=csv&type=customers&eol=false`}
              className="text-sm text-blue-400 hover:text-blue-300"
            >
              Export CSV
            </a>
          )}
        </div>

        {!customers || customers.length === 0 ? (
          <p className="text-slate-500 text-sm py-4">
            No customer data yet. Run the customer crawler to populate.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Customer</th>
                  <th>Type</th>
                  <th>Service</th>
                  <th>Frequency</th>
                  <th>Polarization</th>
                  <th>Source</th>
                </tr>
              </thead>
              <tbody>
                {customers.map((c) => (
                  <tr key={c.id}>
                    <td className="font-medium text-white">{c.name}</td>
                    <td className="text-slate-400">{c.type || '—'}</td>
                    <td className="text-slate-400">{c.service_type || '—'}</td>
                    <td className="text-slate-300 font-mono text-xs">
                      {c.frequency_mhz ? `${c.frequency_mhz} MHz` : '—'}
                    </td>
                    <td className="text-slate-400">{c.polarization || '—'}</td>
                    <td className="text-slate-500 text-xs">{c.source || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Footprints */}
      <div className="card mb-8">
        <h2 className="text-lg font-semibold text-white mb-4">
          Footprint Maps ({footprints?.length || 0})
        </h2>

        {!footprints || footprints.length === 0 ? (
          <p className="text-slate-500 text-sm py-4">
            No footprint data yet. Run the footprint crawler to download coverage maps.
          </p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {footprints.map((fp) => (
              <div key={fp.id} className="border border-slate-700 rounded-lg overflow-hidden">
                <div className="p-3 bg-slate-800/50">
                  <p className="text-sm font-medium text-white">{fp.beam_name || 'Coverage'}</p>
                  <p className="text-xs text-slate-400">Band: {fp.band}</p>
                </div>
                {fp.image_url && (
                  <img
                    src={fp.image_url}
                    alt={`${satellite.name} ${fp.band} footprint`}
                    className="w-full h-auto"
                    loading="lazy"
                  />
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* EOL Signals */}
      {signals && signals.length > 0 && (
        <div className="card">
          <h2 className="text-lg font-semibold text-white mb-4">
            EOL Intelligence Signals ({signals.length})
          </h2>
          <div className="space-y-3">
            {signals.map((sig) => (
              <div key={sig.id} className="flex gap-3 p-3 rounded-lg bg-slate-800/50">
                <div className={`w-2 h-2 rounded-full mt-2 flex-shrink-0 ${
                  sig.confidence === 'high' ? 'bg-red-400' :
                  sig.confidence === 'medium' ? 'bg-amber-400' : 'bg-slate-400'
                }`} />
                <div>
                  <p className="text-sm text-white">{sig.summary}</p>
                  <p className="text-xs text-slate-500 mt-1">
                    {sig.source_name} · {sig.signal_type} · {sig.confidence} confidence
                    {sig.source_url && (
                      <a href={sig.source_url} target="_blank" rel="noopener noreferrer" className="text-blue-400 ml-2 hover:underline">
                        Source →
                      </a>
                    )}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function InfoCard({ label, value, highlight }: { label: string; value: string | null | undefined; highlight?: boolean }) {
  return (
    <div className="rounded-lg border border-slate-700 bg-slate-800/50 p-3">
      <p className="text-xs font-medium uppercase text-slate-500">{label}</p>
      <p className={`text-sm mt-1 ${highlight && value ? 'text-amber-400 font-semibold' : 'text-white'}`}>
        {value || '—'}
      </p>
    </div>
  );
}
