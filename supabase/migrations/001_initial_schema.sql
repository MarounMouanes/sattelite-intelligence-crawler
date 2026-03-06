-- ============================================================
-- Satellite Intelligence Platform - Database Schema
-- Run this in your Supabase SQL Editor
-- ============================================================

-- Core satellite data
CREATE TABLE IF NOT EXISTS satellites (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  norad_id INTEGER UNIQUE,
  name TEXT NOT NULL,
  operator TEXT,
  orbital_position DECIMAL(5,1),
  orbital_position_text TEXT,
  launch_date DATE,
  in_service_date DATE,
  expected_eol DATE,
  actual_eol DATE,
  is_inclined BOOLEAN DEFAULT FALSE,
  inclined_since DATE,
  expected_inclined_date DATE,
  status TEXT DEFAULT 'active' CHECK (status IN ('active', 'inclined', 'decommissioned', 'graveyard')),
  design_life_years INTEGER,
  bands TEXT[] DEFAULT '{}',
  country TEXT,
  purpose TEXT,
  notes TEXT,
  eol_confidence TEXT CHECK (eol_confidence IN ('high', 'medium', 'low', 'speculative')),
  health_score INTEGER,
  last_crawled_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- EOL intelligence signals
CREATE TABLE IF NOT EXISTS eol_signals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  satellite_id UUID REFERENCES satellites(id) ON DELETE CASCADE,
  signal_type TEXT CHECK (signal_type IN ('news', 'forum', 'filing', 'operator', 'reddit')),
  source_url TEXT,
  source_name TEXT,
  summary TEXT,
  signal_date DATE,
  confidence TEXT CHECK (confidence IN ('high', 'medium', 'low')),
  raw_content TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Customers/broadcasters per satellite
CREATE TABLE IF NOT EXISTS customers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  satellite_id UUID REFERENCES satellites(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  type TEXT CHECK (type IN ('broadcaster', 'telco', 'enterprise', 'government', 'other')),
  service_type TEXT,
  frequency_mhz DECIMAL,
  polarization TEXT,
  transponder TEXT,
  source TEXT,
  source_url TEXT,
  last_verified_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Footprint metadata
CREATE TABLE IF NOT EXISTS footprints (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  satellite_id UUID REFERENCES satellites(id) ON DELETE CASCADE,
  band TEXT NOT NULL,
  beam_name TEXT,
  image_url TEXT,
  image_path TEXT,
  kml_data JSONB,
  coverage_regions TEXT[] DEFAULT '{}',
  eirp_peak DECIMAL,
  bounds JSONB, -- {north, south, east, west}
  source TEXT,
  source_url TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Ground station optimization results
CREATE TABLE IF NOT EXISTS optimization_results (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  run_date TIMESTAMPTZ DEFAULT NOW(),
  filter_params JSONB DEFAULT '{}',
  locations JSONB DEFAULT '[]',
  total_satellites_covered INTEGER DEFAULT 0,
  total_locations INTEGER DEFAULT 0,
  algorithm TEXT DEFAULT 'greedy_set_cover',
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Crawl job tracking
CREATE TABLE IF NOT EXISTS crawl_jobs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  job_type TEXT NOT NULL,
  status TEXT DEFAULT 'pending' CHECK (status IN ('pending', 'running', 'completed', 'failed')),
  progress INTEGER DEFAULT 0,
  total_items INTEGER,
  processed_items INTEGER DEFAULT 0,
  error_log TEXT,
  started_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Indexes for performance
CREATE INDEX IF NOT EXISTS idx_satellites_status ON satellites(status);
CREATE INDEX IF NOT EXISTS idx_satellites_eol ON satellites(expected_eol);
CREATE INDEX IF NOT EXISTS idx_satellites_norad ON satellites(norad_id);
CREATE INDEX IF NOT EXISTS idx_customers_satellite ON customers(satellite_id);
CREATE INDEX IF NOT EXISTS idx_footprints_satellite ON footprints(satellite_id);
CREATE INDEX IF NOT EXISTS idx_eol_signals_satellite ON eol_signals(satellite_id);
CREATE INDEX IF NOT EXISTS idx_crawl_jobs_status ON crawl_jobs(status);

-- Enable RLS but allow all for now (since we use service role key on server)
ALTER TABLE satellites ENABLE ROW LEVEL SECURITY;
ALTER TABLE customers ENABLE ROW LEVEL SECURITY;
ALTER TABLE footprints ENABLE ROW LEVEL SECURITY;
ALTER TABLE eol_signals ENABLE ROW LEVEL SECURITY;
ALTER TABLE crawl_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE optimization_results ENABLE ROW LEVEL SECURITY;

-- Public read policies (no auth needed for this internal tool)
CREATE POLICY "Allow public read" ON satellites FOR SELECT USING (true);
CREATE POLICY "Allow public read" ON customers FOR SELECT USING (true);
CREATE POLICY "Allow public read" ON footprints FOR SELECT USING (true);
CREATE POLICY "Allow public read" ON eol_signals FOR SELECT USING (true);
CREATE POLICY "Allow public read" ON crawl_jobs FOR SELECT USING (true);
CREATE POLICY "Allow public read" ON optimization_results FOR SELECT USING (true);

-- Create storage bucket for footprint images
INSERT INTO storage.buckets (id, name, public) VALUES ('footprints', 'footprints', true)
ON CONFLICT DO NOTHING;

-- Allow public access to footprint images
CREATE POLICY "Public footprint access" ON storage.objects FOR SELECT
  USING (bucket_id = 'footprints');
