import express from 'express';
import dotenv from 'dotenv';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT) || 3000;

app.use(express.json({ limit: '1mb' }));

interface CacheEntry<T> {
  data: T;
  timestamp: number;
}

const weatherCache = new Map<string, CacheEntry<unknown>>();
const osmCache = new Map<string, CacheEntry<unknown>>();

interface CitySearchItem {
  id: string;
  name: string;
  district: string;
  state: string;
  country: string;
  countryCode: string;
  latitude: number;
  longitude: number;
  elevationM: number | null;
  timezone: string;
  population?: number;
}

const FEATURED_CITIES: CitySearchItem[] = [
  {
    id: 'city-bengaluru',
    name: 'Bengaluru',
    district: 'Bengaluru Urban',
    state: 'Karnataka',
    country: 'India',
    countryCode: 'IN',
    latitude: 12.9716,
    longitude: 77.5946,
    elevationM: 920,
    timezone: 'Asia/Kolkata',
    population: 13193035,
  },
  {
    id: 'city-chennai',
    name: 'Chennai',
    district: 'Chennai',
    state: 'Tamil Nadu',
    country: 'India',
    countryCode: 'IN',
    latitude: 13.0827,
    longitude: 80.2707,
    elevationM: 6,
    timezone: 'Asia/Kolkata',
    population: 11503293,
  },
  {
    id: 'city-mumbai',
    name: 'Mumbai',
    district: 'Mumbai City',
    state: 'Maharashtra',
    country: 'India',
    countryCode: 'IN',
    latitude: 19.076,
    longitude: 72.8777,
    elevationM: 14,
    timezone: 'Asia/Kolkata',
    population: 20961472,
  },
  {
    id: 'city-delhi',
    name: 'Delhi',
    district: 'New Delhi',
    state: 'Delhi',
    country: 'India',
    countryCode: 'IN',
    latitude: 28.6139,
    longitude: 77.209,
    elevationM: 216,
    timezone: 'Asia/Kolkata',
    population: 32065760,
  },
  {
    id: 'city-hyderabad',
    name: 'Hyderabad',
    district: 'Hyderabad',
    state: 'Telangana',
    country: 'India',
    countryCode: 'IN',
    latitude: 17.385,
    longitude: 78.4867,
    elevationM: 542,
    timezone: 'Asia/Kolkata',
    population: 10534418,
  },
  {
    id: 'city-kolkata',
    name: 'Kolkata',
    district: 'Kolkata',
    state: 'West Bengal',
    country: 'India',
    countryCode: 'IN',
    latitude: 22.5726,
    longitude: 88.3639,
    elevationM: 9,
    timezone: 'Asia/Kolkata',
    population: 15133888,
  },
  {
    id: 'city-pune',
    name: 'Pune',
    district: 'Pune',
    state: 'Maharashtra',
    country: 'India',
    countryCode: 'IN',
    latitude: 18.5204,
    longitude: 73.8567,
    elevationM: 560,
    timezone: 'Asia/Kolkata',
    population: 6987077,
  },
  {
    id: 'city-kochi',
    name: 'Kochi',
    district: 'Ernakulam',
    state: 'Kerala',
    country: 'India',
    countryCode: 'IN',
    latitude: 9.9312,
    longitude: 76.2673,
    elevationM: 4,
    timezone: 'Asia/Kolkata',
    population: 3294480,
  },
  {
    id: 'city-coimbatore',
    name: 'Coimbatore',
    district: 'Coimbatore',
    state: 'Tamil Nadu',
    country: 'India',
    countryCode: 'IN',
    latitude: 11.0168,
    longitude: 76.9558,
    elevationM: 411,
    timezone: 'Asia/Kolkata',
    population: 2935600,
  },
  {
    id: 'city-ahmedabad',
    name: 'Ahmedabad',
    district: 'Ahmedabad',
    state: 'Gujarat',
    country: 'India',
    countryCode: 'IN',
    latitude: 23.0225,
    longitude: 72.5714,
    elevationM: 53,
    timezone: 'Asia/Kolkata',
    population: 8450228,
  },
];

function weatherCodeToLabel(code: number | null): string {
  if (code === null || Number.isNaN(code)) return 'Unavailable';
  const map: Record<number, string> = {
    0: 'Clear sky',
    1: 'Mainly clear',
    2: 'Partly cloudy',
    3: 'Overcast',
    45: 'Fog',
    48: 'Depositing rime fog',
    51: 'Light drizzle',
    53: 'Moderate drizzle',
    55: 'Dense drizzle',
    61: 'Slight rain',
    63: 'Moderate rain',
    65: 'Heavy rain',
    66: 'Light freezing rain',
    67: 'Heavy freezing rain',
    71: 'Slight snow',
    73: 'Moderate snow',
    75: 'Heavy snow',
    80: 'Slight rain showers',
    81: 'Moderate rain showers',
    82: 'Violent rain showers',
    95: 'Thunderstorm',
    96: 'Thunderstorm with slight hail',
    99: 'Thunderstorm with heavy hail',
  };
  return map[code] ?? `WMO Code ${code}`;
}

async function fetchJsonWithTimeout(url: string, timeoutMs = 9000, init?: RequestInit) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { ...init, signal: controller.signal });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status} from upstream`);
    }
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

app.get('/api/cities/search', async (req, res) => {
  try {
    const rawQ = String(req.query.q ?? '').trim();
    if (!rawQ) {
      return res.json({ results: FEATURED_CITIES });
    }

    // Support direct "lat, lon" coordinate search
    const coordMatch = rawQ.match(/^(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)$/);
    if (coordMatch) {
      const lat = Number(coordMatch[1]);
      const lon = Number(coordMatch[2]);
      if (lat >= -90 && lat <= 90 && lon >= -180 && lon <= 180) {
        let elevationM: number | null = null;
        try {
          const elevJson = (await fetchJsonWithTimeout(
            `https://api.open-meteo.com/v1/elevation?latitude=${lat}&longitude=${lon}`,
            5000
          )) as { elevation?: number[] };
          if (Array.isArray(elevJson?.elevation) && typeof elevJson.elevation[0] === 'number') {
            elevationM = elevJson.elevation[0];
          }
        } catch {
          elevationM = null;
        }
        return res.json({
          results: [
            {
              id: `coord-${lat.toFixed(4)}-${lon.toFixed(4)}`,
              name: `Coordinate (${lat.toFixed(4)}, ${lon.toFixed(4)})`,
              district: 'Custom Coordinate',
              state: 'Geolocation',
              country: 'Global',
              countryCode: 'XX',
              latitude: lat,
              longitude: lon,
              elevationM,
              timezone: 'auto',
            },
          ],
        });
      }
    }

    const qLower = rawQ.toLowerCase();
    const localMatches = FEATURED_CITIES.filter(
      (c) =>
        c.name.toLowerCase().includes(qLower) ||
        c.state.toLowerCase().includes(qLower) ||
        c.district.toLowerCase().includes(qLower) ||
        c.country.toLowerCase().includes(qLower)
    );

    const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(
      rawQ
    )}&count=12&language=en&format=json`;
    const remoteJson = (await fetchJsonWithTimeout(url, 7000)) as {
      results?: Array<{
        id: number;
        name: string;
        admin2?: string;
        admin1?: string;
        country?: string;
        country_code?: string;
        latitude: number;
        longitude: number;
        elevation?: number;
        timezone?: string;
        population?: number;
      }>;
    };

    const remoteMapped = (remoteJson.results ?? []).map((item) => ({
      id: `om-${item.id}`,
      name: item.name,
      district: item.admin2 || item.admin1 || '',
      state: item.admin1 || item.country || '',
      country: item.country || 'Unknown',
      countryCode: item.country_code || '',
      latitude: item.latitude,
      longitude: item.longitude,
      elevationM: typeof item.elevation === 'number' ? item.elevation : null,
      timezone: item.timezone || 'auto',
      population: item.population,
    }));

    // Merge without duplicates by close coordinates
    const merged: CitySearchItem[] = [...localMatches];
    for (const r of remoteMapped) {
      const exists = merged.some(
        (m) =>
          Math.abs(m.latitude - r.latitude) < 0.08 && Math.abs(m.longitude - r.longitude) < 0.08
      );
      if (!exists) {
        merged.push(r);
      }
    }

    return res.json({ results: merged.slice(0, 15) });
  } catch (err) {
    const qLower = String(req.query.q ?? '').trim().toLowerCase();
    const fallback = FEATURED_CITIES.filter(
      (c) =>
        c.name.toLowerCase().includes(qLower) ||
        c.state.toLowerCase().includes(qLower) ||
        c.country.toLowerCase().includes(qLower)
    );
    return res.json({
      results: fallback,
      warning: err instanceof Error ? err.message : 'Geocoding upstream unavailable',
    });
  }
});

app.get('/api/weather', async (req, res) => {
  const lat = Number(req.query.lat);
  const lon = Number(req.query.lon);
  const countryCode = String(req.query.countryCode ?? '').toUpperCase();
  const cityName = String(req.query.city ?? '');

  if (Number.isNaN(lat) || Number.isNaN(lon) || lat < -90 || lat > 90 || lon < -180 || lon > 180) {
    return res.status(400).json({ error: 'Valid lat and lon parameters are required.' });
  }

  const cacheKey = `${lat.toFixed(3)},${lon.toFixed(3)}`;

  try {
    const omUrl =
      `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}` +
      `&current=temperature_2m,relative_humidity_2m,precipitation,rain,weather_code,cloud_cover,wind_speed_10m,wind_direction_10m` +
      `&hourly=temperature_2m,precipitation_probability,precipitation,rain,wind_speed_10m` +
      `&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum,rain_sum,precipitation_probability_max` +
      `&past_days=7&forecast_days=7&timezone=auto`;

    const omData = (await fetchJsonWithTimeout(omUrl, 10000)) as {
      timezone?: string;
      elevation?: number;
      current?: {
        time?: string;
        temperature_2m?: number;
        relative_humidity_2m?: number;
        precipitation?: number;
        rain?: number;
        weather_code?: number;
        cloud_cover?: number;
        wind_speed_10m?: number;
        wind_direction_10m?: number;
      };
      hourly?: {
        time?: string[];
        temperature_2m?: number[];
        precipitation_probability?: (number | null)[];
        precipitation?: number[];
        rain?: number[];
        wind_speed_10m?: number[];
      };
      daily?: {
        time?: string[];
        weather_code?: number[];
        temperature_2m_max?: number[];
        temperature_2m_min?: number[];
        precipitation_sum?: number[];
        rain_sum?: number[];
        precipitation_probability_max?: (number | null)[];
      };
    };

    const hourlyTimes = omData.hourly?.time ?? [];
    const hourly = hourlyTimes.map((t, idx) => ({
      time: t,
      precipitationMm: Number(omData.hourly?.precipitation?.[idx] ?? 0),
      rainMm: Number(omData.hourly?.rain?.[idx] ?? omData.hourly?.precipitation?.[idx] ?? 0),
      precipitationProbPct:
        omData.hourly?.precipitation_probability?.[idx] !== undefined
          ? omData.hourly.precipitation_probability[idx]
          : null,
      temperatureC: Number(omData.hourly?.temperature_2m?.[idx] ?? 0),
      windSpeedKmh: Number(omData.hourly?.wind_speed_10m?.[idx] ?? 0),
    }));

    // Find current hour index using current.time prefix
    const currentTimeStr = omData.current?.time ?? '';
    const currentHourPrefix = currentTimeStr.slice(0, 13);
    let currentHourIdx = hourly.findIndex((h) => h.time.startsWith(currentHourPrefix));
    if (currentHourIdx === -1) {
      currentHourIdx = Math.min(hourly.length - 1, 7 * 24);
    }

    const lastHourRainMm =
      currentHourIdx >= 0 && hourly[currentHourIdx]
        ? Number(hourly[currentHourIdx].rainMm.toFixed(2))
        : omData.current?.rain ?? null;

    let last24HoursRainMm: number | null = null;
    if (currentHourIdx >= 23) {
      let sum24 = 0;
      for (let i = currentHourIdx - 23; i <= currentHourIdx; i++) {
        sum24 += hourly[i]?.rainMm ?? 0;
      }
      last24HoursRainMm = Number(sum24.toFixed(2));
    }

    const dailyTimes = omData.daily?.time ?? [];
    const daily = dailyTimes.map((d, idx) => ({
      date: d,
      precipitationSumMm: Number(omData.daily?.precipitation_sum?.[idx] ?? 0),
      rainSumMm: Number(omData.daily?.rain_sum?.[idx] ?? omData.daily?.precipitation_sum?.[idx] ?? 0),
      precipitationProbMaxPct:
        omData.daily?.precipitation_probability_max?.[idx] !== undefined
          ? omData.daily.precipitation_probability_max[idx]
          : null,
      tempMaxC: Number(omData.daily?.temperature_2m_max?.[idx] ?? 0),
      tempMinC: Number(omData.daily?.temperature_2m_min?.[idx] ?? 0),
    }));

    // IMD integration check (server-side credentials only)
    let imdStatus = {
      available: false,
      note:
        countryCode === 'IN'
          ? 'IMD API credentials (IMD_API_KEY) are not configured on the server; using Open-Meteo primary observations.'
          : 'IMD official feeds cover Indian stations only; using Open-Meteo global observations.',
      warnings: [] as Array<{ title: string; severity: string; validUntil?: string }>,
    };

    const imdKey = process.env.IMD_API_KEY;
    const imdBase = process.env.IMD_API_BASE_URL || 'https://api.imd.gov.in/public';
    if (countryCode === 'IN' && imdKey && imdKey.trim().length > 0) {
      try {
        const imdRes = await fetchJsonWithTimeout(
          `${imdBase}/api/warnings?city=${encodeURIComponent(cityName)}`,
          5000,
          { headers: { Authorization: `Bearer ${imdKey}` } }
        );
        imdStatus = {
          available: true,
          note: 'Connected to India Meteorological Department (IMD) authorized feed.',
          warnings: Array.isArray(imdRes?.warnings) ? imdRes.warnings : [],
        };
      } catch {
        imdStatus = {
          available: false,
          note: 'IMD authorized feed unreachable right now; falling back to Open-Meteo observations.',
          warnings: [],
        };
      }
    }

    // NASA POWER (MERRA-2 / GPM regional gridded daily precipitation, 0.5° x 0.625° grid, 2-7 day latency)
    let nasaGpmStatus = {
      available: false,
      providerLabel: 'NASA POWER / GPM Regional Grid',
      resolutionNote: '0.5° × 0.625° regional grid (~55 km) — not a street-level rain gauge',
      latencyNote: '2–7 day satellite/reanalysis processing latency',
      recentDailySeries: [] as Array<{ date: string; precipitationMm: number }>,
    };

    try {
      const endDt = new Date(Date.now() - 3 * 86400000);
      const startDt = new Date(endDt.getTime() - 10 * 86400000);
      const fmt = (dt: Date) => dt.toISOString().slice(0, 10).replace(/-/g, '');
      const nasaUrl = `https://power.larc.nasa.gov/api/temporal/daily/point?parameters=PRECTOTCORR&community=RE&longitude=${lon.toFixed(
        3
      )}&latitude=${lat.toFixed(3)}&start=${fmt(startDt)}&end=${fmt(endDt)}&format=JSON`;
      const nasaJson = (await fetchJsonWithTimeout(nasaUrl, 5500)) as {
        properties?: { parameter?: { PRECTOTCORR?: Record<string, number> } };
      };
      const rawSeries = nasaJson?.properties?.parameter?.PRECTOTCORR;
      if (rawSeries && typeof rawSeries === 'object') {
        const cleaned = Object.entries(rawSeries)
          .filter(([, val]) => typeof val === 'number' && val >= 0 && val < 900)
          .map(([k, val]) => ({
            date: `${k.slice(0, 4)}-${k.slice(4, 6)}-${k.slice(6, 8)}`,
            precipitationMm: Number(val.toFixed(2)),
          }));
        if (cleaned.length > 0) {
          nasaGpmStatus = {
            ...nasaGpmStatus,
            available: true,
            recentDailySeries: cleaned,
          };
        }
      }
    } catch {
      // NASA POWER optional regional comparison unavailable; keep available: false honestly
    }

    const payload = {
      source: imdStatus.available ? 'IMD + Open-Meteo' : 'Open-Meteo Forecast & Archive',
      fetchedAt: new Date().toISOString(),
      stale: false,
      timezone: omData.timezone || 'UTC',
      elevationM: typeof omData.elevation === 'number' ? omData.elevation : null,
      current: {
        temperatureC: omData.current?.temperature_2m ?? null,
        precipitationMm: omData.current?.precipitation ?? null,
        rainMm: omData.current?.rain ?? null,
        humidityPct: omData.current?.relative_humidity_2m ?? null,
        windSpeedKmh: omData.current?.wind_speed_10m ?? null,
        windDirectionDeg: omData.current?.wind_direction_10m ?? null,
        cloudCoverPct: omData.current?.cloud_cover ?? null,
        weatherCode: omData.current?.weather_code ?? null,
        weatherLabel: weatherCodeToLabel(omData.current?.weather_code ?? null),
        localTimeIso: omData.current?.time ?? new Date().toISOString(),
      },
      lastHourRainMm,
      last24HoursRainMm,
      hourly,
      daily,
      imdStatus,
      nasaGpmStatus,
    };

    weatherCache.set(cacheKey, { data: payload, timestamp: Date.now() });
    return res.json(payload);
  } catch (err) {
    const cached = weatherCache.get(cacheKey);
    if (cached) {
      return res.json({
        ...(cached.data as Record<string, unknown>),
        stale: true,
        unavailableReason: `Live upstream temporarily unreachable (${
          err instanceof Error ? err.message : 'network error'
        }). Showing last cached observation.`,
      });
    }
    return res.status(502).json({
      error: 'Weather data provider unavailable and no cached response exists.',
      details: err instanceof Error ? err.message : 'Unknown upstream error',
    });
  }
});

app.get('/api/weather/historical', async (req, res) => {
  const lat = Number(req.query.lat);
  const lon = Number(req.query.lon);
  const startDate = String(req.query.start_date ?? '').trim();
  const endDate = String(req.query.end_date ?? '').trim();

  if (
    Number.isNaN(lat) ||
    Number.isNaN(lon) ||
    !/^\d{4}-\d{2}-\d{2}$/.test(startDate) ||
    !/^\d{4}-\d{2}-\d{2}$/.test(endDate)
  ) {
    return res.status(400).json({ error: 'Valid lat, lon, start_date, and end_date (YYYY-MM-DD) are required.' });
  }

  try {
    const url =
      `https://archive-api.open-meteo.com/v1/archive?latitude=${lat}&longitude=${lon}` +
      `&start_date=${startDate}&end_date=${endDate}` +
      `&daily=temperature_2m_max,temperature_2m_min,precipitation_sum,rain_sum&timezone=auto`;

    const data = (await fetchJsonWithTimeout(url, 10000)) as {
      daily?: {
        time?: string[];
        temperature_2m_max?: (number | null)[];
        temperature_2m_min?: (number | null)[];
        precipitation_sum?: (number | null)[];
        rain_sum?: (number | null)[];
      };
    };

    const dates = data.daily?.time ?? [];
    const daily = dates.map((d, idx) => ({
      date: d,
      precipitationSumMm: Number(data.daily?.precipitation_sum?.[idx] ?? 0),
      rainSumMm: Number(data.daily?.rain_sum?.[idx] ?? data.daily?.precipitation_sum?.[idx] ?? 0),
      precipitationProbMaxPct: null,
      tempMaxC: Number(data.daily?.temperature_2m_max?.[idx] ?? 0),
      tempMinC: Number(data.daily?.temperature_2m_min?.[idx] ?? 0),
    }));

    return res.json({
      source: 'Open-Meteo Historical Archive (ERA5)',
      fetchedAt: new Date().toISOString(),
      startDate,
      endDate,
      daily,
    });
  } catch (err) {
    return res.status(502).json({
      error: 'Historical archive upstream unavailable.',
      details: err instanceof Error ? err.message : 'Unknown error',
    });
  }
});

app.get('/api/gis/osm', async (req, res) => {
  const lat = Number(req.query.lat);
  const lon = Number(req.query.lon);
  const radius = Math.min(1800, Math.max(300, Number(req.query.radius) || 1100));

  if (Number.isNaN(lat) || Number.isNaN(lon) || lat < -90 || lat > 90 || lon < -180 || lon > 180) {
    return res.status(400).json({ error: 'Valid lat and lon parameters are required.' });
  }

  const cacheKey = `${lat.toFixed(3)},${lon.toFixed(3)},${radius}`;
  const existing = osmCache.get(cacheKey);
  if (existing && Date.now() - existing.timestamp < 10 * 60 * 1000) {
    return res.json(existing.data);
  }

  const query = `
    [out:json][timeout:12];
    (
      way["highway"~"^(primary|secondary|tertiary|trunk)$"](around:${radius},${lat},${lon});
      way["waterway"~"^(river|stream|canal|drain)$"](around:${radius * 1.5},${lat},${lon});
      way["natural"="water"](around:${radius * 1.5},${lat},${lon});
    );
    out geom 180;
  `;

  try {
    const osmJson = (await fetchJsonWithTimeout('https://overpass-api.de/api/interpreter', 12000, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8' },
      body: `data=${encodeURIComponent(query)}`,
    })) as {
      elements?: Array<{
        id: number;
        tags?: Record<string, string>;
        geometry?: Array<{ lat: number; lon: number }>;
      }>;
    };

    const roads: Array<{ id: string; name: string; highway: string; coords: [number, number][] }> = [];
    const waterways: Array<{
      id: string;
      name: string;
      waterType: string;
      isArea: boolean;
      coords: [number, number][];
    }> = [];

    for (const el of osmJson.elements ?? []) {
      if (!Array.isArray(el.geometry) || el.geometry.length < 2) continue;
      const coords: [number, number][] = el.geometry.map((g) => [g.lat, g.lon]);
      if (el.tags?.highway) {
        roads.push({
          id: `road-${el.id}`,
          name: el.tags.name || el.tags.highway,
          highway: el.tags.highway,
          coords,
        });
      } else if (el.tags?.waterway || el.tags?.natural === 'water') {
        waterways.push({
          id: `water-${el.id}`,
          name: el.tags.name || el.tags.waterway || 'Water body',
          waterType: el.tags.waterway || 'lake/reservoir',
          isArea: el.tags.natural === 'water',
          coords,
        });
      }
    }

    const payload = {
      source: 'OpenStreetMap Overpass API',
      fetchedAt: new Date().toISOString(),
      available: true,
      disclaimer:
        'Surface roads and waterways from OpenStreetMap provide geographical context only. They do not represent verified underground municipal drainage infrastructure.',
      roads: roads.slice(0, 90),
      waterways: waterways.slice(0, 60),
    };
    osmCache.set(cacheKey, { data: payload, timestamp: Date.now() });
    return res.json(payload);
  } catch {
    return res.json({
      source: 'OpenStreetMap Overpass API',
      fetchedAt: new Date().toISOString(),
      available: false,
      disclaimer:
        'OpenStreetMap Overpass query timed out or is temporarily unavailable. Street map base tiles remain active; virtual drainage nodes can still be placed.',
      roads: [],
      waterways: [],
    });
  }
});

app.get('/api/elevation', async (req, res) => {
  const lat = Number(req.query.lat);
  const lon = Number(req.query.lon);
  if (Number.isNaN(lat) || Number.isNaN(lon)) {
    return res.status(400).json({ error: 'lat and lon required' });
  }

  const offsets = [-0.012, -0.006, 0, 0.006, 0.012];
  const lats: number[] = [];
  const lons: number[] = [];
  for (const dLat of offsets) {
    for (const dLon of offsets) {
      lats.push(Number((lat + dLat).toFixed(5)));
      lons.push(Number((lon + dLon).toFixed(5)));
    }
  }

  try {
    const json = (await fetchJsonWithTimeout(
      `https://api.open-meteo.com/v1/elevation?latitude=${lats.join(',')}&longitude=${lons.join(',')}`,
      7000
    )) as { elevation?: number[] };

    const grid = lats.map((ptLat, idx) => ({
      lat: ptLat,
      lng: lons[idx],
      elevationM: Number(json.elevation?.[idx] ?? 0),
    }));
    return res.json({ source: 'Open-Meteo DEM (Copernicus 90m)', grid });
  } catch {
    return res.json({ source: 'Unavailable', grid: [] });
  }
});

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`DRAINAGEX server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
