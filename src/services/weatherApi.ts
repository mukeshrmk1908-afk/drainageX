import type {
  CityInfo,
  ElevationGridPoint,
  HistoricalWeatherResult,
  OsmContextData,
  WeatherData,
} from '../types/drainage';

export async function searchCities(query: string): Promise<CityInfo[]> {
  const res = await fetch(`/api/cities/search?q=${encodeURIComponent(query)}`);
  if (!res.ok) throw new Error('City search request failed');
  const json = await res.json();
  return json.results ?? [];
}

export async function fetchCityWeather(city: CityInfo): Promise<WeatherData> {
  const url = `/api/weather?lat=${city.latitude}&lon=${city.longitude}&countryCode=${encodeURIComponent(
    city.countryCode || ''
  )}&city=${encodeURIComponent(city.name)}`;
  const res = await fetch(url);
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.error || 'Weather provider unavailable');
  }
  return await res.json();
}

export async function fetchHistoricalWeather(
  lat: number,
  lon: number,
  startDate: string,
  endDate: string
): Promise<HistoricalWeatherResult> {
  const url = `/api/weather/historical?lat=${lat}&lon=${lon}&start_date=${encodeURIComponent(
    startDate
  )}&end_date=${encodeURIComponent(endDate)}`;
  const res = await fetch(url);
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.error || 'Historical archive unavailable');
  }
  return await res.json();
}

export async function fetchOsmContext(lat: number, lon: number): Promise<OsmContextData> {
  const url = `/api/gis/osm?lat=${lat}&lon=${lon}&radius=1100`;
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error('OSM Overpass proxy failed');
  }
  return await res.json();
}

export async function fetchElevationGrid(
  lat: number,
  lon: number
): Promise<{ source: string; grid: ElevationGridPoint[] }> {
  const res = await fetch(`/api/elevation?lat=${lat}&lon=${lon}`);
  if (!res.ok) {
    return { source: 'Unavailable', grid: [] };
  }
  return await res.json();
}
