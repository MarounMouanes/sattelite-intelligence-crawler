import { createServerClient, isSupabaseConfigured } from '@/lib/supabase/client';
import AnalyticsDashboard from '@/components/AnalyticsDashboard';
import { Satellite, AlertTriangle, Radio, Tv } from 'lucide-react';

export const dynamic = 'force-dynamic';

async function getStats() {
  if (!isSupabaseConfigured()) {
    return {
      totalSatellites: 0,
      inclinedOrbit: 0,
      approachingEol: 0,
      totalCustomers: 0,
      lastCrawl: null,
    };
  }

  const supabase = createServerClient();

  const twoYearsFromNow = new Date();
  twoYearsFromNow.setFullYear(twoYearsFromNow.getFullYear() + 2);

  const [
    { count: totalSats },
    { count: inclinedSats },
    { count: totalCustomers },
    { count: eolSats },
    { data: lastJob },
  ] = await Promise.all([
    supabase.from('satellites').select('id', { count: 'exact' }).limit(0),
    supabase.from('satellites').select('id', { count: 'exact' }).or('is_inclined.eq.true,status.eq.inclined').limit(0),
    supabase.from('customers').select('id', { count: 'exact' }).limit(0),
    supabase
      .from('satellites')
      .select('id', { count: 'exact' })
      .lte('expected_eol', twoYearsFromNow.toISOString().split('T')[0])
      .gt('expected_eol', new Date().toISOString().split('T')[0])
      .limit(0),
    supabase.from('crawl_jobs').select('completed_at').order('completed_at', { ascending: false }).limit(1),
  ]);

  return {
    totalSatellites: totalSats || 0,
    inclinedOrbit: inclinedSats || 0,
    approachingEol: eolSats || 0,
    totalCustomers: totalCustomers || 0,
    lastCrawl: lastJob?.[0]?.completed_at || null,
  };
}

async function getRecentSatellites() {
  if (!isSupabaseConfigured()) return [];

  const supabase = createServerClient();
  const twoYearsFromNow = new Date();
  twoYearsFromNow.setFullYear(twoYearsFromNow.getFullYear() + 2);

  const { data } = await supabase
    .from('satellites')
    .select('id, name, operator, orbital_position_text, status, expected_eol, is_inclined, health_score, bands')
    .or(`is_inclined.eq.true,status.eq.inclined,expected_eol.lte.${twoYearsFromNow.toISOString().split('T')[0]}`)
    .order('health_score', { ascending: true, nullsFirst: false })
    .limit(15);

  return data || [];
}

export default async function DashboardPage() {
  const configured = isSupabaseConfigured();
  const stats = await getStats();
  const criticalSatellites = await getRecentSatellites();

  return (
    <div>
      {/* Setup Banner */}
      {!configured && (
        <div className="mb-6 rounded-lg border border-amber-500/30 bg-amber-500/10 p-4">
          <h2 className="text-amber-400 font-semibold mb-2">Setup Required</h2>
          <div className="text-sm text-slate-300 space-y-2">
            <p>Welcome to SATIntel! To get started, you need to connect a Supabase database:</p>
            <ol className="list-decimal list-inside space-y-1 text-slate-400">
              <li>Go to <a href="https://supabase.com" target="_blank" rel="noopener noreferrer" className="text-blue-400 hover:underline">supabase.com</a> and create a free project</li>
              <li>Open the SQL Editor and run the SQL from <code className="bg-slate-700 px-1 rounded text-xs">supabase/migrations/001_initial_schema.sql</code></li>
              <li>Copy <code className="bg-slate-700 px-1 rounded text-xs">.env.example</code> to <code className="bg-slate-700 px-1 rounded text-xs">.env.local</code></li>
              <li>Fill in your Supabase URL and keys (found in Settings &rarr; API)</li>
              <li>Restart the dev server</li>
            </ol>
          </div>
        </div>
      )}

      {/* Page Header */}
      <div className="mb-8">
        <h1 className="text-2xl font-bold text-white">Dashboard</h1>
        <p className="text-sm text-slate-400 mt-1">
          GEO Satellite End-of-Life Intelligence
          {stats.lastCrawl && (
            <span className="ml-2 text-slate-500">
              · Last updated: {new Date(stats.lastCrawl).toLocaleDateString()}
            </span>
          )}
        </p>
      </div>

      {/* Stats Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
        <StatCard
          label="GEO Satellites Tracked"
          value={stats.totalSatellites}
          icon={Satellite}
          color="blue"
        />
        <StatCard
          label="Approaching EOL (2yr)"
          value={stats.approachingEol}
          icon={AlertTriangle}
          color="amber"
        />
        <StatCard
          label="Inclined Orbit"
          value={stats.inclinedOrbit}
          icon={Radio}
          color="red"
        />
        <StatCard
          label="Customers Identified"
          value={stats.totalCustomers}
          icon={Tv}
          color="green"
        />
      </div>

      {/* Critical Satellites Table */}
      <div className="card">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-lg font-semibold text-white">
            Critical Satellites — Approaching EOL / Inclined Orbit
          </h2>
          <a href="/satellites?eol=true" className="text-sm text-blue-400 hover:text-blue-300">
            View all &rarr;
          </a>
        </div>

        {criticalSatellites.length === 0 ? (
          <div className="text-center py-12 text-slate-500">
            <p className="text-lg mb-2">No satellite data yet</p>
            <p className="text-sm">
              Go to <a href="/crawl" className="text-blue-400 hover:underline">Data Crawler</a> to fetch satellite data
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Satellite</th>
                  <th>Operator</th>
                  <th>Position</th>
                  <th>Status</th>
                  <th>Expected EOL</th>
                  <th>Health</th>
                  <th>Bands</th>
                </tr>
              </thead>
              <tbody>
                {criticalSatellites.map((sat) => (
                  <tr key={sat.id}>
                    <td>
                      <a href={`/satellites/${sat.id}`} className="text-blue-400 hover:text-blue-300 font-medium">
                        {sat.name}
                      </a>
                    </td>
                    <td className="text-slate-400">{sat.operator || '—'}</td>
                    <td className="text-slate-300">{sat.orbital_position_text || '—'}</td>
                    <td>
                      <span className={`badge ${sat.is_inclined || sat.status === 'inclined' ? 'badge-inclined' : sat.status === 'active' ? 'badge-active' : 'badge-critical'}`}>
                        {sat.is_inclined ? 'Inclined' : sat.status}
                      </span>
                    </td>
                    <td className="text-slate-300">{sat.expected_eol || '—'}</td>
                    <td>
                      <HealthScore score={sat.health_score} />
                    </td>
                    <td className="text-slate-400 text-xs">
                      {(sat.bands || []).join(', ') || '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Analytics Charts */}
      {configured && <AnalyticsDashboard />}
    </div>
  );
}

function StatCard({ label, value, icon: Icon, color }: {
  label: string;
  value: number;
  icon: any;
  color: 'blue' | 'amber' | 'red' | 'green';
}) {
  const colorMap = {
    blue: 'border-blue-500/30 bg-blue-500/5',
    amber: 'border-amber-500/30 bg-amber-500/5',
    red: 'border-red-500/30 bg-red-500/5',
    green: 'border-emerald-500/30 bg-emerald-500/5',
  };
  const iconColor = {
    blue: 'text-blue-400',
    amber: 'text-amber-400',
    red: 'text-red-400',
    green: 'text-emerald-400',
  };
  const numberColor = {
    blue: 'text-blue-400',
    amber: 'text-amber-400',
    red: 'text-red-400',
    green: 'text-emerald-400',
  };

  return (
    <div className={`rounded-lg border p-4 ${colorMap[color]}`}>
      <div className="flex items-center justify-between">
        <p className="text-sm text-slate-400">{label}</p>
        <Icon className={`w-5 h-5 ${iconColor[color]} opacity-70`} />
      </div>
      <p className={`text-3xl font-bold mt-2 ${numberColor[color]}`}>
        {value.toLocaleString()}
      </p>
    </div>
  );
}

function HealthScore({ score }: { score: number | null }) {
  if (score === null || score === undefined) return <span className="text-slate-500">—</span>;

  const color = score >= 70 ? 'health-high' : score >= 40 ? 'health-medium' : 'health-low';
  return (
    <span className={`font-mono font-bold ${color}`}>
      {score}
    </span>
  );
}
