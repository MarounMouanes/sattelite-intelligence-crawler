/**
 * Export utilities for CSV, Excel, and JSON
 */

import * as XLSX from 'xlsx';
import { Satellite, Customer, Footprint, GroundStation } from '@/types';

/**
 * Export satellites to CSV string
 */
export function satellitesToCsv(satellites: Satellite[]): string {
  const headers = [
    'Name', 'Operator', 'Orbital Position', 'Status', 'Launch Date',
    'Expected EOL', 'Is Inclined', 'Design Life (Years)', 'Bands',
    'Health Score', 'Country', 'NORAD ID', 'Notes'
  ];

  const rows = satellites.map((s) => [
    s.name,
    s.operator || '',
    s.orbital_position_text || '',
    s.status,
    s.launch_date || '',
    s.expected_eol || '',
    s.is_inclined ? 'Yes' : 'No',
    s.design_life_years?.toString() || '',
    (s.bands || []).join(', '),
    s.health_score?.toString() || '',
    s.country || '',
    s.norad_id?.toString() || '',
    s.notes || '',
  ]);

  return [headers, ...rows]
    .map((row) => row.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(','))
    .join('\n');
}

/**
 * Export customers to CSV string
 */
export function customersToCsv(
  customers: (Customer & { satellite_name?: string })[]
): string {
  const headers = [
    'Satellite', 'Customer Name', 'Type', 'Service Type',
    'Frequency (MHz)', 'Polarization', 'Source'
  ];

  const rows = customers.map((c) => [
    c.satellite_name || '',
    c.name,
    c.type || '',
    c.service_type || '',
    c.frequency_mhz?.toString() || '',
    c.polarization || '',
    c.source || '',
  ]);

  return [headers, ...rows]
    .map((row) => row.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(','))
    .join('\n');
}

/**
 * Export data to Excel workbook buffer
 */
export function toExcelBuffer(
  satellites: Satellite[],
  customers?: (Customer & { satellite_name?: string })[],
  groundStations?: GroundStation[]
): Buffer {
  const wb = XLSX.utils.book_new();

  // Satellites sheet
  const satData = satellites.map((s) => ({
    Name: s.name,
    Operator: s.operator || '',
    'Orbital Position': s.orbital_position_text || '',
    Status: s.status,
    'Launch Date': s.launch_date || '',
    'Expected EOL': s.expected_eol || '',
    'Inclined Orbit': s.is_inclined ? 'Yes' : 'No',
    'Design Life (Years)': s.design_life_years || '',
    Bands: (s.bands || []).join(', '),
    'Health Score': s.health_score || '',
    Country: s.country || '',
    'NORAD ID': s.norad_id || '',
    Notes: s.notes || '',
  }));
  const satSheet = XLSX.utils.json_to_sheet(satData);

  // Auto-size columns
  const satCols = Object.keys(satData[0] || {}).map((key) => ({
    wch: Math.max(key.length, 15),
  }));
  satSheet['!cols'] = satCols;

  XLSX.utils.book_append_sheet(wb, satSheet, 'Satellites');

  // Customers sheet
  if (customers && customers.length > 0) {
    const custData = customers.map((c) => ({
      Satellite: c.satellite_name || '',
      Customer: c.name,
      Type: c.type || '',
      'Service Type': c.service_type || '',
      'Frequency (MHz)': c.frequency_mhz || '',
      Polarization: c.polarization || '',
      Source: c.source || '',
    }));
    const custSheet = XLSX.utils.json_to_sheet(custData);
    XLSX.utils.book_append_sheet(wb, custSheet, 'Customers');
  }

  // Ground Stations sheet
  if (groundStations && groundStations.length > 0) {
    const gsData = groundStations.map((gs) => ({
      'Station Name': gs.name,
      Latitude: gs.lat,
      Longitude: gs.lon,
      'Satellites Visible': gs.satellite_count,
      'Satellite Names': gs.satellites_visible.join(', '),
    }));
    const gsSheet = XLSX.utils.json_to_sheet(gsData);
    XLSX.utils.book_append_sheet(wb, gsSheet, 'Ground Stations');
  }

  // Write to buffer
  const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
  return Buffer.from(buf);
}

/**
 * Generate a summary report object
 */
export function generateSummary(
  satellites: Satellite[],
  customers: Customer[],
  groundStations?: GroundStation[]
) {
  const active = satellites.filter((s) => s.status === 'active');
  const inclined = satellites.filter((s) => s.is_inclined);
  const nearEol = satellites.filter((s) => {
    if (!s.expected_eol) return false;
    const eol = new Date(s.expected_eol);
    const twoYears = new Date();
    twoYears.setFullYear(twoYears.getFullYear() + 2);
    return eol <= twoYears;
  });

  return {
    totalSatellites: satellites.length,
    activeSatellites: active.length,
    inclinedSatellites: inclined.length,
    approachingEol: nearEol.length,
    totalCustomers: customers.length,
    uniqueCustomers: new Set(customers.map((c) => c.name)).size,
    groundStations: groundStations?.length || 0,
    operators: [...new Set(satellites.map((s) => s.operator).filter(Boolean))],
    bandDistribution: {
      C: satellites.filter((s) => s.bands?.includes('C')).length,
      Ku: satellites.filter((s) => s.bands?.includes('Ku')).length,
      Ka: satellites.filter((s) => s.bands?.includes('Ka')).length,
    },
  };
}
