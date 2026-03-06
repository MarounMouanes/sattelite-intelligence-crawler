'use client';

import { useState, useEffect } from 'react';

interface CrawlStep {
  id: string;
  name: string;
  description: string;
  endpoint: string;
  batched: boolean;
  status: 'idle' | 'running' | 'completed' | 'error';
  progress: number;
  result: any;
  error: string | null;
}

const CRAWL_STEPS: CrawlStep[] = [
  {
    id: 'satellites',
    name: 'Fetch Satellites',
    description: 'Fetch GEO satellite list from CelesTrak + enrich from SatSig',
    endpoint: '/api/crawl/satellites',
    batched: false,
    status: 'idle',
    progress: 0,
    result: null,
    error: null,
  },
  {
    id: 'customers',
    name: 'Find Customers',
    description: 'Scrape LyngSat for TV channels & broadcasters on each satellite',
    endpoint: '/api/crawl/customers',
    batched: true,
    status: 'idle',
    progress: 0,
    result: null,
    error: null,
  },
  {
    id: 'footprints',
    name: 'Download Footprints',
    description: 'Download footprint images from SatBeams for filtered satellites',
    endpoint: '/api/crawl/footprints',
    batched: true,
    status: 'idle',
    progress: 0,
    result: null,
    error: null,
  },
];

export default function CrawlPage() {
  const [steps, setSteps] = useState(CRAWL_STEPS);
  const [isRunning, setIsRunning] = useState(false);
  const [log, setLog] = useState<string[]>([]);

  const addLog = (msg: string) => {
    const timestamp = new Date().toLocaleTimeString();
    setLog((prev) => [...prev, `[${timestamp}] ${msg}`]);
  };

  const updateStep = (id: string, update: Partial<CrawlStep>) => {
    setSteps((prev) =>
      prev.map((s) => (s.id === id ? { ...s, ...update } : s))
    );
  };

  const runStep = async (step: CrawlStep) => {
    updateStep(step.id, { status: 'running', progress: 0, error: null });
    addLog(`Starting: ${step.name}...`);

    try {
      if (step.batched) {
        // Run in batches
        let batch = 0;
        let done = false;

        while (!done) {
          addLog(`${step.name}: Processing batch ${batch + 1}...`);
          const res = await fetch(`${step.endpoint}?batch=${batch}`, { method: 'POST' });
          const json = await res.json();

          if (!json.success) throw new Error(json.error || 'Failed');

          updateStep(step.id, { progress: json.data.progress || ((batch + 1) * 20) });
          done = json.data.done;
          batch++;

          if (!done) await new Promise((r) => setTimeout(r, 500));
        }
      } else {
        // Single request
        const res = await fetch(step.endpoint, { method: 'POST' });
        const json = await res.json();

        if (!json.success) throw new Error(json.error || 'Failed');

        updateStep(step.id, { result: json.data });
      }

      updateStep(step.id, { status: 'completed', progress: 100 });
      addLog(`Completed: ${step.name}`);
    } catch (error: any) {
      updateStep(step.id, { status: 'error', error: error.message });
      addLog(`Error in ${step.name}: ${error.message}`);
    }
  };

  const runAll = async () => {
    setIsRunning(true);
    setLog([]);
    addLog('Starting full crawl pipeline...');

    for (const step of steps) {
      await runStep(step);
      // Brief pause between stages
      await new Promise((r) => setTimeout(r, 1000));
    }

    addLog('Pipeline complete!');
    setIsRunning(false);
  };

  const runSingle = async (stepId: string) => {
    setIsRunning(true);
    const step = steps.find((s) => s.id === stepId);
    if (step) await runStep(step);
    setIsRunning(false);
  };

  return (
    <div>
      <div className="mb-6 flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-white">Data Crawler</h1>
          <p className="text-sm text-slate-400 mt-1">
            Crawl online sources to populate satellite intelligence data
          </p>
        </div>
        <button
          onClick={runAll}
          disabled={isRunning}
          className={`btn btn-primary text-base px-6 py-3 ${isRunning ? 'opacity-50 cursor-not-allowed' : ''}`}
        >
          {isRunning ? (
            <>
              <span className="animate-spin">⟳</span> Crawling...
            </>
          ) : (
            <>🚀 Run Full Crawl</>
          )}
        </button>
      </div>

      {/* Pipeline Steps */}
      <div className="space-y-4 mb-8">
        {steps.map((step, i) => (
          <div key={step.id} className="card">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-4">
                <div
                  className={`w-10 h-10 rounded-full flex items-center justify-center text-sm font-bold
                    ${step.status === 'completed' ? 'bg-emerald-500/20 text-emerald-400' :
                      step.status === 'running' ? 'bg-blue-500/20 text-blue-400 animate-crawl' :
                      step.status === 'error' ? 'bg-red-500/20 text-red-400' :
                      'bg-slate-700 text-slate-400'}`}
                >
                  {step.status === 'completed' ? '✓' :
                   step.status === 'running' ? '⟳' :
                   step.status === 'error' ? '✗' : i + 1}
                </div>
                <div>
                  <h3 className="text-white font-medium">{step.name}</h3>
                  <p className="text-xs text-slate-400">{step.description}</p>
                </div>
              </div>

              <div className="flex items-center gap-3">
                {step.status === 'running' && (
                  <div className="w-32">
                    <div className="h-2 rounded-full bg-slate-700 overflow-hidden">
                      <div
                        className="h-full bg-blue-500 transition-all duration-500"
                        style={{ width: `${step.progress}%` }}
                      />
                    </div>
                    <p className="text-xs text-slate-400 text-right mt-1">{step.progress}%</p>
                  </div>
                )}
                {step.error && (
                  <span className="text-xs text-red-400 max-w-xs truncate">{step.error}</span>
                )}
                <button
                  onClick={() => runSingle(step.id)}
                  disabled={isRunning}
                  className={`btn btn-secondary text-xs ${isRunning ? 'opacity-50' : ''}`}
                >
                  Run
                </button>
              </div>
            </div>

            {/* Result summary */}
            {step.result && (
              <div className="mt-3 p-3 rounded bg-slate-800/50 text-xs text-slate-300 font-mono">
                {JSON.stringify(step.result, null, 2)}
              </div>
            )}
          </div>
        ))}
      </div>

      {/* Log Output */}
      {log.length > 0 && (
        <div className="card">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-medium text-slate-400">Crawl Log</h3>
            <button
              onClick={() => setLog([])}
              className="text-xs text-slate-500 hover:text-slate-300"
            >
              Clear
            </button>
          </div>
          <div className="bg-slate-900 rounded-lg p-4 font-mono text-xs text-slate-400 max-h-64 overflow-y-auto">
            {log.map((line, i) => (
              <div
                key={i}
                className={
                  line.includes('Error') ? 'text-red-400' :
                  line.includes('Completed') || line.includes('complete') ? 'text-emerald-400' :
                  ''
                }
              >
                {line}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Info */}
      <div className="mt-8 p-4 rounded-lg border border-slate-700/50 bg-slate-800/30">
        <h3 className="text-sm font-medium text-slate-400 mb-2">How it works</h3>
        <div className="text-xs text-slate-500 space-y-1">
          <p><strong className="text-slate-400">Step 1:</strong> Fetches ~500 GEO satellites from CelesTrak API, enriches with SatSig data for launch dates and operators.</p>
          <p><strong className="text-slate-400">Step 2:</strong> For satellites approaching EOL or in inclined orbit, scrapes LyngSat to identify TV channels and broadcasters.</p>
          <p><strong className="text-slate-400">Step 3:</strong> Downloads footprint coverage maps from SatBeams and stores them for map overlay visualization.</p>
          <p className="mt-2 text-slate-400">Each step runs in batches to stay within Vercel&apos;s function limits. The full pipeline takes 5-15 minutes.</p>
        </div>
      </div>
    </div>
  );
}
