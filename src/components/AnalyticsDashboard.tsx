'use client';

import { useAnalytics, type AnalyticsData } from '@/lib/queries';

export default function AnalyticsDashboard() {
  const { data, isLoading } = useAnalytics();

  if (isLoading) {
    return (
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mt-8">
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className="card h-64 animate-pulse bg-slate-800/50" />
        ))}
      </div>
    );
  }

  if (!data) return null;

  const maxEol = Math.max(...data.eolTimeline.map((d) => d.total), 1);
  const maxOp = Math.max(...data.topOperators.map((d) => d.total), 1);
  const currentYear = new Date().getFullYear();
  const healthTotal =
    data.healthDistribution.critical +
    data.healthDistribution.warning +
    data.healthDistribution.watch +
    data.healthDistribution.healthy;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mt-8">
      {/* EOL Timeline */}
      <div className="card col-span-1 lg:col-span-2">
        <h3 className="text-sm font-semibold text-white mb-1">
          Satellite End-of-Life Timeline
        </h3>
        <p className="text-xs text-slate-500 mb-4">
          Expected number of satellites reaching end-of-life by year
        </p>
        <div className="flex items-end gap-[3px] h-40">
          {data.eolTimeline.map((d) => {
            const height = (d.total / maxEol) * 100;
            const isCurrentYear = d.year === String(currentYear);

            return (
              <div
                key={d.year}
                className="flex-1 flex flex-col items-center group relative"
              >
                <div className="absolute bottom-full mb-2 hidden group-hover:block z-10">
                  <div className="bg-slate-700 text-white text-xs rounded px-2 py-1 whitespace-nowrap shadow-lg">
                    <strong>{d.year}</strong>: {d.total} satellites
                    {d.inclined > 0 && (
                      <span className="text-amber-400"> ({d.inclined} inclined)</span>
                    )}
                  </div>
                </div>

                <div className="w-full flex flex-col items-center justify-end h-32">
                  <div
                    className="w-full rounded-t relative overflow-hidden transition-all"
                    style={{ height: `${height}%`, minHeight: d.total > 0 ? 4 : 0 }}
                  >
                    <div
                      className="absolute bottom-0 w-full bg-amber-500/70"
                      style={{ height: `${d.total > 0 ? (d.inclined / d.total) * 100 : 0}%` }}
                    />
                    <div
                      className={`absolute inset-0 ${
                        d.isPast
                          ? 'bg-red-500/40'
                          : isCurrentYear
                          ? 'bg-red-500/80'
                          : 'bg-blue-500/60'
                      }`}
                    />
                  </div>
                </div>

                <span
                  className={`text-[9px] mt-1 ${
                    isCurrentYear ? 'text-red-400 font-bold' : 'text-slate-500'
                  } ${d.isPast ? 'text-red-400/60' : ''}`}
                >
                  {d.year.slice(2)}
                </span>
              </div>
            );
          })}
        </div>
        <div className="flex items-center gap-4 mt-3 text-[10px] text-slate-500">
          <span className="flex items-center gap-1">
            <span className="w-3 h-2 rounded-sm bg-red-500/40 inline-block" /> Past EOL
          </span>
          <span className="flex items-center gap-1">
            <span className="w-3 h-2 rounded-sm bg-red-500/80 inline-block" /> This Year
          </span>
          <span className="flex items-center gap-1">
            <span className="w-3 h-2 rounded-sm bg-blue-500/60 inline-block" /> Future
          </span>
          <span className="flex items-center gap-1">
            <span className="w-3 h-2 rounded-sm bg-amber-500/70 inline-block" /> Inclined
          </span>
        </div>
      </div>

      {/* Top Operators */}
      <div className="card">
        <h3 className="text-sm font-semibold text-white mb-1">
          Top Operators
        </h3>
        <p className="text-xs text-slate-500 mb-4">
          By number of GEO satellites tracked
        </p>
        <div className="space-y-2">
          {data.topOperators.map((op) => (
            <div key={op.name} className="flex items-center gap-3">
              <span className="text-xs text-slate-300 w-12 text-right font-mono">
                {op.name}
              </span>
              <div className="flex-1 h-5 bg-slate-700/50 rounded overflow-hidden relative">
                <div
                  className="h-full bg-blue-500/60 rounded transition-all"
                  style={{ width: `${(op.total / maxOp) * 100}%` }}
                />
                {op.inclined > 0 && (
                  <div
                    className="absolute top-0 left-0 h-full bg-amber-500/50 rounded"
                    style={{ width: `${(op.inclined / maxOp) * 100}%` }}
                  />
                )}
              </div>
              <span className="text-xs text-slate-400 w-8 text-right">{op.total}</span>
            </div>
          ))}
        </div>
      </div>

      {/* Health Distribution + Data Coverage */}
      <div className="space-y-6">
        <div className="card">
          <h3 className="text-sm font-semibold text-white mb-1">
            Fleet Health Distribution
          </h3>
          <p className="text-xs text-slate-500 mb-4">
            Satellite health score breakdown
          </p>
          <div className="flex h-6 rounded overflow-hidden mb-3">
            <div className="bg-red-500 transition-all" style={{ width: `${(data.healthDistribution.critical / healthTotal) * 100}%` }} />
            <div className="bg-orange-500 transition-all" style={{ width: `${(data.healthDistribution.warning / healthTotal) * 100}%` }} />
            <div className="bg-amber-400 transition-all" style={{ width: `${(data.healthDistribution.watch / healthTotal) * 100}%` }} />
            <div className="bg-green-500 transition-all" style={{ width: `${(data.healthDistribution.healthy / healthTotal) * 100}%` }} />
          </div>
          <div className="grid grid-cols-4 gap-2 text-center">
            <div>
              <p className="text-lg font-bold text-red-400">{data.healthDistribution.critical}</p>
              <p className="text-[10px] text-slate-500">Critical</p>
            </div>
            <div>
              <p className="text-lg font-bold text-orange-400">{data.healthDistribution.warning}</p>
              <p className="text-[10px] text-slate-500">Warning</p>
            </div>
            <div>
              <p className="text-lg font-bold text-amber-400">{data.healthDistribution.watch}</p>
              <p className="text-[10px] text-slate-500">Watch</p>
            </div>
            <div>
              <p className="text-lg font-bold text-green-400">{data.healthDistribution.healthy}</p>
              <p className="text-[10px] text-slate-500">Healthy</p>
            </div>
          </div>
        </div>

        <div className="card">
          <h3 className="text-sm font-semibold text-white mb-1">Data Coverage</h3>
          <p className="text-xs text-slate-500 mb-4">Intelligence completeness across the fleet</p>
          <div className="space-y-3">
            <CoverageBar label="Customer Intel" value={data.coverage.withCustomers} total={data.coverage.totalSatellites} detail={`${data.coverage.totalCustomers.toLocaleString()} total customers`} color="emerald" />
            <CoverageBar label="Footprint Maps" value={data.coverage.withFootprints} total={data.coverage.totalSatellites} detail={`${data.coverage.totalFootprints.toLocaleString()} total maps`} color="purple" />
          </div>
        </div>
      </div>
    </div>
  );
}

function CoverageBar({ label, value, total, detail, color }: {
  label: string; value: number; total: number; detail: string; color: 'emerald' | 'purple' | 'blue';
}) {
  const pct = total > 0 ? Math.round((value / total) * 100) : 0;
  const colorMap = { emerald: 'bg-emerald-500', purple: 'bg-purple-500', blue: 'bg-blue-500' };

  return (
    <div>
      <div className="flex items-center justify-between mb-1">
        <span className="text-xs text-slate-300">{label}</span>
        <span className="text-xs text-slate-500">{value}/{total} satellites ({pct}%)</span>
      </div>
      <div className="h-3 bg-slate-700/50 rounded overflow-hidden">
        <div className={`h-full ${colorMap[color]} rounded transition-all`} style={{ width: `${pct}%` }} />
      </div>
      <p className="text-[10px] text-slate-500 mt-0.5">{detail}</p>
    </div>
  );
}
