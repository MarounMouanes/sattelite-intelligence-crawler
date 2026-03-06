// ============================================================
// Core Satellite Types
// ============================================================

export interface Satellite {
  id: string;
  norad_id: number | null;
  name: string;
  operator: string | null;
  orbital_position: number | null;
  orbital_position_text: string | null;
  launch_date: string | null;
  in_service_date: string | null;
  expected_eol: string | null;
  actual_eol: string | null;
  is_inclined: boolean;
  inclined_since: string | null;
  expected_inclined_date: string | null;
  status: 'active' | 'inclined' | 'decommissioned' | 'graveyard';
  design_life_years: number | null;
  bands: string[];
  country: string | null;
  purpose: string | null;
  notes: string | null;
  eol_confidence: 'high' | 'medium' | 'low' | 'speculative' | null;
  health_score: number | null;
  last_crawled_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface Customer {
  id: string;
  satellite_id: string;
  name: string;
  type: 'broadcaster' | 'telco' | 'enterprise' | 'government' | 'other' | null;
  service_type: string | null;
  frequency_mhz: number | null;
  polarization: string | null;
  transponder: string | null;
  source: string | null;
  source_url: string | null;
  last_verified_at: string | null;
  created_at: string;
}

export interface Footprint {
  id: string;
  satellite_id: string;
  band: string;
  beam_name: string | null;
  image_url: string | null;
  image_path: string | null;
  kml_data: any | null;
  coverage_regions: string[];
  eirp_peak: number | null;
  source: string | null;
  source_url: string | null;
  // Geo bounds for image overlay on map
  bounds: { north: number; south: number; east: number; west: number } | null;
  created_at: string;
}

export interface EolSignal {
  id: string;
  satellite_id: string;
  signal_type: 'news' | 'forum' | 'filing' | 'operator' | 'reddit';
  source_url: string | null;
  source_name: string | null;
  summary: string;
  signal_date: string | null;
  confidence: 'high' | 'medium' | 'low';
  created_at: string;
}

export interface CrawlJob {
  id: string;
  job_type: string;
  status: 'pending' | 'running' | 'completed' | 'failed';
  progress: number;
  total_items: number | null;
  processed_items: number;
  error_log: string | null;
  started_at: string | null;
  completed_at: string | null;
  created_at: string;
}

export interface OptimizationResult {
  id: string;
  run_date: string;
  filter_params: Record<string, any>;
  locations: GroundStation[];
  total_satellites_covered: number;
  total_locations: number;
  algorithm: string;
  created_at: string;
}

export interface GroundStation {
  lat: number;
  lon: number;
  name: string;
  satellites_visible: string[];
  satellite_count: number;
}

// ============================================================
// CelesTrak API Types
// ============================================================

export interface CelesTrakGPData {
  OBJECT_NAME: string;
  OBJECT_ID: string;
  NORAD_CAT_ID: number;
  OBJECT_TYPE: string;
  EPOCH: string;
  MEAN_MOTION: number;
  ECCENTRICITY: number;
  INCLINATION: number;
  RA_OF_ASC_NODE: number;
  ARG_OF_PERICENTER: number;
  MEAN_ANOMALY: number;
  BSTAR: number;
  MEAN_MOTION_DOT: number;
  MEAN_MOTION_DDOT: number;
  REV_AT_EPOCH: number;
  ELEMENT_SET_NO: number;
  CLASSIFICATION_TYPE: string;
  EPHEMERIS_TYPE: number;
  SEMIMAJOR_AXIS: number;
  PERIOD: number;
  APOAPSIS: number;
  PERIAPSIS: number;
  DECAY_DATE: string | null;
  // Computed
  longitude?: number;
}

// ============================================================
// Dashboard Stats
// ============================================================

export interface DashboardStats {
  totalSatellites: number;
  approachingEol: number;
  inclinedOrbit: number;
  totalCustomers: number;
  lastCrawl: string | null;
}

// ============================================================
// API Response Types
// ============================================================

export interface ApiResponse<T> {
  success: boolean;
  data?: T;
  error?: string;
  progress?: number;
}
