import { useMemo } from 'react';
import type {
  CityInfo,
  DrainageNetwork,
  SimulationInput,
  SimulationResult,
  WeatherData,
} from '../types/drainage';
import { PlotlyChart } from './PlotlyChart';

interface DashboardViewProps {
  city: CityInfo;
  weather: WeatherData | null;
  weatherLoading: boolean;
  weatherError: string | null;
  network: DrainageNetwork;
  simulation: SimulationResult;
  simMode: 'live-weather' | 'custom-rainfall';
  onChangeSimMode: (mode: 'live-weather' | 'custom-rainfall') => void;
  customPeakMmHr: number;
  onChangeCustomPeakMmHr: (val: number) => void;
  customDurationHrs: number;
  onChangeCustomDurationHrs: (val: number) => void;
  onChangeNetworkParams: (catchmentSqM: number, runoffCoeff: number) => void;
  onNavigateTab: (tab: 'map' | 'network' | 'risk' | 'research') => void;
}

export function DashboardView({
  city,
  weather,
  weatherLoading,
  weatherError,
  network,
  simulation,
  simMode,
  onChangeSimMode,
  customPeakMmHr,
  onChangeCustomPeakMmHr,
  customDurationHrs,
  onChangeCustomDurationHrs,
  onChangeNetworkParams,
  onNavigateTab,
}: DashboardViewProps) {
  const hourlySlice = useMemo(() => {
    if (!weather?.hourly?.length) return [];
    const nowPrefix = weather.current.localTimeIso.slice(0, 13);
    const idx = weather.hourly.findIndex((h) => h.time.startsWith(nowPrefix));
    const start = idx >= 0 ? Math.max(0, idx - 12) : Math.max(0, weather.hourly.length - 48);
    return weather.hourly.slice(start, start + 36);
  }, [weather]);

  const dailySlice = useMemo(() => {
    if (!weather?.daily?.length) return [];
    return weather.daily.slice(-10);
  }, [weather]);

  const nodeSeriesList = Object.values(simulation.nodeResults);

  return (
    <div className="space-y-6">
      {/* Operating Mode & Simulation Driver Strip */}
      <section className="bg-white border border-[#DCE6F0] rounded-xl p-5">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div>
            <p className="font-mono text-[11px] uppercase tracking-wider text-[#1677D2] mb-1">
              Live Rainfall-to-Drainage Pipeline · {city.name}
            </p>
            <h1 className="font-display text-2xl font-bold text-[#153B63] tracking-tight">
              Urban Hydrological Intelligence & Simulation Overview
            </h1>
            <p className="text-sm text-slate-600 mt-1">
              Real meteorological feeds are strictly separated from mathematical drainage simulations. Select an operating driver below to compute runoff, junction heads, and overload risks.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <div className="flex items-center p-1 bg-[#F5F9FC] border border-[#DCE6F0] rounded-lg">
              <button
                type="button"
                onClick={() => onChangeSimMode('live-weather')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap transition-colors ${
                  simMode === 'live-weather'
                    ? 'bg-[#1677D2] text-white'
                    : 'text-[#153B63] hover:bg-white'
                }`}
              >
                Mode A: Real Weather Driven
              </button>
              <button
                type="button"
                onClick={() => onChangeSimMode('custom-rainfall')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap transition-colors ${
                  simMode === 'custom-rainfall'
                    ? 'bg-[#153B63] text-white'
                    : 'text-[#153B63] hover:bg-white'
                }`}
              >
                Mode B: Custom Rainfall
              </button>
            </div>
            <button
              type="button"
              onClick={() => onNavigateTab('map')}
              className="px-3.5 py-2 text-xs font-medium bg-[#20A995] hover:bg-[#198E7D] text-white rounded-lg whitespace-nowrap transition-colors"
            >
              Open Live City Map
            </button>
          </div>
        </div>

        {/* Catchment & Mode B Parameter Controls */}
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mt-5 pt-4 border-t border-slate-100">
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              Catchment Area (m²)
            </label>
            <input
              type="number"
              min={1000}
              max={50000000}
              step={10000}
              value={network.catchmentAreaSqM}
              onChange={(e) =>
                onChangeNetworkParams(
                  Math.max(1000, Number(e.target.value) || 1000),
                  network.runoffCoefficient
                )
              }
              className="w-full px-3 py-1.5 text-sm font-mono tabular-nums bg-[#F5F9FC] border border-[#DCE6F0] rounded-lg text-[#153B63]"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              Runoff Coefficient C ({network.runoffCoefficient.toFixed(2)})
            </label>
            <input
              type="range"
              min={0.15}
              max={0.95}
              step={0.05}
              value={network.runoffCoefficient}
              onChange={(e) =>
                onChangeNetworkParams(network.catchmentAreaSqM, Number(e.target.value))
              }
              className="w-full accent-[#1677D2] mt-2"
            />
          </div>

          {simMode === 'custom-rainfall' ? (
            <>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Hypothetical Peak Intensity ({customPeakMmHr} mm/hr)
                </label>
                <input
                  type="range"
                  min={5}
                  max={150}
                  step={5}
                  value={customPeakMmHr}
                  onChange={(e) => onChangeCustomPeakMmHr(Number(e.target.value))}
                  className="w-full accent-[#153B63] mt-2"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Storm Duration ({customDurationHrs} hours)
                </label>
                <input
                  type="range"
                  min={3}
                  max={24}
                  step={1}
                  value={customDurationHrs}
                  onChange={(e) => onChangeCustomDurationHrs(Number(e.target.value))}
                  className="w-full accent-[#153B63] mt-2"
                />
              </div>
            </>
          ) : (
            <div className="md:col-span-2 flex items-center justify-between bg-[#F5F9FC] border border-[#DCE6F0] rounded-lg px-4 py-2.5">
              <div>
                <div className="font-mono text-[11px] text-[#21966B] font-semibold">
                  ● LIVE / FORECAST INPUT ACTIVE
                </div>
                <div className="text-xs text-slate-600 mt-0.5">
                  Driving ODE water balance using next 24h Open-Meteo precipitation series for {city.name}.
                </div>
              </div>
              <span className="font-mono text-xs font-semibold text-[#153B63] tabular-nums shrink-0 ml-3">
                {simulation.cumulativeRainfallMm.toFixed(1)} mm / 24h
              </span>
            </div>
          )}
        </div>
      </section>

      {/* Stale or Error Alert */}
      {(weatherError || weather?.stale) && (
        <div className="bg-[#FFF9EB] border border-[#E7A23B] rounded-xl px-4 py-3 text-sm text-[#153B63]">
          <span className="font-mono text-xs font-semibold text-[#B45309] mr-2">
            {weather?.stale ? 'STALE CACHE NOTICE' : 'PROVIDER NOTICE'}
          </span>
          {weather?.unavailableReason || weatherError}
        </div>
      )}

      {/* Row 1: LIVE Weather Observations */}
      <div>
        <div className="flex items-center justify-between mb-3">
          <h2 className="font-display text-base font-bold text-[#153B63]">
            Live Weather & Rainfall Observations
          </h2>
          <span className="font-mono text-[11px] text-slate-500">
            {weather ? `${weather.source} · Last updated ${new Date(weather.fetchedAt).toLocaleTimeString()}` : 'Loading...'}
          </span>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-4 xl:grid-cols-6 gap-4">
          <div className="bg-white border border-[#DCE6F0] rounded-xl p-4">
            <div className="font-mono text-[11px] text-[#21966B] font-semibold mb-1">● LIVE · TEMP</div>
            <div className="font-mono text-2xl font-bold text-[#153B63] tabular-nums">
              {weatherLoading && !weather ? '--' : weather?.current.temperatureC !== null && weather?.current.temperatureC !== undefined ? `${weather.current.temperatureC.toFixed(1)} °C` : 'N/A'}
            </div>
            <div className="text-xs text-slate-500 mt-1 truncate">
              {weather?.current.weatherLabel || 'Fetching condition'}
            </div>
          </div>

          <div className="bg-white border border-[#DCE6F0] rounded-xl p-4">
            <div className="font-mono text-[11px] text-[#21966B] font-semibold mb-1">● LIVE · RAINFALL</div>
            <div className="font-mono text-2xl font-bold text-[#1677D2] tabular-nums">
              {weatherLoading && !weather ? '--' : weather?.current.rainMm !== null && weather?.current.rainMm !== undefined ? `${weather.current.rainMm.toFixed(1)} mm` : 'N/A'}
            </div>
            <div className="text-xs text-slate-500 mt-1">
              Last 1h: {weather?.lastHourRainMm !== null && weather?.lastHourRainMm !== undefined ? `${weather.lastHourRainMm} mm` : 'N/A'}
            </div>
          </div>

          <div className="bg-white border border-[#DCE6F0] rounded-xl p-4">
            <div className="font-mono text-[11px] text-[#21966B] font-semibold mb-1">● LIVE · 24H RAIN</div>
            <div className="font-mono text-2xl font-bold text-[#153B63] tabular-nums">
              {weatherLoading && !weather ? '--' : weather?.last24HoursRainMm !== null && weather?.last24HoursRainMm !== undefined ? `${weather.last24HoursRainMm.toFixed(1)} mm` : 'N/A'}
            </div>
            <div className="text-xs text-slate-500 mt-1">Past 24h observed sum</div>
          </div>

          <div className="bg-white border border-[#DCE6F0] rounded-xl p-4">
            <div className="font-mono text-[11px] text-[#21966B] font-semibold mb-1">● LIVE · HUMIDITY</div>
            <div className="font-mono text-2xl font-bold text-[#153B63] tabular-nums">
              {weatherLoading && !weather ? '--' : weather?.current.humidityPct !== null && weather?.current.humidityPct !== undefined ? `${weather.current.humidityPct}%` : 'N/A'}
            </div>
            <div className="text-xs text-slate-500 mt-1">
              Cloud cover: {weather?.current.cloudCoverPct ?? 'N/A'}%
            </div>
          </div>

          <div className="bg-white border border-[#DCE6F0] rounded-xl p-4">
            <div className="font-mono text-[11px] text-[#21966B] font-semibold mb-1">● LIVE · WIND</div>
            <div className="font-mono text-2xl font-bold text-[#153B63] tabular-nums">
              {weatherLoading && !weather ? '--' : weather?.current.windSpeedKmh !== null && weather?.current.windSpeedKmh !== undefined ? `${weather.current.windSpeedKmh.toFixed(1)} km/h` : 'N/A'}
            </div>
            <div className="text-xs text-slate-500 mt-1 font-mono tabular-nums">
              Dir: {weather?.current.windDirectionDeg ?? 'N/A'}°
            </div>
          </div>

          <div className="bg-white border border-[#DCE6F0] rounded-xl p-4">
            <div className="font-mono text-[11px] text-[#1677D2] font-semibold mb-1">◆ FORECAST · PROB</div>
            <div className="font-mono text-2xl font-bold text-[#153B63] tabular-nums">
              {hourlySlice[12]?.precipitationProbPct !== null && hourlySlice[12]?.precipitationProbPct !== undefined
                ? `${hourlySlice[12].precipitationProbPct}%`
                : 'N/A'}
            </div>
            <div className="text-xs text-slate-500 mt-1">Next-hour precip prob.</div>
          </div>
        </div>
      </div>

      {/* Row 2: SIMULATED Drainage Metrics */}
      <div>
        <div className="flex items-center justify-between mb-3">
          <h2 className="font-display text-base font-bold text-[#153B63]">
            Virtual Drainage Network Simulation Output
          </h2>
          <span className="font-mono text-[11px] text-[#1677D2]">
            ▲ SIMULATED ({simulation.dataSourceTag}) · {network.name}
          </span>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-4">
          <div className="bg-white border border-[#DCE6F0] rounded-xl p-4">
            <div className="font-mono text-[11px] text-[#1677D2] font-semibold mb-1">▲ SIMULATED · NODES</div>
            <div className="font-mono text-2xl font-bold text-[#153B63] tabular-nums">
              {network.nodes.length}
            </div>
            <div className="text-xs text-slate-500 mt-1">
              {network.edges.length} connected pipes
            </div>
          </div>

          <div className="bg-white border border-[#DCE6F0] rounded-xl p-4">
            <div className="font-mono text-[11px] text-[#1677D2] font-semibold mb-1">▲ SIMULATED · RUNOFF</div>
            <div className="font-mono text-2xl font-bold text-[#1677D2] tabular-nums">
              {simulation.totalRunoffM3.toLocaleString()} <span className="text-xs font-normal text-slate-500">m³</span>
            </div>
            <div className="text-xs text-slate-500 mt-1">V = d × A × C</div>
          </div>

          <div className="bg-white border border-[#DCE6F0] rounded-xl p-4">
            <div className="font-mono text-[11px] text-[#1677D2] font-semibold mb-1">▲ SIMULATED · PEAK LEVEL</div>
            <div className="font-mono text-2xl font-bold text-[#153B63] tabular-nums">
              {simulation.peakWaterLevelM.toFixed(2)} <span className="text-xs font-normal text-slate-500">m</span>
            </div>
            <div className="text-xs text-slate-500 mt-1">Max junction head</div>
          </div>

          <div className="bg-white border border-[#DCE6F0] rounded-xl p-4">
            <div className="font-mono text-[11px] text-[#E7A23B] font-semibold mb-1">▲ SIMULATED · OVERLOAD</div>
            <div
              className={`font-mono text-2xl font-bold tabular-nums ${
                simulation.overloadedNodeIds.length > 0 ? 'text-[#DC5555]' : 'text-[#21966B]'
              }`}
            >
              {simulation.overloadedNodeIds.length}
            </div>
            <div className="text-xs text-slate-500 mt-1">Surcharged junctions</div>
          </div>

          <div className="bg-white border border-[#DCE6F0] rounded-xl p-4">
            <div className="font-mono text-[11px] text-[#DC5555] font-semibold mb-1">▲ SIMULATED · BLOCKED</div>
            <div
              className={`font-mono text-2xl font-bold tabular-nums ${
                simulation.blockedEdgeIds.length > 0 ? 'text-[#DC5555]' : 'text-[#153B63]'
              }`}
            >
              {simulation.blockedEdgeIds.length}
            </div>
            <div className="text-xs text-slate-500 mt-1">
              {simulation.bottleneckEdgeIds.length} pipe bottlenecks
            </div>
          </div>

          <div className="bg-white border border-[#DCE6F0] rounded-xl p-4">
            <div className="font-mono text-[11px] text-[#20A995] font-semibold mb-1">▲ SIMULATED · BALANCE</div>
            <div className="font-mono text-2xl font-bold text-[#153B63] tabular-nums">
              {simulation.totalOutflowM3.toLocaleString()} <span className="text-xs font-normal text-slate-500">m³</span>
            </div>
            <div className="text-xs text-slate-500 mt-1">Outfall discharge integral</div>
          </div>
        </div>
      </div>

      {/* Multi-Source Data Attribution: IMD & NASA GPM */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-white border border-[#DCE6F0] rounded-xl p-4">
          <div className="flex items-center justify-between mb-1">
            <span className="font-mono text-[11px] font-semibold text-[#153B63]">
              INDIA METEOROLOGICAL DEPARTMENT (IMD) FEED
            </span>
            <span
              className={`font-mono text-[11px] font-semibold ${
                weather?.imdStatus.available ? 'text-[#21966B]' : 'text-slate-500'
              }`}
            >
              {weather?.imdStatus.available ? '● ACTIVE' : '○ FALLBACK ACTIVE'}
            </span>
          </div>
          <p className="text-xs text-slate-600">{weather?.imdStatus.note || 'Checking IMD feed status...'}</p>
        </div>

        <div className="bg-white border border-[#DCE6F0] rounded-xl p-4">
          <div className="flex items-center justify-between mb-1">
            <span className="font-mono text-[11px] font-semibold text-[#153B63]">
              NASA GPM / MERRA-2 REGIONAL PRECIPITATION
            </span>
            <span
              className={`font-mono text-[11px] font-semibold ${
                weather?.nasaGpmStatus.available ? 'text-[#20A995]' : 'text-slate-500'
              }`}
            >
              {weather?.nasaGpmStatus.available ? '▣ HISTORICAL / REGIONAL GRID' : '○ UNAVAILABLE'}
            </span>
          </div>
          <p className="text-xs text-slate-600">
            {weather?.nasaGpmStatus.resolutionNote} · {weather?.nasaGpmStatus.latencyNote}
          </p>
        </div>
      </div>

      {/* Core Live & Simulation Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white border border-[#DCE6F0] rounded-xl p-5">
          <div className="flex items-center justify-between mb-2">
            <div>
              <span className="font-mono text-[11px] text-[#21966B] font-semibold">
                ● LIVE + ◆ FORECAST · Open-Meteo
              </span>
              <h3 className="font-display text-sm font-bold text-[#153B63]">
                Hourly Rainfall (mm) & Precipitation Probability (%)
              </h3>
            </div>
          </div>
          <PlotlyChart
            height={280}
            data={[
              {
                x: hourlySlice.map((h) => h.time.slice(5, 16).replace('T', ' ')),
                y: hourlySlice.map((h) => h.precipitationMm),
                type: 'bar',
                name: 'Precipitation (mm)',
                marker: { color: '#1677D2' },
              },
              {
                x: hourlySlice.map((h) => h.time.slice(5, 16).replace('T', ' ')),
                y: hourlySlice.map((h) => h.precipitationProbPct ?? 0),
                type: 'scatter',
                mode: 'lines',
                name: 'Probability (%)',
                yaxis: 'y2',
                line: { color: '#37BFD3', width: 2 },
              },
            ]}
            layout={{
              yaxis: { title: { text: 'mm' } },
              yaxis2: { title: { text: '%' }, overlaying: 'y', side: 'right', range: [0, 100] },
              legend: { orientation: 'h', y: 1.14 },
            }}
          />
        </div>

        <div className="bg-white border border-[#DCE6F0] rounded-xl p-5">
          <div className="flex items-center justify-between mb-2">
            <div>
              <span className="font-mono text-[11px] text-[#1677D2] font-semibold">
                ● LIVE + ▣ HISTORICAL + ◆ FORECAST
              </span>
              <h3 className="font-display text-sm font-bold text-[#153B63]">
                Daily Rainfall Trend vs NASA Regional Grid (mm/day)
              </h3>
            </div>
            <button
              type="button"
              onClick={() => onNavigateTab('research')}
              className="text-xs font-medium text-[#1677D2] hover:underline"
            >
              Historical Search
            </button>
          </div>
          <PlotlyChart
            height={280}
            data={[
              {
                x: dailySlice.map((d) => d.date),
                y: dailySlice.map((d) => d.precipitationSumMm),
                type: 'bar',
                name: 'Open-Meteo Daily (mm)',
                marker: { color: '#20A995' },
              },
              ...(weather?.nasaGpmStatus.available
                ? [
                    {
                      x: weather.nasaGpmStatus.recentDailySeries.map((p) => p.date),
                      y: weather.nasaGpmStatus.recentDailySeries.map((p) => p.precipitationMm),
                      type: 'scatter' as const,
                      mode: 'lines+markers' as const,
                      name: 'NASA Regional Grid (mm)',
                      line: { color: '#153B63', width: 2, dash: 'dot' as const },
                    },
                  ]
                : []),
            ]}
            layout={{
              yaxis: { title: { text: 'mm / day' } },
              legend: { orientation: 'h', y: 1.14 },
            }}
          />
        </div>

        <div className="bg-white border border-[#DCE6F0] rounded-xl p-5">
          <div className="flex items-center justify-between mb-2">
            <div>
              <span className="font-mono text-[11px] text-[#1677D2] font-semibold">
                ▲ SIMULATED · dh/dt = (Qin - Qout)/A
              </span>
              <h3 className="font-display text-sm font-bold text-[#153B63]">
                Water Level vs Time at Virtual Junctions (m)
              </h3>
            </div>
            <button
              type="button"
              onClick={() => onNavigateTab('network')}
              className="text-xs font-medium text-[#1677D2] hover:underline"
            >
              Edit Network
            </button>
          </div>
          <PlotlyChart
            height={280}
            data={nodeSeriesList.map((nr) => ({
              x: simulation.timestamps,
              y: nr.levelsM,
              type: 'scatter',
              mode: 'lines',
              name: nr.label,
              line: { width: 2 },
            }))}
            layout={{
              yaxis: { title: { text: 'Water Head (m)' } },
              legend: { orientation: 'h', y: 1.18 },
            }}
          />
        </div>

        <div className="bg-white border border-[#DCE6F0] rounded-xl p-5">
          <div className="flex items-center justify-between mb-2">
            <div>
              <span className="font-mono text-[11px] text-[#1677D2] font-semibold">
                ▲ SIMULATED · Trapezoidal Integration
              </span>
              <h3 className="font-display text-sm font-bold text-[#153B63]">
                Catchment Runoff Volume (m³) & Inflow vs Outflow (m³/s)
              </h3>
            </div>
            <button
              type="button"
              onClick={() => onNavigateTab('risk')}
              className="text-xs font-medium text-[#1677D2] hover:underline"
            >
              Flood Screening
            </button>
          </div>
          <PlotlyChart
            height={280}
            data={[
              {
                x: simulation.timestamps,
                y: simulation.runoffVolumeStepM3,
                type: 'bar',
                name: 'Runoff Volume (m³)',
                marker: { color: 'rgba(55, 191, 211, 0.55)' },
              },
              {
                x: simulation.timestamps,
                y: simulation.systemInflowM3s,
                type: 'scatter',
                mode: 'lines',
                name: 'Inflow Qin (m³/s)',
                yaxis: 'y2',
                line: { color: '#1677D2', width: 2.2 },
              },
              {
                x: simulation.timestamps,
                y: simulation.systemOutflowM3s,
                type: 'scatter',
                mode: 'lines',
                name: 'Outfall Qout (m³/s)',
                yaxis: 'y2',
                line: { color: '#21966B', width: 2.2, dash: 'dash' },
              },
            ]}
            layout={{
              yaxis: { title: { text: 'm³ / step' } },
              yaxis2: { title: { text: 'm³/s' }, overlaying: 'y', side: 'right' },
              legend: { orientation: 'h', y: 1.16 },
            }}
          />
        </div>
      </div>
    </div>
  );
}
