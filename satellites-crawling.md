# Satellite End-of-Life Intelligence Platform — Architecture & Implementation Plan

## 1. What We're Building

A full-stack Next.js web application that acts as a **satellite end-of-life intelligence tool**. It crawls multiple online sources to identify geosynchronous satellites nearing end-of-life or transitioning to inclined orbit, maps their customers, overlays their footprints, and computes optimal ground station placements — all in an interactive dashboard with rich export capabilities.

**Deployed on:** Vercel Pro (company account)
**Database:** Supabase Free Tier (500MB DB + 1GB file storage)
**Cost target:** Minimal — on-demand crawling only, no scheduled jobs

---

## 2. Data Sources (The Crawling Targets)

### 2.1 Primary Structured Sources

| Source | URL | What We Get | Access Method |
|--------|-----|-------------|---------------|
| **CelesTrak** | celestrak.org | Complete list of active GEO satellites, NORAD IDs, orbital elements (TLE/OMM), GEO graveyard tracking | Free REST API — JSON/CSV/XML formats. Endpoint: `/NORAD/elements/gp.php?GROUP=geo&FORMAT=json` |
| **SatBeams** | satbeams.com | Satellite positions, transponder details, **footprint maps** (C-band, Ku-band, Ka-band), beam coverage images | Web scraping (no API). Footprint images are downloadable PNGs. Organized by satellite name and orbital position |
| **LyngSat** | lyngsat.com | **TV channels and broadcasters per satellite**, transponder frequencies, signal parameters, regional coverage | Web scraping. Organized by region (Europe, Asia, Americas, etc.) then by satellite. Each satellite page lists all channels/providers |
| **SatSig** | satsig.net/sslist.htm | Comprehensive GEO satellite list with **launch dates**, operators, orbital positions, inclined orbit status | Web scraping. Single large HTML table, updated regularly |
| **SatStar** | satstar.net | **KML/KMZ vector footprint data**, BeamFinder tool with Google Maps overlays | KML downloads available. Vector data is critical for programmatic footprint overlap analysis |
| **UCS Satellite Database** | ucsusa.org | Downloadable spreadsheet of all satellites: launch dates, expected lifetimes, purposes, operators, countries | Downloadable CSV/Excel. Updated quarterly. Good baseline dataset |

### 2.2 Intelligence Sources (EOL & Inclined Orbit Signals)

| Source | What We Get |
|--------|-------------|
| **Operator websites** (SES, Intelsat, Eutelsat, Telesat, ArabSat, AsiaSat, etc.) | Official fleet pages, press releases about satellite retirements, new launches replacing old capacity |
| **SpaceNews** (spacenews.com) | Industry news about satellite EOL announcements, inclined orbit transitions |
| **Reddit** (r/satellite, r/satcom, r/amateursatellites) | Community discussions, early signals about degraded service, unannounced EOL indicators |
| **SatelliteGuys Forum** (satelliteguys.us) | Enthusiast reports on signal quality changes, satellite drift observations |
| **FCC/ITU Filings** | Regulatory filings often reveal deorbiting plans before public announcements |

### 2.3 Data Source Priority

**Phase 1 (Core — build first):** CelesTrak API + SatBeams + LyngSat + SatSig + UCS Database
**Phase 2 (Enrichment):** Operator websites + SpaceNews
**Phase 3 (Deep Intelligence):** Reddit + Forums + Regulatory filings

---

## 3. System Architecture

```
┌─────────────────────────────────────────────────────────────────┐
│                        VERCEL (Next.js App Router)              │
│                                                                 │
│  ┌──────────────┐  ┌──────────────────┐  ┌───────────────────┐  │
│  │   Frontend    │  │   API Routes     │  │  Crawl Engine     │  │
│  │              │  │                  │  │  (Server Actions) │  │
│  │  Dashboard   │  │  /api/satellites │  │                   │  │
│  │  Map View    │  │  /api/customers  │  │  CelesTrak fetch  │  │
│  │  Satellite   │  │  /api/footprints │  │  SatBeams scrape  │  │
│  │   Detail     │  │  /api/crawl/*    │  │  LyngSat scrape   │  │
│  │  Export      │  │  /api/optimize   │  │  SatSig scrape    │  │
│  │  Panel       │  │  /api/export     │  │  UCS DB parse     │  │
│  └──────────────┘  └──────────────────┘  └───────────────────┘  │
│         │                   │                      │            │
└─────────┼───────────────────┼──────────────────────┼────────────┘
          │                   │                      │
          ▼                   ▼                      ▼
┌─────────────────────────────────────────────────────────────────┐
│                    SUPABASE (Free Tier)                         │
│                                                                 │
│  ┌──────────────┐  ┌──────────────────┐  ┌───────────────────┐  │
│  │  PostgreSQL   │  │  Storage Buckets  │  │  Edge Functions   │  │
│  │              │  │                  │  │  (optional)       │  │
│  │  satellites  │  │  /footprints/    │  │                   │  │
│  │  customers   │  │    /sat-name/    │  │  Webhook handlers │  │
│  │  footprints  │  │    c-band.png   │  │  for long crawls  │  │
│  │  crawl_jobs  │  │    ku-band.png  │  │                   │  │
│  │  eol_signals │  │  /overlays/      │  │                   │  │
│  └──────────────┘  └──────────────────┘  └───────────────────┘  │
└─────────────────────────────────────────────────────────────────┘
```

### 3.1 Why This Architecture

**Next.js App Router** gives us server components (zero JS shipped for data display), server actions (crawling logic runs server-side), and API routes (for the crawl pipeline) — all in one deployable unit.

**Supabase Free Tier** gives us 500MB PostgreSQL (more than enough for satellite metadata — we're talking ~500 GEO satellites), 1GB file storage for footprint images, and unlimited API requests. The satellite dataset is small in volume, so this is plenty.

**On-demand crawling** means we only spin up serverless functions when a user triggers a refresh. No cron jobs, no background workers, no idle cost.

---

## 4. Database Schema

```sql
-- Core satellite data
CREATE TABLE satellites (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  norad_id INTEGER UNIQUE,                    -- From CelesTrak
  name TEXT NOT NULL,
  operator TEXT,
  orbital_position DECIMAL(5,1),              -- e.g., 28.2°E
  orbital_position_text TEXT,                 -- "28.2°E"
  launch_date DATE,
  in_service_date DATE,
  expected_eol DATE,
  actual_eol DATE,
  is_inclined BOOLEAN DEFAULT FALSE,
  inclined_since DATE,
  expected_inclined_date DATE,
  status TEXT DEFAULT 'active',               -- active, inclined, decommissioned, graveyard
  design_life_years INTEGER,
  bands TEXT[],                               -- {'C', 'Ku', 'Ka'}
  country TEXT,
  purpose TEXT,
  notes TEXT,
  eol_confidence TEXT,                        -- high, medium, low, speculative
  last_crawled_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- EOL intelligence signals (from forums, news, filings)
CREATE TABLE eol_signals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  satellite_id UUID REFERENCES satellites(id),
  signal_type TEXT,                           -- 'news', 'forum', 'filing', 'operator', 'reddit'
  source_url TEXT,
  source_name TEXT,
  summary TEXT,
  signal_date DATE,
  confidence TEXT,                            -- high, medium, low
  raw_content TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Customers/broadcasters per satellite
CREATE TABLE customers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  satellite_id UUID REFERENCES satellites(id),
  name TEXT NOT NULL,                         -- e.g., "BBC World", "Al Jazeera"
  type TEXT,                                  -- 'broadcaster', 'telco', 'enterprise', 'government'
  service_type TEXT,                          -- 'TV', 'radio', 'data', 'VSAT'
  frequency_mhz DECIMAL,
  polarization TEXT,
  transponder TEXT,
  source TEXT,                                -- 'lyngsat', 'satbeams', 'manual'
  source_url TEXT,
  last_verified_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Footprint metadata (images stored in Supabase Storage)
CREATE TABLE footprints (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  satellite_id UUID REFERENCES satellites(id),
  band TEXT NOT NULL,                         -- 'C', 'Ku', 'Ka'
  beam_name TEXT,                             -- e.g., "Global", "EMEA", "Spot1"
  image_path TEXT,                            -- Supabase Storage path
  kml_path TEXT,                              -- KML vector data path (if available)
  coverage_regions TEXT[],                    -- {'Africa', 'Middle East', 'Europe'}
  eirp_peak DECIMAL,                         -- Peak EIRP in dBW
  source TEXT,
  source_url TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Ground station optimization results
CREATE TABLE optimization_results (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  run_date TIMESTAMPTZ DEFAULT NOW(),
  filter_params JSONB,                        -- What satellites were included
  locations JSONB,                            -- Array of {lat, lon, name, satellites_visible: [...]}
  total_satellites_covered INTEGER,
  total_locations INTEGER,
  algorithm TEXT,                             -- 'greedy_set_cover', etc.
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Crawl job tracking
CREATE TABLE crawl_jobs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  job_type TEXT,                              -- 'full', 'satellites_only', 'customers', 'footprints', etc.
  status TEXT DEFAULT 'pending',              -- pending, running, completed, failed
  progress INTEGER DEFAULT 0,                -- 0-100
  total_items INTEGER,
  processed_items INTEGER DEFAULT 0,
  error_log TEXT,
  started_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Indexes
CREATE INDEX idx_satellites_status ON satellites(status);
CREATE INDEX idx_satellites_eol ON satellites(expected_eol);
CREATE INDEX idx_customers_satellite ON customers(satellite_id);
CREATE INDEX idx_footprints_satellite ON footprints(satellite_id);
CREATE INDEX idx_eol_signals_satellite ON eol_signals(satellite_id);
```

---

## 5. Crawl Pipeline Design

The crawl pipeline is **chunked and resumable** — each step processes a small batch and updates progress. This respects Vercel's function timeout (up to 800s with Fluid Compute on Pro) and lets the UI show real-time progress.

### 5.1 Pipeline Stages

```
Stage 1: SATELLITE LIST
├── Fetch CelesTrak GEO list (API call, ~2 seconds)
├── Scrape SatSig comprehensive list (enrichment)
├── Parse UCS Satellite Database (download + parse)
└── Merge & deduplicate → INSERT into satellites table

Stage 2: SATELLITE ENRICHMENT
├── For each satellite (batches of 10):
│   ├── Scrape SatBeams satellite page → dates, bands, transponders
│   ├── Scrape operator website fleet page → EOL hints
│   └── Update satellite record
└── Progress: X / total satellites

Stage 3: EOL FILTERING
├── Query satellites WHERE expected_eol <= NOW() + 2 years
│   OR expected_inclined_date <= NOW() + 2 years
│   OR is_inclined = TRUE
├── Also flag satellites with design_life exceeded
└── Store filtered set for next stages

Stage 4: CUSTOMER IDENTIFICATION
├── For each filtered satellite (batches of 5):
│   ├── Scrape LyngSat satellite page → channels, broadcasters
│   ├── Cross-reference SatBeams transponder data
│   └── INSERT into customers table
└── Progress: X / filtered satellites

Stage 5: FOOTPRINT COLLECTION
├── For each filtered satellite (batches of 5):
│   ├── Scrape SatBeams footprint page → download PNG images
│   ├── Check SatStar for KML/KMZ vector data
│   ├── Upload to Supabase Storage /footprints/{satellite-name}/
│   └── INSERT metadata into footprints table
└── Progress: X / filtered satellites

Stage 6: INTELLIGENCE GATHERING (Phase 2+)
├── Search SpaceNews for satellite name mentions
├── Search Reddit /r/satellite for discussions
├── Search SatelliteGuys forum
└── INSERT signals into eol_signals table
```

### 5.2 Chunked Execution Pattern

```typescript
// Each crawl step is an API route that processes a batch
// Frontend orchestrates by calling steps sequentially

// POST /api/crawl/satellites — fetches satellite list
// POST /api/crawl/enrich — enriches batch of N satellites
// POST /api/crawl/filter — applies EOL filter
// POST /api/crawl/customers?batch=0 — fetches customers for batch
// POST /api/crawl/footprints?batch=0 — downloads footprints for batch

// Frontend polls crawl_jobs table for progress
// Each API route updates crawl_jobs.progress before returning
```

### 5.3 Scraping Approach

Use **cheerio** (lightweight HTML parser) for server-side scraping — no headless browser needed. SatBeams, LyngSat, and SatSig are all server-rendered HTML with simple table structures.

```
Dependencies:
- cheerio        → HTML parsing (lightweight, no browser needed)
- node-fetch     → HTTP requests (or Next.js built-in fetch)
- csv-parse      → Parsing UCS database CSV
- sharp          → Image processing for footprint overlay
- @turf/turf     → Geospatial operations (overlap, intersection)
```

---

## 6. Vercel Cost Optimization Strategy

### 6.1 Why This Won't Blow the Budget

| Concern | Our Mitigation |
|---------|---------------|
| **Function execution time** | On-demand only. No cron jobs. User triggers crawls manually. |
| **Function invocations** | Chunked batches (10-20 satellites per call) keep invocation count low. Full crawl = ~50-80 function calls total. |
| **Bandwidth** | Footprint images stored in Supabase Storage (free 1GB), not Vercel. Static pages use ISR. |
| **Fluid Compute (800s)** | Enable for crawl routes only. Dashboard pages use standard Edge runtime. |
| **Database** | Supabase free tier — no Vercel DB costs. |
| **Redundant crawls** | Cache crawled data. Only re-crawl if user explicitly requests refresh. Show "last updated" timestamps. |

### 6.2 Estimated Monthly Cost on Vercel Pro

```
Vercel Pro base:                                    $20/month
Estimated function execution (on-demand crawls):    ~$0-2/month
Bandwidth (dashboard usage, internal team):         ~$0 (well under 1TB)
Supabase (free tier):                               $0
─────────────────────────────────────────────────────
Total estimated:                                    ~$20/month (just the Pro plan)
```

### 6.3 Specific Techniques

- **ISR (Incremental Static Regeneration)** for dashboard pages — serve cached HTML, revalidate in background
- **Server Components** for data display — zero client-side JS for tables and lists
- **Streaming** with React Suspense — show partial data while rest loads
- **Image optimization** — Supabase Storage serves footprint images directly, not through Vercel's Image Optimization (avoids charges)
- **Edge Runtime** for lightweight API routes (reads from DB) vs Node.js runtime only for crawl routes

---

## 7. Frontend Design

### 7.1 Page Structure

```
/                           → Dashboard (overview of all tracked satellites)
/satellites                 → Full satellite list with search, filter, sort
/satellites/[id]            → Satellite detail page (dates, customers, footprints, EOL signals)
/map                        → Interactive footprint map (Leaflet.js)
/map/optimize               → Ground station optimizer view
/crawl                      → Crawl management (trigger, progress, history)
/export                     → Export center (CSV, Excel, PDF)
```

### 7.2 Dashboard Components

**Overview Cards:**
- Total GEO satellites tracked
- Satellites entering inclined orbit in 1.5-2 years
- Satellites reaching EOL in 1.5-2 years
- Total customers/broadcasters identified
- Last crawl timestamp

**Satellite Table (main view):**
- Columns: Name, Operator, Position, Launch Date, Expected EOL, Status, Customers Count, Bands
- Filters: By status (active/inclined/approaching EOL), by operator, by region, by band
- Search: By satellite name, operator, or customer name
- Sort: By any column
- Color coding: Green (>2yr), Yellow (1-2yr), Red (<1yr to EOL)

**Timeline View:**
- Horizontal timeline showing satellite EOL dates
- Visual clustering to spot busy periods

### 7.3 Interactive Map (Leaflet.js)

**Why Leaflet over Mapbox/Google Maps:** Free, open-source, no API key costs, unlimited usage. Perfect for keeping costs at zero.

**Map Features:**
- Toggle individual satellite footprints on/off
- Layer switcher: C-band / Ku-band / Ka-band
- Color-coded overlays showing signal overlap density (heatmap style)
- Click on a region to see which satellites cover it
- Computed optimal ground station markers with satellite count badges
- Zoom to specific regions

**Footprint Rendering Approach:**
- If KML/KMZ vector data available (SatStar): render as GeoJSON polygons on Leaflet — best for overlap analysis
- If only PNG images available (SatBeams): use Leaflet ImageOverlay with known geographic bounds
- For overlap computation: convert everything to GeoJSON polygons using Turf.js

### 7.4 Ground Station Optimizer

This solves the **Minimum Set Cover Problem**: find the smallest set of ground station locations that can "see" all (or maximum) target satellites.

**Algorithm: Greedy Weighted Set Cover**

```
Input: Set of satellite footprints (as GeoJSON polygons)
Output: Minimum locations to see all satellites

1. Create a grid of candidate points across covered regions
2. For each candidate point, compute which satellite footprints contain it
3. Greedy loop:
   a. Pick the point that covers the most uncovered satellites
   b. Mark those satellites as covered
   c. Repeat until all satellites covered (or diminishing returns)
4. Refine: For each selected point, nudge to maximize signal strength
   (center of overlap region, not edge)
```

**Visual Output:**
- Map showing optimal locations as numbered pins
- Each pin shows: lat/lon, number of satellites visible, list of satellite names
- Overlap heatmap layer underneath
- Exportable as PNG image + data table

---

## 8. Export Capabilities

### 8.1 Export Formats

| What | Formats | Content |
|------|---------|---------|
| **Satellite list** | CSV, Excel (.xlsx), PDF | All satellite data with EOL dates, status, operator |
| **Customer list** | CSV, Excel | Per-satellite or aggregated across all tracked satellites |
| **Footprint images** | ZIP download | Organized in folders: `/SatelliteName/c-band.png`, `/SatelliteName/ku-band.png` |
| **Overlap analysis** | PNG, PDF | Map images showing overlap regions |
| **Optimization results** | CSV, PDF, PNG | Ground station locations + coverage report |
| **Full report** | PDF | Combined executive summary with all data, maps, and recommendations |

### 8.2 Implementation

- **CSV/Excel:** Use `xlsx` library (SheetJS) for Excel generation, native CSV for simple exports
- **PDF:** Use `@react-pdf/renderer` for structured reports or `puppeteer` for screenshot-to-PDF on Vercel
- **ZIP:** Use `archiver` to bundle footprint images into downloadable ZIPs
- **One-click exports:** Every table and view has an export button in the top-right corner

---

## 9. Tech Stack Summary

| Layer | Technology | Why |
|-------|-----------|-----|
| **Framework** | Next.js 14+ (App Router) | Server components, server actions, API routes — all in one |
| **Language** | TypeScript | Type safety for complex satellite data models |
| **Database** | Supabase PostgreSQL | Free tier, great DX, built-in auth if needed later |
| **File Storage** | Supabase Storage | Free 1GB, serves images directly via CDN |
| **Scraping** | cheerio + node-fetch | Lightweight, no headless browser overhead |
| **Maps** | Leaflet.js + React Leaflet | Free, open-source, no API costs |
| **Geospatial** | Turf.js | Polygon overlap, point-in-polygon, area calculations |
| **Image Processing** | Sharp | Footprint overlay compositing |
| **Charts** | Recharts | Timeline views, statistics |
| **UI Components** | shadcn/ui + Tailwind CSS | Professional look, accessible, customizable |
| **Tables** | TanStack Table | Sorting, filtering, pagination, virtual scrolling |
| **Export** | SheetJS (xlsx) + @react-pdf/renderer | Excel and PDF generation |
| **Deployment** | Vercel Pro | Company account, Fluid Compute for long crawls |
| **State Management** | React Query (TanStack Query) | Server state management, caching, background refetch |

---

## 10. Implementation Phases

### Phase 1: Foundation (Week 1-2)
- [ ] Set up Next.js project with TypeScript, Tailwind, shadcn/ui
- [ ] Create Supabase project, run schema migrations
- [ ] Build CelesTrak API integration (satellite list)
- [ ] Build SatSig scraper (enrichment data)
- [ ] Parse UCS Satellite Database
- [ ] Create satellite list page with search/filter/sort
- [ ] Basic dashboard with overview cards
- [ ] CSV export for satellite list

### Phase 2: Customer Intelligence (Week 2-3)
- [ ] Build LyngSat scraper (channels per satellite)
- [ ] Build SatBeams scraper (transponder details)
- [ ] Customer database with per-satellite views
- [ ] Satellite detail page with customer tab
- [ ] EOL filtering logic (1.5-2 year window)
- [ ] Excel export with formatting

### Phase 3: Footprint Maps (Week 3-4)
- [ ] Build SatBeams footprint image downloader
- [ ] Integrate SatStar KML/KMZ data where available
- [ ] Supabase Storage integration for images
- [ ] Interactive Leaflet map with footprint overlays
- [ ] Band toggle (C/Ku/Ka) on map
- [ ] ZIP download of footprint folders

### Phase 4: Overlap Analysis & Optimization (Week 4-5)
- [ ] GeoJSON polygon generation from KML data
- [ ] Turf.js overlap computation
- [ ] Overlap density heatmap visualization
- [ ] Greedy set cover algorithm for ground stations
- [ ] Optimization results page with interactive map
- [ ] PDF report generation

### Phase 5: Intelligence & Polish (Week 5-6)
- [ ] Operator website scrapers for EOL signals
- [ ] SpaceNews article search
- [ ] Reddit/forum signal detection
- [ ] EOL confidence scoring
- [ ] Timeline visualization
- [ ] Full PDF report with all data
- [ ] Performance optimization, error handling, edge cases
- [ ] Deploy to production

---

## 11. Satellite Technical Primer (What You Need to Know)

Since you mentioned having no satellite background, here's a quick reference:

**Geosynchronous (GEO) orbit:** Satellites at 35,786 km altitude that orbit at the same speed Earth rotates, so they appear stationary above a fixed point on the equator. All the satellites we're tracking are GEO.

**Orbital position:** Measured in degrees East/West along the equator. Example: Eutelsat 7B is at 7°E. Two satellites can share a position (colocation).

**Station-keeping:** Satellites use thrusters to maintain their exact position. This burns fuel. When fuel runs low, things change.

**Inclined orbit:** When a satellite stops doing North-South station-keeping (to save fuel), its orbit tilts. The satellite appears to drift north/south daily. Ground antennas must track it, which some can't do. This is a key signal that EOL is approaching.

**End-of-life (EOL):** When a satellite is fully decommissioned. It's moved to a "graveyard orbit" ~300km above GEO. Customers must migrate to another satellite.

**Bands:**
- **C-band (3.4-4.2 GHz):** Lower frequency, larger dishes needed, but rain-resistant. Used heavily in Africa, Asia.
- **Ku-band (10.7-12.75 GHz):** Higher frequency, smaller dishes, but affected by rain. Used for most direct-to-home TV.
- **Ka-band (26.5-40 GHz):** Highest frequency, smallest dishes, most rain-sensitive. Used for high-throughput broadband.

**Footprint:** The area on Earth where a satellite's signal can be received. Different beams have different footprints. One satellite often has multiple beams (global, regional, spot).

**Transponder:** A receiver-transmitter on the satellite. Customers lease transponders. One transponder can carry multiple TV channels.

**EIRP (dBW):** Signal strength at a location. Higher = smaller dish needed. Footprint maps often show EIRP contour lines.

---

## 12. Key Risks & Mitigations

| Risk | Impact | Mitigation |
|------|--------|------------|
| **Websites block scraping** | Can't get data | Respect robots.txt, use reasonable delays (1-2s between requests), rotate User-Agent, cache aggressively so we don't re-scrape often |
| **Website structure changes** | Scrapers break | Modular scraper design with clear selectors. Add scraper health checks. Alert if data format changes. |
| **Footprint images without geo-coordinates** | Can't overlay on map | Use SatStar KML data as primary vector source. For PNG-only footprints, manually map known bounds or use image registration techniques |
| **EOL dates not publicly available** | Gaps in data | Cross-reference multiple sources. Use satellite design life (typically 15 years) as fallback estimate. Flag confidence level. |
| **Supabase free tier pauses after 7 days inactivity** | Data disappears temporarily | Set up a simple keep-alive ping (a lightweight scheduled fetch from Vercel, costs nearly nothing) OR upgrade to Supabase Pro ($25/mo) if budget allows |
| **Vercel function timeouts on large crawls** | Crawl fails mid-way | Chunked pipeline design already handles this. Each batch is independent and resumable. |

---

## 13. Ideas to Make It Impressive

1. **Real-time crawl progress UI** — WebSocket or polling showing a live feed as satellites are discovered and enriched. Think "hacker terminal" aesthetic with data streaming in.

2. **Satellite health score** — A computed 0-100 score based on: age vs design life, inclined orbit status, EOL proximity, fuel estimates, operator financial health. Color-coded badges.

3. **Interactive timeline** — Drag a time slider to see which satellites are active/inclined/decommissioned at any point in the next 2 years. Animated transitions.

4. **Smart alerts system** — Flag satellites where multiple EOL signals are detected from different sources (news + forum + operator page = high confidence). Highlight these in red.

5. **Customer migration tracker** — For each satellite approaching EOL, suggest which nearby satellites could absorb its customers based on overlapping footprints and available capacity.

6. **Competitor intelligence** — If your company is targeting these customers, show which other satellite operators have overlapping coverage and could also pitch to migrating customers.

7. **One-click executive report** — Generate a polished PDF report that a sales team could use: "These 12 satellites are going EOL in 18 months. Here are 47 broadcasters that need to move. Here are the 3 ground station locations you need."

8. **Dark mode dashboard** — Because every good tool has one. Professional dark theme with satellite imagery background.

---

## 14. Folder Structure

```
satellite-intel/
├── src/
│   ├── app/                          # Next.js App Router
│   │   ├── layout.tsx
│   │   ├── page.tsx                  # Dashboard
│   │   ├── satellites/
│   │   │   ├── page.tsx              # Satellite list
│   │   │   └── [id]/page.tsx         # Satellite detail
│   │   ├── map/
│   │   │   ├── page.tsx              # Interactive map
│   │   │   └── optimize/page.tsx     # Ground station optimizer
│   │   ├── crawl/
│   │   │   └── page.tsx              # Crawl management
│   │   ├── export/
│   │   │   └── page.tsx              # Export center
│   │   └── api/
│   │       ├── crawl/
│   │       │   ├── satellites/route.ts
│   │       │   ├── enrich/route.ts
│   │       │   ├── customers/route.ts
│   │       │   ├── footprints/route.ts
│   │       │   └── intelligence/route.ts
│   │       ├── satellites/route.ts
│   │       ├── customers/route.ts
│   │       ├── footprints/route.ts
│   │       ├── optimize/route.ts
│   │       └── export/
│   │           ├── csv/route.ts
│   │           ├── excel/route.ts
│   │           └── pdf/route.ts
│   ├── lib/
│   │   ├── supabase/
│   │   │   ├── client.ts             # Browser client
│   │   │   ├── server.ts             # Server client
│   │   │   └── types.ts              # Generated types
│   │   ├── crawlers/
│   │   │   ├── celestrak.ts          # CelesTrak API client
│   │   │   ├── satbeams.ts           # SatBeams scraper
│   │   │   ├── lyngsat.ts            # LyngSat scraper
│   │   │   ├── satsig.ts             # SatSig scraper
│   │   │   ├── satstar.ts            # SatStar KML downloader
│   │   │   ├── ucs-database.ts       # UCS CSV parser
│   │   │   └── utils.ts              # Shared scraping utilities
│   │   ├── analysis/
│   │   │   ├── eol-filter.ts         # EOL/inclined orbit filtering
│   │   │   ├── footprint-overlay.ts  # Footprint overlap computation
│   │   │   ├── ground-station.ts     # Set cover optimization
│   │   │   └── health-score.ts       # Satellite health scoring
│   │   └── export/
│   │       ├── csv.ts
│   │       ├── excel.ts
│   │       └── pdf.ts
│   ├── components/
│   │   ├── ui/                       # shadcn/ui components
│   │   ├── satellite-table.tsx
│   │   ├── satellite-card.tsx
│   │   ├── customer-list.tsx
│   │   ├── footprint-map.tsx
│   │   ├── overlap-heatmap.tsx
│   │   ├── optimization-map.tsx
│   │   ├── crawl-progress.tsx
│   │   ├── timeline-chart.tsx
│   │   ├── health-badge.tsx
│   │   └── export-button.tsx
│   └── types/
│       └── index.ts                  # Shared TypeScript types
├── supabase/
│   └── migrations/
│       └── 001_initial_schema.sql
├── public/
│   └── ...
├── next.config.js
├── tailwind.config.ts
├── tsconfig.json
└── package.json
```

---

*This document is your blueprint. Each section can be expanded into implementation tasks. Start with Phase 1 — get data flowing — and iterate from there.*