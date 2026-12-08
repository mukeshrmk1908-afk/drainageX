import { jsPDF } from 'jspdf';
import type { CityInfo, DrainageNetwork, SimulationResult, WeatherData } from '../types/drainage';

export function exportEngineeringPdfReport(params: {
  city: CityInfo;
  weather: WeatherData | null;
  network: DrainageNetwork;
  simulation: SimulationResult;
}) {
  const { city, weather, network, simulation } = params;
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  let y = 48;

  const ensureSpace = (needed = 40) => {
    if (y + needed > pageHeight - 48) {
      doc.addPage();
      y = 48;
    }
  };

  const addHeading = (title: string) => {
    ensureSpace(34);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.setTextColor(21, 59, 99);
    doc.text(title, 44, y);
    y += 6;
    doc.setDrawColor(22, 119, 210);
    doc.setLineWidth(0.8);
    doc.line(44, y, pageWidth - 44, y);
    y += 16;
  };

  const addLine = (text: string, mono = false, color: [number, number, number] = [30, 41, 59]) => {
    ensureSpace(18);
    doc.setFont(mono ? 'courier' : 'helvetica', 'normal');
    doc.setFontSize(9.5);
    doc.setTextColor(...color);
    const wrapped = doc.splitTextToSize(text, pageWidth - 88);
    doc.text(wrapped, 44, y);
    y += wrapped.length * 12.5 + 3;
  };

  // Header Banner
  doc.setFillColor(21, 59, 99);
  doc.rect(0, 0, pageWidth, 82, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.setTextColor(255, 255, 255);
  doc.text('DRAINAGEX — ENGINEERING ANALYSIS REPORT', 44, 36);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(186, 230, 253);
  doc.text('Understand the Flow. Predict the Risk. Prevent the Flood.', 44, 54);
  doc.text(`Generated: ${new Date().toISOString()}`, 44, 68);
  y = 104;

  // Section 1: City & Coordinates
  addHeading('1. City & Geographical Metadata');
  addLine(`Selected City: ${city.name}${city.district ? `, ${city.district}` : ''}, ${city.state}, ${city.country}`);
  addLine(`Coordinates: ${city.latitude.toFixed(4)} deg N/S, ${city.longitude.toFixed(4)} deg E/W | Time Zone: ${city.timezone}`);
  addLine(`Reference Elevation: ${weather?.elevationM ?? city.elevationM ?? 'Unavailable'} m ASL`);

  // Section 2: Observed & Forecast Weather Data
  addHeading('2. Weather Observations & Forecast Summary (ACTUAL DATA)');
  if (weather) {
    addLine(`Primary Provider: ${weather.source} | Last Updated: ${weather.fetchedAt} | Stale: ${weather.stale ? 'YES (cached)' : 'NO (live)'}`);
    addLine(
      `Current Conditions: ${weather.current.weatherLabel} | Temp: ${weather.current.temperatureC ?? 'N/A'} C | Rain: ${
        weather.current.rainMm ?? 'N/A'
      } mm | Humidity: ${weather.current.humidityPct ?? 'N/A'}% | Wind: ${weather.current.windSpeedKmh ?? 'N/A'} km/h`
    );
    addLine(
      `Observed Rainfall Totals: Last 1h = ${weather.lastHourRainMm ?? 'N/A'} mm | Last 24h = ${
        weather.last24HoursRainMm ?? 'N/A'
      } mm`
    );
    addLine(`IMD Integration Status: ${weather.imdStatus.note}`);
    addLine(`NASA GPM / Regional Grid: ${weather.nasaGpmStatus.resolutionNote} (${weather.nasaGpmStatus.latencyNote})`);
  } else {
    addLine('Live weather data was unavailable at report export time.');
  }

  // Section 3: Virtual Drainage Network & Matrix Algebra
  addHeading('3. Virtual Drainage Network & Adjacency Matrix (SIMULATED MODEL)');
  addLine(`Network Design: ${network.name} | Catchment Area: ${network.catchmentAreaSqM.toLocaleString()} m^2 | Runoff Coeff C: ${network.runoffCoefficient}`);
  addLine(
    `Topology: ${network.nodes.length} nodes, ${network.edges.length} pipes, ${simulation.matrixAnalysis.connectedComponents.length} connected component(s), ${simulation.matrixAnalysis.isolatedNodeIds.length} isolated node(s)`
  );
  addLine(`Adjacency Matrix A (${simulation.matrixAnalysis.nodeIds.join(', ')}):`);
  simulation.matrixAnalysis.adjacency.forEach((row, idx) => {
    const label = simulation.matrixAnalysis.nodeIds[idx].padEnd(4, ' ');
    addLine(`  ${label} [ ${row.join('  ')} ]`, true);
  });

  // Section 4: Mathematical Equations & Integration
  addHeading('4. Mathematical Model & SI Hydraulic Calculations');
  addLine('Runoff Volume: V_runoff = (Rainfall_depth_m) * Catchment_area_m2 * C_runoff', true);
  addLine('Water Balance ODE: dh_i/dt = (Q_in,i - Q_out,i) / A_i  (Sub-stepped numerical solver)', true);
  addLine('Numerical Integration: Trapezoidal rule over simulation horizon', true);
  addLine(
    `Simulation Mode: ${simulation.mode.toUpperCase()} (${simulation.dataSourceTag}) | Cumulative Rainfall: ${simulation.cumulativeRainfallMm} mm`
  );
  addLine(
    `Total Runoff Volume: ${simulation.totalRunoffM3.toLocaleString()} m^3 | Total Inflow: ${simulation.totalInflowM3.toLocaleString()} m^3 | Total Outflow: ${simulation.totalOutflowM3.toLocaleString()} m^3`
  );
  addLine(`Peak Junction Water Level: ${simulation.peakWaterLevelM} m`);

  // Section 5: Junction Levels & Overload Locations
  addHeading('5. Simulated Node Levels & Overload Screening');
  Object.values(simulation.nodeResults).forEach((nr) => {
    const color: [number, number, number] =
      nr.risk === 'High' ? [185, 28, 28] : nr.risk === 'Moderate' ? [180, 83, 9] : [21, 128, 61];
    addLine(
      `${nr.label} (${nr.type}) | Peak: ${nr.peakLevelM} m / Max: ${nr.maxLevelM} m | Risk: ${nr.risk} | ${nr.reason}`,
      false,
      color
    );
  });

  // Section 6: Engineering Recommendations
  addHeading('6. Rule-Based Engineering Recommendations');
  simulation.recommendations.forEach((rec, i) => {
    addLine(`${i + 1}. [${rec.severity}] ${rec.title} — ${rec.reason}`);
    addLine(`   Action: ${rec.proposedAction} (Projected peak reduction: ~${rec.projectedPeakReductionPct}%)`);
  });

  // Section 7: Limitations & Assumptions
  addHeading('7. Limitations, Disclaimers & Assumptions');
  addLine(
    '1. Actual weather observations/forecasts (Open-Meteo / IMD / NASA POWER) are strictly separated from simulated drainage results.'
  );
  addLine(
    '2. OpenStreetMap roads and waterways depict surface geographical features only, not verified underground municipal storm drains.'
  );
  addLine(
    '3. This platform is an educational and engineering screening tool, not an official emergency flood warning system.'
  );

  doc.save(`DRAINAGEX_${city.name.replace(/\s+/g, '_')}_Report.pdf`);
}
