# SATIntel — Satellite Intelligence Platform

GEO Satellite End-of-Life tracking, customer intelligence, and ground station optimization.

## Quick Start

### 1. Install dependencies

```bash
npm install
```

### 2. Set up Supabase

1. Go to [supabase.com](https://supabase.com) and create a free project
2. Go to **SQL Editor** and run the contents of `supabase/migrations/001_initial_schema.sql`
3. Go to **Settings > API** and copy your project URL and keys

### 3. Configure environment

```bash
cp .env.example .env.local
```

Edit `.env.local` with your Supabase credentials:

```
NEXT_PUBLIC_SUPABASE_URL=https://your-project.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=your-anon-key
SUPABASE_SERVICE_ROLE_KEY=your-service-role-key
```

### 4. Run locally

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000)

### 5. Deploy to Vercel

1. Push to your GitHub repo
2. Import in [Vercel](https://vercel.com/new)
3. Add the same environment variables in Vercel project settings
4. Deploy

## Usage

1. **Dashboard** — Overview of all tracked satellites with health scores
2. **Data Crawler** — Click "Run Full Crawl" to fetch satellite data from CelesTrak, SatSig, LyngSat, and SatBeams
3. **Satellites** — Browse, filter, and search all GEO satellites. Filter by EOL status, inclined orbit, band
4. **Footprint Map** — Interactive map with satellite coverage overlays and ground station optimizer
5. **Export** — Download data as CSV or Excel from any page

## Data Sources

| Source | What It Provides |
|--------|-----------------|
| CelesTrak | GEO satellite list, orbital elements, NORAD IDs |
| SatSig | Launch dates, operators, inclined orbit status |
| LyngSat | TV channels and broadcasters per satellite |
| SatBeams | Footprint coverage maps, transponder details |

## Tech Stack

- **Next.js 14** (App Router, Server Components)
- **TypeScript**
- **Supabase** (PostgreSQL + Storage)
- **Leaflet.js** (Interactive maps)
- **Tailwind CSS** (Styling)
- **Cheerio** (Web scraping)
- **SheetJS** (Excel export)

## Cost

- Vercel Pro: $20/month (company plan)
- Supabase Free: $0 (500MB DB, 1GB storage)
- On-demand crawling only — no cron jobs, no idle costs
