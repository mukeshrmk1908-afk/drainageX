import { useEffect, useMemo, useState } from 'react';
import { EXAMPLE_CITIES, createStarterNetworkForCity } from '../engine/networkPresets';
import { runHydraulicSimulation } from '../engine/mathEngine';
import { fetchCityWeather } from '../services/weatherApi';
import type { CityInfo, WeatherData } from '../types/drainage';
import { PlotlyChart } from './PlotlyChart';

interface CityComparisonViewProps {
  catchmentAreaSqM: number;
  runoffCoefficient: number;
}

export function CityComparisonView({
  catchmentAreaSqM,
  runoffCoefficient,
}: CityComparisonViewProps) {
  const [selectedCityIds, setSelectedCityIds] = useState<string[]>([
    'city-bengaluru',
    'city-chennai',
    'city-mumbai',
  ]);
  const [weatherByCityId, setWeatherByCityId] = useState<Record<string, WeatherData>>({});
  const [loading, setLoading] = useState(false);

  const selectedCities = useMemo(
    () => EXAMPLE_CITIES.filter((c) => selectedCityIds.includes(c.id)),
    [selectedCityIds]
  );

  useEffect(() => {
    let active = true;
    const loadAll = async () => {
      setLoading(true);
      try {
        const entries = await Promise.all(
          selectedCities.map(async (city) => {
            if (weatherByCityId[city.id]) {
              return [city.id, weatherByCityId[city.id]] as const;
            }
            try {
              const data = await fetchCityWeather(city);
              return [city.id, data] as const;
            } catch {
              return null;
            }
          })
        );
        if (!active) return;
        setWeatherByCityId((prev) => {
          const next = { ...prev };
          for (const entry of entries) {
            if (entry) next[entry[0]] = entry[1];
          }
          return next;
        });
      } finally {
        if (active) setLoading(false);
      }
    };
    loadAll();
    return () => {
      active = false;
    };
  }, [selectedCities]);

  const toggleCity = (city: CityInfo) => {
    setSelectedCityIds((prev) => {
      if (prev.includes(city.id)) {
        return prev.length > 2 ? prev.filter((id) => id !== city.id) : prev;
      }
      return prev.length >= 4 ? [...prev.slice(1), city.id] : [...prev, city.id];
    });
  };

  const comparisons = useMemo(() => {
    return selectedCities.map((city) => {
      const w = weatherByCityId[city.id];
      const net = {
        ...createStarterNetworkForCity(city),
        catchmentAreaSqM,
        runoffCoefficient,
      };
      const next24h = w?.hourly?.slice(-48, -24) ?? [];
      const series = next24h.length > 0 ? next24h.map((h) => h.rainMm) : Array(12).fill(0);
      const labels = next24h.length > 0 ? next24h.map((h) => h.time.slice(11, 16)) : Array.from({ length: 12 }, (_, i) => `T+${i}h`);

      const sim = runHydraulicSimulation(net, {
        mode: 'live-weather',
        dataSourceTag: 'FORECAST',
        rainfallSeriesMmHr: series,
        timeLabels: labels,
        dtSeconds: 3600,
        catchmentAreaSqM,
        runoffCoefficient,
      });

      const daily7 = w?.daily?.slice(0, 7) ?? [];
      const avg7d =
        daily7.length > 0
          ? daily7.reduce((a, d) => a + d.precipitationSumMm, 0) / daily7.length
          : 0;

      return {
        city,
        weather: w,
        avg7dMm: Number(avg7d.toFixed(2)),
        sim,
      };
    });
  }, [selectedCities, weatherByCityId, catchmentAreaSqM, runoffCoefficient]);

  return (
    <div className="space-y-5">
      <div className="bg-white border border-[#DCE6F0] rounded-xl p-5 space-y-3">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-2">
          <div>
            <span className="font-mono text-[11px] text-[#1677D2]">
              MULTI-CITY COMPARATIVE HYDROLOGY
            </span>
            <h2 className="font-display text-lg font-bold text-[#153B63]">
              City Rainfall & Virtual Catchment Comparison
            </h2>
          </div>
          {loading && <span className="font-mono text-xs text-[#1677D2]">Syncing city feeds...</span>}
        </div>

        <p className="text-xs text-slate-600">
          Select 2 to 4 cities below. Comparisons use matching Open-Meteo date ranges and identical user-defined virtual catchment parameters ({catchmentAreaSqM.toLocaleString()} m², C = {runoffCoefficient}). Actual municipal drainage infrastructure is never ranked without verified local GIS data.
        </p>

        <div className="flex flex-wrap gap-1.5 pt-1">
          {EXAMPLE_CITIES.map((city) => {
            const active = selectedCityIds.includes(city.id);
            return (
              <button
                key={city.id}
                type="button"
                onClick={() => toggleCity(city)}
                className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors ${
                  active
                    ? 'bg-[#1677D2] text-white border-[#1677D2]'
                    : 'bg-[#F5F9FC] text-[#153B63] border-[#DCE6F0] hover:bg-[#E7F1FA]'
                }`}
              >
                {city.name}
              </button>
            );
          })}
        </div>
      </div>

      {/* Comparison Matrix Table */}
      <div className="bg-white border border-[#DCE6F0] rounded-xl p-5 overflow-x-auto">
        <table className="w-full text-xs text-left border-collapse">
          <thead>
            <tr className="border-b border-[#DCE6F0] text-slate-500">
              <th className="py-2 pr-3">City</th>
              <th className="py-2 pr-3 text-right">● Temp (°C)</th>
              <th className="py-2 pr-3 text-right">● Humidity (%)</th>
              <th className="py-2 pr-3 text-right">● Last 24h Rain (mm)</th>
              <th className="py-2 pr-3 text-right">▣ 7-Day Avg (mm/d)</th>
              <th className="py-2 pr-3 text-right">▲ Sim Runoff (m³)</th>
              <th className="py-2 text-right">▲ Sim Peak Head (m)</th>
            </tr>
          </thead>
          <tbody>
            {comparisons.map(({ city, weather, avg7dMm, sim }) => (
              <tr key={city.id} className="border-b border-slate-100">
                <td className="py-2.5 pr-3 font-semibold text-[#153B63]">
                  {city.name}, {city.state}
                </td>
                <td className="py-2.5 pr-3 text-right font-mono tabular-nums">
                  {weather?.current.temperatureC !== null && weather?.current.temperatureC !== undefined
                    ? weather.current.temperatureC.toFixed(1)
                    : '--'}
                </td>
                <td className="py-2.5 pr-3 text-right font-mono tabular-nums">
                  {weather?.current.humidityPct ?? '--'}
                </td>
                <td className="py-2.5 pr-3 text-right font-mono tabular-nums">
                  {weather?.last24HoursRainMm !== null && weather?.last24HoursRainMm !== undefined
                    ? weather.last24HoursRainMm.toFixed(1)
                    : '--'}
                </td>
                <td className="py-2.5 pr-3 text-right font-mono tabular-nums">{avg7dMm.toFixed(2)}</td>
                <td className="py-2.5 pr-3 text-right font-mono tabular-nums text-[#1677D2] font-semibold">
                  {sim.totalRunoffM3.toLocaleString()}
                </td>
                <td className="py-2.5 text-right font-mono tabular-nums">
                  {sim.peakWaterLevelM.toFixed(2)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Comparative Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="bg-white border border-[#DCE6F0] rounded-xl p-5">
          <h3 className="font-display text-sm font-bold text-[#153B63] mb-2">
            Daily Rainfall Comparison (Matching Open-Meteo Window, mm)
          </h3>
          <PlotlyChart
            height={290}
            data={comparisons.map(({ city, weather }) => ({
              x: (weather?.daily ?? []).slice(-10).map((d) => d.date),
              y: (weather?.daily ?? []).slice(-10).map((d) => d.precipitationSumMm),
              type: 'scatter',
              mode: 'lines+markers',
              name: city.name,
            }))}
            layout={{
              yaxis: { title: { text: 'Daily Rainfall (mm)' } },
              legend: { orientation: 'h', y: 1.15 },
            }}
          />
        </div>

        <div className="bg-white border border-[#DCE6F0] rounded-xl p-5">
          <h3 className="font-display text-sm font-bold text-[#153B63] mb-2">
            Simulated Virtual Catchment Runoff Volume Comparison (m³)
          </h3>
          <PlotlyChart
            height={290}
            data={[
              {
                x: comparisons.map((c) => c.city.name),
                y: comparisons.map((c) => c.sim.totalRunoffM3),
                type: 'bar',
                marker: { color: ['#1677D2', '#20A995', '#37BFD3', '#153B63'] },
                text: comparisons.map((c) => `${c.sim.totalRunoffM3.toLocaleString()} m³`),
                textposition: 'auto',
              },
            ]}
            layout={{
              yaxis: { title: { text: 'Simulated Runoff (m³)' } },
            }}
          />
        </div>
      </div>
    </div>
  );
}
