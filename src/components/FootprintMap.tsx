'use client';

import { useEffect, useState, useRef, useCallback } from 'react';
import { Satellite, Footprint, GroundStation } from '@/types';
import {
  Search,
  Layers,
  MapPin,
  Crosshair,
  X,
  Radio,
} from 'lucide-react';

// Leaflet is loaded dynamically (client-side only)
let L: any = null;

interface EnrichedSatellite extends Satellite {
  footprints?: Footprint[];
  customer_count?: number;
  footprint_count?: number;
}

interface MapProps {
  satellites: EnrichedSatellite[];
  groundStations?: GroundStation[];
  onOptimize?: () => void;
}

// Check if a URL is a SatBeams tile URL pattern
function isTileUrl(url: string | null): boolean {
  return !!url && url.includes('static.satbeams.com/tiles/');
}

// Health-based color for satellite markers
function getHealthColor(score: number): string {
  if (score <= 25) return '#ef4444';
  if (score <= 50) return '#f97316';
  if (score <= 75) return '#f59e0b';
  return '#22c55e';
}

function getHealthLabel(score: number): string {
  if (score <= 25) return 'Critical';
  if (score <= 50) return 'Warning';
  if (score <= 75) return 'Watch';
  return 'Healthy';
}

// Band colors
const bandColors: Record<string, string> = {
  C: '#3b82f6',
  Ku: '#f59e0b',
  Ka: '#8b5cf6',
};

export default function FootprintMap({ satellites, groundStations, onOptimize }: MapProps) {
  const mapRef = useRef<HTMLDivElement>(null);
  const mapInstance = useRef<any>(null);
  const [loaded, setLoaded] = useState(false);
  const [selectedBand, setSelectedBand] = useState<string>('all');
  const [showStations, setShowStations] = useState(true);
  const [showFootprints, setShowFootprints] = useState(false);
  const [selectedSatId, setSelectedSatId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<EnrichedSatellite[]>([]);
  const [showSearch, setShowSearch] = useState(false);
  const layersRef = useRef<any[]>([]);
  const tileLayersRef = useRef<Map<string, any[]>>(new Map());
  const markerMapRef = useRef<Map<string, any>>(new Map());

  // Dynamically import Leaflet (SSR-safe)
  useEffect(() => {
    import('leaflet').then((leaflet) => {
      L = leaflet.default;
      delete (L.Icon.Default.prototype as any)._getIconUrl;
      L.Icon.Default.mergeOptions({
        iconRetinaUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/images/marker-icon-2x.png',
        iconUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/images/marker-icon.png',
        shadowUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/images/marker-shadow.png',
      });
      setLoaded(true);
    });
  }, []);

  // Initialize map
  useEffect(() => {
    if (!loaded || !mapRef.current || mapInstance.current) return;

    mapInstance.current = L.map(mapRef.current, {
      center: [15, 30],
      zoom: 3,
      minZoom: 2,
      maxZoom: 8,
      worldCopyJump: true,
    });

    L.tileLayer('https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png', {
      attribution: '&copy; OpenStreetMap &copy; CARTO',
      subdomains: 'abcd',
      maxZoom: 19,
    }).addTo(mapInstance.current);

    // Draw the equator line (GEO orbit belt)
    L.polyline([[0, -180], [0, 180]], {
      color: '#334155',
      weight: 1,
      dashArray: '8 4',
      opacity: 0.5,
    }).addTo(mapInstance.current);

    return () => {
      if (mapInstance.current) {
        mapInstance.current.remove();
        mapInstance.current = null;
      }
    };
  }, [loaded]);

  // Search satellites
  useEffect(() => {
    if (!searchQuery.trim()) {
      setSearchResults([]);
      return;
    }
    const q = searchQuery.toLowerCase();
    const results = satellites
      .filter((s) =>
        s.name.toLowerCase().includes(q) ||
        (s.operator && s.operator.toLowerCase().includes(q)) ||
        (s.orbital_position_text && s.orbital_position_text.toLowerCase().includes(q))
      )
      .slice(0, 8);
    setSearchResults(results);
  }, [searchQuery, satellites]);

  // Toggle tile layer overlays for a satellite
  const toggleSatelliteTiles = useCallback((satId: string) => {
    if (!mapInstance.current || !L) return;

    // If already showing, remove tile layers
    const existing = tileLayersRef.current.get(satId);
    if (existing) {
      existing.forEach((layer) => mapInstance.current.removeLayer(layer));
      tileLayersRef.current.delete(satId);
      if (selectedSatId === satId) setSelectedSatId(null);
      return;
    }

    // Find the satellite
    const sat = satellites.find((s) => s.id === satId);
    if (!sat || !sat.footprints) return;

    // Clear previous satellite's tile layers
    tileLayersRef.current.forEach((layers) => {
      layers.forEach((layer) => mapInstance.current.removeLayer(layer));
    });
    tileLayersRef.current.clear();

    // Add tile layers for this satellite's footprints
    const newLayers: any[] = [];
    const filteredFps = selectedBand === 'all'
      ? sat.footprints
      : sat.footprints.filter((fp) => fp.band === selectedBand);

    filteredFps.forEach((fp) => {
      if (isTileUrl(fp.image_url)) {
        const tileLayer = L.tileLayer(fp.image_url!, {
          maxZoom: 6,
          opacity: 0.7,
          tms: true,
        }).addTo(mapInstance.current);
        newLayers.push(tileLayer);
      }
    });

    if (newLayers.length > 0) {
      tileLayersRef.current.set(satId, newLayers);
      setSelectedSatId(satId);

      // Zoom to footprint bounds if available
      const boundsArr = filteredFps.filter((fp) => fp.bounds).map((fp) => fp.bounds!);
      if (boundsArr.length > 0) {
        const allSouth = Math.min(...boundsArr.map((b) => b.south));
        const allNorth = Math.max(...boundsArr.map((b) => b.north));
        const allWest = Math.min(...boundsArr.map((b) => b.west));
        const allEast = Math.max(...boundsArr.map((b) => b.east));
        mapInstance.current.fitBounds(
          [[allSouth, allWest], [allNorth, allEast]],
          { padding: [30, 30], maxZoom: 5 }
        );
      } else if (sat.orbital_position) {
        mapInstance.current.setView([0, sat.orbital_position], 4);
      }
    }
  }, [satellites, selectedBand, selectedSatId]);

  // Fly to a satellite on the map
  const flyToSatellite = useCallback((sat: EnrichedSatellite) => {
    if (!mapInstance.current || !sat.orbital_position) return;
    mapInstance.current.setView([0, sat.orbital_position], 5);

    const marker = markerMapRef.current.get(sat.id);
    if (marker) {
      marker.openPopup();
    }
    setSearchQuery('');
    setShowSearch(false);
  }, []);

  // Clear tile layers when band changes
  useEffect(() => {
    tileLayersRef.current.forEach((layers) => {
      layers.forEach((layer) => {
        if (mapInstance.current) mapInstance.current.removeLayer(layer);
      });
    });
    tileLayersRef.current.clear();
    setSelectedSatId(null);
  }, [selectedBand]);

  // Update layers when data changes
  useEffect(() => {
    if (!mapInstance.current || !L) return;

    // Clear existing layers
    layersRef.current.forEach((layer) => {
      mapInstance.current.removeLayer(layer);
    });
    layersRef.current = [];
    markerMapRef.current.clear();

    satellites.forEach((sat) => {
      const footprints = sat.footprints || [];
      const healthColor = getHealthColor(sat.health_score || 50);
      const customerCount = sat.customer_count || 0;
      const isInclined = sat.is_inclined || sat.status === 'inclined';

      // Check if satellite has footprints matching the selected band
      const bandFootprints = selectedBand === 'all'
        ? footprints
        : footprints.filter((fp) => fp.band === selectedBand);

      // When a band filter is active, only show satellites that have that band
      // (or show all if "All Bands" selected)
      const hasBandMatch = selectedBand === 'all' || bandFootprints.length > 0 || footprints.length === 0;

      // Render lightweight footprint rectangles (coverage bounds)
      if (showFootprints) {
        bandFootprints.forEach((fp) => {
          const fpColor = bandColors[fp.band] || '#3b82f6';

          if (fp.bounds) {
            const bounds = [
              [fp.bounds.south, fp.bounds.west],
              [fp.bounds.north, fp.bounds.east],
            ];

            const rect = L.rectangle(bounds, {
              color: fpColor,
              weight: 1,
              fillColor: fpColor,
              fillOpacity: 0.08,
              dashArray: '4 4',
            }).addTo(mapInstance.current);

            rect.bindPopup(`
              <div style="color: #f1f5f9;">
                <strong>${sat.name}</strong><br/>
                <span style="color: #94a3b8;">Band: ${fp.band} · Beam: ${fp.beam_name || 'N/A'}</span>
                ${fp.eirp_peak ? `<br/><span style="color: #f59e0b;">Peak EIRP: ${fp.eirp_peak.toFixed(1)} dBW</span>` : ''}
              </div>
            `);

            layersRef.current.push(rect);
          }
        });
      }

      // Add satellite position marker
      if (sat.orbital_position && hasBandMatch) {
        const hasTileFootprints = bandFootprints.some(fp => isTileUrl(fp.image_url));
        const baseRadius = isInclined ? 7 : 5;
        const radius = customerCount > 0 ? baseRadius + 2 : baseRadius;
        const isSelected = selectedSatId === sat.id;

        // When band filter active, dim satellites without that band
        const hasSelectedBand = selectedBand === 'all' || bandFootprints.length > 0;
        const opacity = hasSelectedBand ? 0.85 : 0.25;

        const marker = L.circleMarker([0, sat.orbital_position], {
          radius: isSelected ? radius + 3 : radius,
          color: isSelected ? '#60a5fa' : (isInclined ? '#ffffff' : healthColor),
          fillColor: healthColor,
          fillOpacity: opacity,
          weight: isSelected ? 3 : (isInclined ? 2 : 1.5),
          opacity: hasSelectedBand ? 1 : 0.3,
        }).addTo(mapInstance.current);

        markerMapRef.current.set(sat.id, marker);

        // Hover tooltip
        const fpCount = bandFootprints.length;
        const tooltipParts = [sat.name];
        if (sat.orbital_position_text) tooltipParts.push(sat.orbital_position_text);
        if (customerCount > 0) tooltipParts.push(`${customerCount} customers`);
        if (fpCount > 0) tooltipParts.push(`${fpCount} ${selectedBand === 'all' ? '' : selectedBand + '-'}beams`);

        marker.bindTooltip(tooltipParts.join(' · '), {
          direction: 'top',
          offset: [0, -8],
          className: 'sat-tooltip',
        });

        // Popup
        const filteredFps = bandFootprints;
        const fpBands = [...new Set(filteredFps.map(fp => fp.band))];

        const popupContent = L.DomUtil.create('div');
        popupContent.style.cssText = 'color:#f1f5f9;min-width:220px;max-width:320px;';
        popupContent.innerHTML = `
          <div style="display:flex;align-items:center;gap:6px;">
            <strong style="font-size:13px;">${sat.name}</strong>
            <span style="display:inline-block;padding:1px 6px;border-radius:4px;font-size:10px;background:${healthColor};color:#fff;">${getHealthLabel(sat.health_score || 50)}</span>
          </div>
          <hr style="border-color:#334155;margin:6px 0;"/>
          <div style="font-size:11px;line-height:1.6;color:#94a3b8;">
            <b style="color:#cbd5e1;">Position:</b> ${sat.orbital_position_text || '—'}<br/>
            <b style="color:#cbd5e1;">Operator:</b> ${sat.operator || '—'}<br/>
            <b style="color:#cbd5e1;">Status:</b> ${isInclined ? '⚠ Inclined' : (sat.status || '—')}<br/>
            <b style="color:#cbd5e1;">EOL:</b> <span style="color:${(sat.health_score || 50) <= 25 ? '#ef4444' : '#94a3b8'}">${sat.expected_eol || 'Unknown'}</span><br/>
            <b style="color:#cbd5e1;">Health:</b> ${sat.health_score ?? '—'}/100<br/>
            <b style="color:#cbd5e1;">Customers:</b> <span style="color:${customerCount > 0 ? '#22c55e' : '#64748b'}">${customerCount}</span>
            ${fpBands.length > 0 ? ` · <b style="color:#cbd5e1;">Bands:</b> ${fpBands.join(', ')}` : ''}
          </div>
          ${filteredFps.length > 0 ? `<div style="margin-top:6px;"><b style="color:#cbd5e1;font-size:11px;">Beams (${filteredFps.length}): ${Object.entries(filteredFps.reduce((acc: Record<string, number>, fp) => { acc[fp.band] = (acc[fp.band] || 0) + 1; return acc; }, {})).map(([b, c]) => `${c} ${b}`).join(', ')}</b></div>` : ''}
          <div style="margin-top:8px;text-align:center;">
            <a href="/satellites/${sat.id}" style="color:#60a5fa;font-size:11px;text-decoration:none;">View full details →</a>
          </div>
        `;

        // "Show HD Beam Maps" button
        if (hasTileFootprints && filteredFps.length > 0) {
          const btnContainer = L.DomUtil.create('div', '', popupContent);
          btnContainer.style.cssText = 'margin-top:6px;text-align:center;';
          const btn = L.DomUtil.create('button', '', btnContainer);
          btn.style.cssText = 'background:#1e40af;color:white;border:none;padding:5px 14px;border-radius:4px;font-size:11px;cursor:pointer;';
          btn.textContent = (isSelected ? '✕ Hide' : '🗺 Show') + ' HD Beam Maps';
          L.DomEvent.on(btn, 'click', (e: any) => {
            L.DomEvent.stopPropagation(e);
            toggleSatelliteTiles(sat.id);
          });
        }

        marker.bindPopup(popupContent, { maxWidth: 340, className: 'dark-popup' });
        layersRef.current.push(marker);
      }
    });

    // Add ground station markers
    if (showStations && groundStations) {
      groundStations.forEach((gs, i) => {
        const marker = L.marker([gs.lat, gs.lon], {
          icon: L.divIcon({
            className: 'ground-station-marker',
            html: `<div style="
              background: #ef4444;color: white;border-radius: 50%;
              width: 28px;height: 28px;display: flex;align-items: center;
              justify-content: center;font-size: 12px;font-weight: bold;
              border: 2px solid white;box-shadow: 0 2px 8px rgba(0,0,0,0.5);
            ">${i + 1}</div>`,
            iconSize: [28, 28],
            iconAnchor: [14, 14],
          }),
        }).addTo(mapInstance.current);

        marker.bindPopup(`
          <div style="color: #f1f5f9;">
            <strong>${gs.name}</strong><br/>
            <span style="color: #94a3b8;">Lat: ${gs.lat.toFixed(2)}°, Lon: ${gs.lon.toFixed(2)}°</span><br/>
            <span style="color: #94a3b8;">Satellites: ${gs.satellite_count}</span><br/>
            <div style="margin-top: 4px; font-size: 11px; color: #64748b;">
              ${gs.satellites_visible.slice(0, 5).join(', ')}
              ${gs.satellites_visible.length > 5 ? ` +${gs.satellites_visible.length - 5} more` : ''}
            </div>
          </div>
        `);

        layersRef.current.push(marker);
      });
    }
  }, [satellites, groundStations, selectedBand, showStations, showFootprints, loaded, selectedSatId, toggleSatelliteTiles]);

  // Get the selected satellite for the info panel
  const selectedSat = selectedSatId ? satellites.find((s) => s.id === selectedSatId) : null;

  // Band counts for filter badges
  const bandCounts = satellites.reduce(
    (acc, sat) => {
      (sat.footprints || []).forEach((fp) => {
        acc[fp.band] = (acc[fp.band] || 0) + 1;
      });
      return acc;
    },
    {} as Record<string, number>
  );

  if (!loaded) {
    return (
      <div className="h-[650px] rounded-lg bg-slate-800 flex items-center justify-center">
        <p className="text-slate-400 animate-crawl">Loading map...</p>
      </div>
    );
  }

  return (
    <div>
      {/* Map Controls */}
      <div className="flex flex-wrap gap-3 mb-4 items-center">
        {/* Band Filter */}
        <div className="flex gap-0.5 rounded-lg bg-slate-800/80 p-1 border border-slate-700/50">
          {[
            { key: 'all', label: 'All Bands', count: Object.values(bandCounts).reduce((a, b) => a + b, 0) },
            { key: 'C', label: 'C-band', count: bandCounts['C'] || 0 },
            { key: 'Ku', label: 'Ku-band', count: bandCounts['Ku'] || 0 },
            { key: 'Ka', label: 'Ka-band', count: bandCounts['Ka'] || 0 },
          ].map((band) => (
            <button
              key={band.key}
              onClick={() => setSelectedBand(band.key)}
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition-all duration-150 flex items-center gap-1.5 ${
                selectedBand === band.key
                  ? 'bg-blue-600 text-white shadow-sm shadow-blue-500/25'
                  : 'text-slate-400 hover:text-white hover:bg-slate-700/50'
              }`}
            >
              {band.key !== 'all' && (
                <span
                  className="w-2 h-2 rounded-full"
                  style={{ background: bandColors[band.key] || '#3b82f6' }}
                />
              )}
              {band.label}
              {band.count > 0 && (
                <span className={`text-[10px] ${selectedBand === band.key ? 'text-blue-200' : 'text-slate-500'}`}>
                  {band.count.toLocaleString()}
                </span>
              )}
            </button>
          ))}
        </div>

        {/* Toggle buttons */}
        <button
          onClick={() => setShowFootprints(!showFootprints)}
          className={`btn text-xs gap-1.5 ${showFootprints ? 'btn-primary' : 'btn-secondary'}`}
        >
          <Layers className="w-3.5 h-3.5" />
          Coverage Bounds
        </button>

        <button
          onClick={() => setShowStations(!showStations)}
          className={`btn text-xs gap-1.5 ${showStations ? 'btn-primary' : 'btn-secondary'}`}
        >
          <MapPin className="w-3.5 h-3.5" />
          Ground Stations
        </button>

        {/* Search */}
        <div className="relative ml-auto">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-500 pointer-events-none" />
          <input
            type="text"
            placeholder="Search satellites..."
            value={searchQuery}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              setShowSearch(true);
            }}
            onFocus={() => setShowSearch(true)}
            className="bg-slate-800 border border-slate-700/50 rounded-lg pl-8 pr-3 py-1.5 text-xs text-white w-56 focus:outline-none focus:border-blue-500/50 focus:ring-1 focus:ring-blue-500/20 placeholder:text-slate-500 transition-all"
          />
          {showSearch && searchResults.length > 0 && (
            <div className="absolute right-0 top-full mt-1 w-80 bg-slate-800 border border-slate-700/50 rounded-lg shadow-xl z-50 max-h-80 overflow-y-auto">
              {searchResults.map((sat) => (
                <button
                  key={sat.id}
                  onClick={() => flyToSatellite(sat)}
                  className="w-full text-left px-3 py-2 hover:bg-slate-700/50 transition-colors border-b border-slate-700/30 last:border-0"
                >
                  <div className="flex items-center gap-2">
                    <span
                      className="w-2.5 h-2.5 rounded-full flex-shrink-0"
                      style={{ background: getHealthColor(sat.health_score || 50) }}
                    />
                    <span className="text-xs text-white font-medium truncate">{sat.name}</span>
                    <span className="text-xs text-slate-500 ml-auto flex-shrink-0">
                      {sat.orbital_position_text || ''}
                    </span>
                  </div>
                  <div className="text-xs text-slate-500 ml-5 mt-0.5">
                    {sat.operator || '—'} · {(sat.footprints || []).length} beams · {sat.customer_count || 0} customers
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>

        {onOptimize && (
          <button onClick={onOptimize} className="btn btn-primary text-xs gap-1.5">
            <Crosshair className="w-3.5 h-3.5" />
            Optimizer
          </button>
        )}
      </div>

      {/* Selected Satellite Beam Info Banner */}
      {selectedSat && (
        <div className="mb-3 p-3 rounded-lg border border-blue-500/20 bg-blue-500/10 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Radio className="w-4 h-4 text-blue-400" />
            <span className="text-sm font-medium text-blue-400">
              HD Beams: {selectedSat.name}
            </span>
            <span className="text-xs text-slate-400">
              {(selectedSat.footprints || []).filter(fp => isTileUrl(fp.image_url) && (selectedBand === 'all' || fp.band === selectedBand)).length} tile layers active
            </span>
          </div>
          <button
            onClick={() => toggleSatelliteTiles(selectedSat.id)}
            className="text-xs text-slate-400 hover:text-white px-2 py-1 rounded bg-slate-800/50 flex items-center gap-1"
          >
            <X className="w-3 h-3" />
            Hide beams
          </button>
        </div>
      )}

      {/* Map Container */}
      <div
        ref={mapRef}
        className="h-[650px] rounded-lg border border-slate-700/50 overflow-hidden"
        style={{ zIndex: 1 }}
      />

      {/* Close search on outside click */}
      {showSearch && (
        <div className="fixed inset-0 z-40" onClick={() => setShowSearch(false)} />
      )}

      {/* Legends */}
      <div className="mt-4 grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="card">
          <h3 className="text-sm font-medium text-slate-400 mb-2">Satellite Health</h3>
          <div className="flex flex-wrap gap-3">
            {[
              { color: '#ef4444', label: 'Critical (0-25)' },
              { color: '#f97316', label: 'Warning (26-50)' },
              { color: '#f59e0b', label: 'Watch (51-75)' },
              { color: '#22c55e', label: 'Healthy (76-100)' },
            ].map((item) => (
              <div key={item.label} className="flex items-center gap-1.5 text-xs">
                <span className="w-3 h-3 rounded-full" style={{ background: item.color }} />
                <span className="text-slate-400">{item.label}</span>
              </div>
            ))}
            <div className="flex items-center gap-1.5 text-xs">
              <span className="w-3 h-3 rounded-full border-2 border-white" style={{ background: '#f97316' }} />
              <span className="text-slate-400">Inclined Orbit</span>
            </div>
          </div>
        </div>

        <div className="card">
          <h3 className="text-sm font-medium text-slate-400 mb-2">Frequency Bands</h3>
          <div className="flex flex-wrap gap-3">
            {[
              { color: '#3b82f6', label: 'C-band' },
              { color: '#f59e0b', label: 'Ku-band' },
              { color: '#8b5cf6', label: 'Ka-band' },
            ].map((item) => (
              <div key={item.label} className="flex items-center gap-1.5 text-xs">
                <span className="w-3 h-3 rounded" style={{ background: item.color, opacity: 0.6 }} />
                <span className="text-slate-400">{item.label}</span>
              </div>
            ))}
          </div>
          <p className="text-xs text-slate-500 mt-2">
            Click a satellite marker, then &quot;Show HD Beam Maps&quot; to see coverage tiles.
          </p>
        </div>
      </div>

      {/* Ground Stations Legend */}
      {groundStations && groundStations.length > 0 && (
        <div className="mt-4 card">
          <h3 className="text-sm font-medium text-slate-400 mb-2">
            Optimal Ground Stations ({groundStations.length})
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2">
            {groundStations.map((gs, i) => (
              <div key={i} className="flex items-center gap-2 text-xs">
                <span className="w-5 h-5 rounded-full bg-red-500 text-white flex items-center justify-center text-xs font-bold">
                  {i + 1}
                </span>
                <span className="text-white">{gs.name}</span>
                <span className="text-slate-500">({gs.satellite_count} sats)</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
