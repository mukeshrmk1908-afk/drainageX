import { useEffect, useRef, useState } from 'react';
import { MapPin, RefreshCw, Search, LogIn, LogOut } from 'lucide-react';
import type { User } from 'firebase/auth';
import type { CityInfo, WeatherData } from '../types/drainage';
import { EXAMPLE_CITIES } from '../engine/networkPresets';
import { searchCities } from '../services/weatherApi';

interface CitySearchBarProps {
  selectedCity: CityInfo;
  onSelectCity: (city: CityInfo) => void;
  weather: WeatherData | null;
  loadingWeather: boolean;
  onRefreshWeather: () => void;
  autoRefresh: boolean;
  onToggleAutoRefresh: () => void;
  user: User | null;
  onSignIn: () => void;
  onSignOut: () => void;
}

export function CitySearchBar({
  selectedCity,
  onSelectCity,
  weather,
  loadingWeather,
  onRefreshWeather,
  autoRefresh,
  onToggleAutoRefresh,
  user,
  onSignIn,
  onSignOut,
}: CitySearchBarProps) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<CityInfo[]>(EXAMPLE_CITIES);
  const [open, setOpen] = useState(false);
  const [searching, setSearching] = useState(false);
  const [nowClock, setNowClock] = useState('');
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const updateClock = () => {
      try {
        const tz = weather?.timezone && weather.timezone !== 'auto' ? weather.timezone : selectedCity.timezone || 'UTC';
        const formatted = new Intl.DateTimeFormat('en-GB', {
          timeZone: tz === 'auto' ? 'UTC' : tz,
          year: 'numeric',
          month: 'short',
          day: '2-digit',
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
          hour12: false,
        }).format(new Date());
        setNowClock(formatted);
      } catch {
        setNowClock(new Date().toISOString().slice(0, 19).replace('T', ' '));
      }
    };
    updateClock();
    const timer = setInterval(updateClock, 1000);
    return () => clearInterval(timer);
  }, [selectedCity.timezone, weather?.timezone]);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  useEffect(() => {
    const trimmed = query.trim();
    if (!trimmed) {
      setResults(EXAMPLE_CITIES);
      return;
    }
    const timer = setTimeout(async () => {
      setSearching(true);
      try {
        const list = await searchCities(trimmed);
        setResults(list);
      } catch {
        setResults(EXAMPLE_CITIES);
      } finally {
        setSearching(false);
      }
    }, 280);
    return () => clearTimeout(timer);
  }, [query]);

  const elev = weather?.elevationM ?? selectedCity.elevationM;

  return (
    <div className="bg-white border-b border-[#DCE6F0]">
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-3 flex flex-col gap-3">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
          {/* Search Input & Presets */}
          <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 flex-1 min-w-0">
            <div ref={containerRef} className="relative w-full sm:w-80 shrink-0">
              <div className="flex items-center border border-[#CBD9E6] rounded-lg bg-[#F5F9FC] focus-within:border-[#1677D2] focus-within:bg-white transition-colors">
                <Search className="w-4 h-4 text-slate-400 ml-3 shrink-0" />
                <input
                  type="text"
                  value={query}
                  onFocus={() => setOpen(true)}
                  onChange={(e) => {
                    setQuery(e.target.value);
                    setOpen(true);
                  }}
                  placeholder="Search city, district, state, or lat, lon"
                  aria-label="Search city or coordinates"
                  className="w-full bg-transparent px-2.5 py-2 text-sm text-[#153B63] placeholder:text-slate-400 focus:outline-none"
                />
                {searching && (
                  <span className="font-mono text-[11px] text-[#1677D2] pr-2.5 shrink-0">...</span>
                )}
              </div>

              {open && (
                <div className="absolute left-0 right-0 mt-1.5 bg-white border border-[#DCE6F0] rounded-lg shadow-lg z-50 max-h-72 overflow-y-auto">
                  {results.length === 0 ? (
                    <div className="px-3 py-3 text-xs text-slate-500">
                      No matching cities found. Try a city name or coordinates like 12.9716, 77.5946.
                    </div>
                  ) : (
                    results.map((city) => (
                      <button
                        key={city.id}
                        type="button"
                        onClick={() => {
                          onSelectCity(city);
                          setQuery('');
                          setOpen(false);
                        }}
                        className="w-full text-left px-3 py-2.5 hover:bg-[#F5F9FC] border-b border-slate-100 last:border-b-0 flex items-center justify-between gap-2 transition-colors"
                      >
                        <div className="min-w-0">
                          <div className="text-sm font-medium text-[#153B63] truncate">{city.name}</div>
                          <div className="text-xs text-slate-500 truncate">
                            {[city.district, city.state, city.country].filter(Boolean).join(', ')}
                          </div>
                        </div>
                        <span className="font-mono text-[11px] text-slate-500 shrink-0 tabular-nums">
                          {city.latitude.toFixed(2)}, {city.longitude.toFixed(2)}
                        </span>
                      </button>
                    ))
                  )}
                </div>
              )}
            </div>

            {/* Quick City Selector Strip */}
            <div className="flex items-center gap-1 overflow-x-auto pb-0.5">
              {EXAMPLE_CITIES.slice(0, 6).map((c) => {
                const active = c.name === selectedCity.name && c.country === selectedCity.country;
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => onSelectCity(c)}
                    className={`px-2.5 py-1.5 text-xs font-medium rounded-md whitespace-nowrap shrink-0 transition-colors ${
                      active
                        ? 'bg-[#1677D2] text-white'
                        : 'bg-[#F5F9FC] text-[#153B63] hover:bg-[#E7F1FA]'
                    }`}
                  >
                    {c.name}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Controls: Refresh, Auto-Refresh, Auth */}
          <div className="flex items-center gap-2 shrink-0 flex-wrap">
            <button
              type="button"
              onClick={onRefreshWeather}
              disabled={loadingWeather}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-[#F5F9FC] hover:bg-[#E7F1FA] text-[#153B63] border border-[#DCE6F0] rounded-lg whitespace-nowrap shrink-0 transition-colors disabled:opacity-60"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingWeather ? 'animate-spin' : ''}`} />
              Refresh Live Data
            </button>

            <button
              type="button"
              onClick={onToggleAutoRefresh}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg border whitespace-nowrap shrink-0 transition-colors ${
                autoRefresh
                  ? 'bg-[#E9F7F4] border-[#20A995]/40 text-[#153B63]'
                  : 'bg-white border-[#DCE6F0] text-slate-500'
              }`}
            >
              Auto-Sync: {autoRefresh ? '5m On' : 'Off'}
            </button>

            {user ? (
              <button
                type="button"
                onClick={onSignOut}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-white border border-[#DCE6F0] hover:bg-[#F5F9FC] text-[#153B63] rounded-lg whitespace-nowrap shrink-0 transition-colors"
                title={user.email || 'Signed in'}
              >
                <LogOut className="w-3.5 h-3.5 text-slate-500" />
                <span className="max-w-[120px] truncate">{user.displayName || user.email}</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={onSignIn}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-[#153B63] hover:bg-[#1D4E82] text-white rounded-lg whitespace-nowrap shrink-0 transition-colors"
              >
                <LogIn className="w-3.5 h-3.5" />
                Cloud Sync Sign In
              </button>
            )}
          </div>
        </div>

        {/* City Metadata Telemetry Line (Unboxed clean metadata per Zero-Pill rules) */}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600 border-t border-slate-100 pt-2">
          <div className="inline-flex items-center gap-1.5 font-medium text-[#153B63]">
            <MapPin className="w-3.5 h-3.5 text-[#1677D2]" />
            <span>
              {selectedCity.name}
              {selectedCity.district && selectedCity.district !== selectedCity.name
                ? `, ${selectedCity.district}`
                : ''}
              {selectedCity.state ? `, ${selectedCity.state}` : ''}, {selectedCity.country}
            </span>
          </div>
          <span aria-hidden="true" className="text-slate-300">·</span>
          <span className="font-mono tabular-nums">
            {selectedCity.latitude.toFixed(4)}°, {selectedCity.longitude.toFixed(4)}°
          </span>
          <span aria-hidden="true" className="text-slate-300">·</span>
          <span className="font-mono tabular-nums">
            Local: {nowClock} ({weather?.timezone || selectedCity.timezone})
          </span>
          <span aria-hidden="true" className="text-slate-300">·</span>
          <span className="font-mono tabular-nums">
            Elevation: {elev !== null && elev !== undefined ? `${Math.round(elev)} m ASL` : 'Unavailable'}
          </span>
          {weather && (
            <>
              <span aria-hidden="true" className="text-slate-300">·</span>
              <span className="font-mono text-[11px] text-[#21966B]">
                Provider: {weather.source} · Updated {new Date(weather.fetchedAt).toLocaleTimeString()}
              </span>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
