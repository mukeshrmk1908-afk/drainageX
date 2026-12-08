import { useCallback, useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  auth,
  deleteNetworkFromFirestore,
  deleteSimulationRecordFromFirestore,
  fetchUserNetworks,
  fetchUserSimulationRecords,
  saveNetworkToFirestore,
  saveSimulationRecordToFirestore,
  signInWithGoogle,
  signOutUser,
  testFirestoreConnection,
} from './firebase';
import { DEFAULT_CITY, createStarterNetworkForCity } from './engine/networkPresets';
import { runHydraulicSimulation } from './engine/mathEngine';
import { exportEngineeringPdfReport } from './engine/pdfReport';
import { fetchCityWeather, fetchElevationGrid, fetchOsmContext } from './services/weatherApi';
import type {
  CityInfo,
  DrainageEdge,
  DrainageNetwork,
  DrainageNode,
  ElevationGridPoint,
  OsmContextData,
  SimulationInput,
  SimulationRecord,
  WeatherData,
} from './types/drainage';
import { ErrorBoundary } from './components/ErrorBoundary';
import { CitySearchBar } from './components/CitySearchBar';
import { DashboardView } from './components/DashboardView';
import { LiveCityMap } from './components/LiveCityMap';
import { NetworkBuilder } from './components/NetworkBuilder';
import { MathEngineLab } from './components/MathEngineLab';
import { FloodDisasterView } from './components/FloodDisasterView';
import { CityComparisonView } from './components/CityComparisonView';
import { ResearchDataCenter } from './components/ResearchDataCenter';

type TopTab = 'dashboard' | 'map' | 'network-math' | 'risk-compare' | 'research';

const LOCAL_NETWORKS_KEY = 'drainagex_saved_networks_v1';
const LOCAL_RECORDS_KEY = 'drainagex_sim_records_v1';

function readLocalJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

export default function App() {
  const [activeTab, setActiveTab] = useState<TopTab>('dashboard');
  const [networkMathSubTab, setNetworkMathSubTab] = useState<'builder' | 'math'>('builder');
  const [riskCompareSubTab, setRiskCompareSubTab] = useState<'risk' | 'compare'>('risk');

  const [selectedCity, setSelectedCity] = useState<CityInfo>(DEFAULT_CITY);
  const [weather, setWeather] = useState<WeatherData | null>(null);
  const [weatherLoading, setWeatherLoading] = useState(false);
  const [weatherError, setWeatherError] = useState<string | null>(null);
  const [autoRefresh, setAutoRefresh] = useState(true);

  const [osm, setOsm] = useState<OsmContextData | null>(null);
  const [elevationGrid, setElevationGrid] = useState<ElevationGridPoint[]>([]);

  const [network, setNetwork] = useState<DrainageNetwork>(() =>
    createStarterNetworkForCity(DEFAULT_CITY)
  );

  // Operating mode: Mode A (Real Weather) vs Mode B (Custom Rainfall)
  const [simMode, setSimMode] = useState<'live-weather' | 'custom-rainfall'>('live-weather');
  const [customPeakMmHr, setCustomPeakMmHr] = useState(35);
  const [customDurationHrs, setCustomDurationHrs] = useState(12);
  const [uploadedCsvInput, setUploadedCsvInput] = useState<{
    series: number[];
    labels: string[];
  } | null>(null);

  // Firebase Auth + Persistence
  const [user, setUser] = useState<User | null>(null);
  const [savedNetworks, setSavedNetworks] = useState<DrainageNetwork[]>(() =>
    readLocalJson<DrainageNetwork[]>(LOCAL_NETWORKS_KEY, [])
  );
  const [simRecords, setSimRecords] = useState<SimulationRecord[]>(() =>
    readLocalJson<SimulationRecord[]>(LOCAL_RECORDS_KEY, [])
  );

  useEffect(() => {
    testFirestoreConnection();
    const unsub = onAuthStateChanged(auth, async (u) => {
      setUser(u);
      if (u && u.emailVerified) {
        try {
          const [cloudNets, cloudRecs] = await Promise.all([
            fetchUserNetworks(u.uid),
            fetchUserSimulationRecords(u.uid),
          ]);
          if (cloudNets.length > 0) setSavedNetworks(cloudNets);
          if (cloudRecs.length > 0) setSimRecords(cloudRecs);
        } catch (err) {
          console.error('Failed to load cloud data:', err);
        }
      }
    });
    return unsub;
  }, []);

  const loadCityEnvironment = useCallback(async (city: CityInfo) => {
    setWeatherLoading(true);
    setWeatherError(null);
    try {
      const [wData, osmData, elevData] = await Promise.allSettled([
        fetchCityWeather(city),
        fetchOsmContext(city.latitude, city.longitude),
        fetchElevationGrid(city.latitude, city.longitude),
      ]);

      if (wData.status === 'fulfilled') {
        setWeather(wData.value);
      } else {
        setWeatherError(
          wData.reason instanceof Error ? wData.reason.message : 'Weather data unavailable'
        );
      }

      if (osmData.status === 'fulfilled') {
        setOsm(osmData.value);
      }
      if (elevData.status === 'fulfilled') {
        setElevationGrid(elevData.value.grid);
      }
    } finally {
      setWeatherLoading(false);
    }
  }, []);

  useEffect(() => {
    loadCityEnvironment(selectedCity);
  }, [selectedCity, loadCityEnvironment]);

  // Auto-refresh live weather every 5 minutes
  useEffect(() => {
    if (!autoRefresh) return;
    const timer = setInterval(() => {
      loadCityEnvironment(selectedCity);
    }, 5 * 60 * 1000);
    return () => clearInterval(timer);
  }, [autoRefresh, selectedCity, loadCityEnvironment]);

  const handleSelectCity = (city: CityInfo) => {
    setSelectedCity(city);
    setNetwork(createStarterNetworkForCity(city));
  };

  // Build active SimulationInput cleanly separating Mode A vs Mode B
  const simulationInput: SimulationInput = useMemo(() => {
    if (simMode === 'custom-rainfall') {
      if (uploadedCsvInput && uploadedCsvInput.series.length > 0) {
        return {
          mode: 'custom-rainfall',
          dataSourceTag: 'CUSTOM',
          rainfallSeriesMmHr: uploadedCsvInput.series,
          timeLabels: uploadedCsvInput.labels,
          dtSeconds: 3600,
          catchmentAreaSqM: network.catchmentAreaSqM,
          runoffCoefficient: network.runoffCoefficient,
        };
      }
      const len = Math.max(3, customDurationHrs);
      const mid = (len - 1) / 2;
      const spread = Math.max(1.2, len / 3.5);
      const series = Array.from({ length: len }, (_, i) =>
        Number((customPeakMmHr * Math.exp(-Math.pow((i - mid) / spread, 2))).toFixed(2))
      );
      const labels = Array.from({ length: len }, (_, i) => `T+${i}h`);
      return {
        mode: 'custom-rainfall',
        dataSourceTag: 'CUSTOM',
        rainfallSeriesMmHr: series,
        timeLabels: labels,
        dtSeconds: 3600,
        catchmentAreaSqM: network.catchmentAreaSqM,
        runoffCoefficient: network.runoffCoefficient,
      };
    }

    // Mode A: Real Weather Driven Simulation (next 24h from Open-Meteo hourly feed)
    if (weather?.hourly && weather.hourly.length > 0) {
      const nowPrefix = weather.current.localTimeIso.slice(0, 13);
      const startIdx = weather.hourly.findIndex((h) => h.time.startsWith(nowPrefix));
      const slice =
        startIdx >= 0
          ? weather.hourly.slice(startIdx, startIdx + 24)
          : weather.hourly.slice(-24);
      return {
        mode: 'live-weather',
        dataSourceTag: 'FORECAST',
        rainfallSeriesMmHr: slice.map((h) => Math.max(0, h.rainMm)),
        timeLabels: slice.map((h) => h.time.slice(11, 16)),
        dtSeconds: 3600,
        catchmentAreaSqM: network.catchmentAreaSqM,
        runoffCoefficient: network.runoffCoefficient,
      };
    }

    return {
      mode: 'live-weather',
      dataSourceTag: 'LIVE',
      rainfallSeriesMmHr: Array(12).fill(0),
      timeLabels: Array.from({ length: 12 }, (_, i) => `T+${i}h`),
      dtSeconds: 3600,
      catchmentAreaSqM: network.catchmentAreaSqM,
      runoffCoefficient: network.runoffCoefficient,
    };
  }, [
    simMode,
    uploadedCsvInput,
    customDurationHrs,
    customPeakMmHr,
    weather,
    network.catchmentAreaSqM,
    network.runoffCoefficient,
  ]);

  const simulation = useMemo(
    () => runHydraulicSimulation(network, simulationInput),
    [network, simulationInput]
  );

  // Handlers for Network modifications
  const handleAddNodeFromMap = useCallback((node: DrainageNode) => {
    setNetwork((prev) => ({
      ...prev,
      nodes: [...prev.nodes, node],
      updatedAt: new Date().toISOString(),
    }));
  }, []);

  const handleAddEdgeFromMap = useCallback((edge: DrainageEdge) => {
    setNetwork((prev) => ({
      ...prev,
      edges: [...prev.edges, edge],
      updatedAt: new Date().toISOString(),
    }));
  }, []);

  const handleToggleEdgeBlocked = useCallback((edgeId: string) => {
    setNetwork((prev) => ({
      ...prev,
      edges: prev.edges.map((e) => (e.id === edgeId ? { ...e, blocked: !e.blocked } : e)),
      updatedAt: new Date().toISOString(),
    }));
  }, []);

  const handleSaveDesign = async (name: string) => {
    const design: DrainageNetwork = {
      ...network,
      id: network.id.startsWith('virtual_') ? `net_${Date.now()}` : network.id,
      name,
      updatedAt: new Date().toISOString(),
    };
    setNetwork(design);

    if (user && user.emailVerified) {
      const savedId = await saveNetworkToFirestore(user.uid, design);
      design.id = savedId;
    }

    setSavedNetworks((prev) => {
      const next = [design, ...prev.filter((n) => n.id !== design.id)].slice(0, 30);
      localStorage.setItem(LOCAL_NETWORKS_KEY, JSON.stringify(next));
      return next;
    });
  };

  const handleDeleteDesign = async (id: string) => {
    if (user && user.emailVerified) {
      await deleteNetworkFromFirestore(id);
    }
    setSavedNetworks((prev) => {
      const next = prev.filter((n) => n.id !== id);
      localStorage.setItem(LOCAL_NETWORKS_KEY, JSON.stringify(next));
      return next;
    });
  };

  const handleSaveExperimentRecord = async (title: string, note: string) => {
    const peakIntensity = Math.max(...simulation.rainfallIntensityMmHr, 0);
    const payload: Omit<SimulationRecord, 'id' | 'createdAt'> = {
      title,
      cityName: selectedCity.name,
      mode: simulation.mode,
      weatherProvider: weather?.source || 'Custom Input',
      totalRainfallMm: simulation.cumulativeRainfallMm,
      peakIntensityMmHr: peakIntensity,
      totalRunoffM3: simulation.totalRunoffM3,
      peakWaterLevelM: simulation.peakWaterLevelM,
      overloadedCount: simulation.overloadedNodeIds.length,
      blockedCount: simulation.blockedEdgeIds.length,
      summaryNote: note,
    };

    let id = `sim_${Date.now()}`;
    if (user && user.emailVerified) {
      id = await saveSimulationRecordToFirestore(user.uid, payload);
    }

    const newRecord: SimulationRecord = {
      ...payload,
      id,
      createdAt: new Date().toISOString(),
    };
    setSimRecords((prev) => {
      const next = [newRecord, ...prev].slice(0, 40);
      localStorage.setItem(LOCAL_RECORDS_KEY, JSON.stringify(next));
      return next;
    });
  };

  const handleDeleteExperimentRecord = async (id: string) => {
    if (user && user.emailVerified) {
      await deleteSimulationRecordFromFirestore(id);
    }
    setSimRecords((prev) => {
      const next = prev.filter((r) => r.id !== id);
      localStorage.setItem(LOCAL_RECORDS_KEY, JSON.stringify(next));
      return next;
    });
  };

  const handleExportPdf = () => {
    exportEngineeringPdfReport({
      city: selectedCity,
      weather,
      network,
      simulation,
    });
  };

  return (
    <ErrorBoundary>
      <div className="min-h-screen flex flex-col bg-[#F5F9FC] text-[#153B63]">
        {/* Strict 3-Zone Top Navigation Bar */}
        <header className="bg-white border-b border-[#DCE6F0] sticky top-0 z-40">
          <div className="max-w-[1440px] mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
            <button
              type="button"
              onClick={() => setActiveTab('dashboard')}
              className="font-display text-lg font-extrabold tracking-tight text-[#153B63] whitespace-nowrap shrink-0"
            >
              DRAINAGEX
            </button>

            <nav className="flex items-center gap-5 overflow-x-auto text-sm font-medium">
              {(
                [
                  { id: 'dashboard', label: 'Dashboard' },
                  { id: 'map', label: 'City Map' },
                  { id: 'network-math', label: 'Network & Math' },
                  { id: 'risk-compare', label: 'Risk & Compare' },
                  { id: 'research', label: 'Research' },
                ] as const
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`py-1 whitespace-nowrap shrink-0 border-b-2 transition-colors ${
                    activeTab === item.id
                      ? 'text-[#1677D2] border-[#1677D2]'
                      : 'text-slate-600 border-transparent hover:text-[#153B63]'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </nav>

            <div className="shrink-0">
              <button
                type="button"
                onClick={handleExportPdf}
                className="px-4 py-2 text-xs font-semibold bg-[#1677D2] hover:bg-[#125FA8] text-white rounded-lg whitespace-nowrap shrink-0 transition-colors"
              >
                Export PDF
              </button>
            </div>
          </div>
        </header>

        {/* City Search & Live Telemetry Bar */}
        <CitySearchBar
          selectedCity={selectedCity}
          onSelectCity={handleSelectCity}
          weather={weather}
          loadingWeather={weatherLoading}
          onRefreshWeather={() => loadCityEnvironment(selectedCity)}
          autoRefresh={autoRefresh}
          onToggleAutoRefresh={() => setAutoRefresh((v) => !v)}
          user={user}
          onSignIn={() => signInWithGoogle()}
          onSignOut={() => signOutUser()}
        />

        {/* Main Workspace Content */}
        <main className="flex-1 max-w-[1440px] w-full mx-auto px-4 sm:px-6 py-6">
          {activeTab === 'dashboard' && (
            <DashboardView
              city={selectedCity}
              weather={weather}
              weatherLoading={weatherLoading}
              weatherError={weatherError}
              network={network}
              simulation={simulation}
              simMode={simMode}
              onChangeSimMode={(m) => {
                setSimMode(m);
                if (m === 'live-weather') setUploadedCsvInput(null);
              }}
              customPeakMmHr={customPeakMmHr}
              onChangeCustomPeakMmHr={(v) => {
                setUploadedCsvInput(null);
                setCustomPeakMmHr(v);
              }}
              customDurationHrs={customDurationHrs}
              onChangeCustomDurationHrs={(v) => {
                setUploadedCsvInput(null);
                setCustomDurationHrs(v);
              }}
              onChangeNetworkParams={(catchmentSqM, runoffCoeff) =>
                setNetwork((prev) => ({
                  ...prev,
                  catchmentAreaSqM: catchmentSqM,
                  runoffCoefficient: runoffCoeff,
                  updatedAt: new Date().toISOString(),
                }))
              }
              onNavigateTab={(target) => {
                if (target === 'map') setActiveTab('map');
                else if (target === 'network') {
                  setActiveTab('network-math');
                  setNetworkMathSubTab('builder');
                } else if (target === 'risk') {
                  setActiveTab('risk-compare');
                  setRiskCompareSubTab('risk');
                } else if (target === 'research') {
                  setActiveTab('research');
                }
              }}
            />
          )}

          {activeTab === 'map' && (
            <LiveCityMap
              city={selectedCity}
              weather={weather}
              osm={osm}
              elevationGrid={elevationGrid}
              network={network}
              simulation={simulation}
              onAddNodeFromMap={handleAddNodeFromMap}
              onAddEdgeFromMap={handleAddEdgeFromMap}
              onToggleEdgeBlocked={handleToggleEdgeBlocked}
            />
          )}

          {activeTab === 'network-math' && (
            <div className="space-y-5">
              <div className="flex items-center gap-1 p-1 bg-white border border-[#DCE6F0] rounded-lg w-fit">
                <button
                  type="button"
                  onClick={() => setNetworkMathSubTab('builder')}
                  className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors ${
                    networkMathSubTab === 'builder'
                      ? 'bg-[#1677D2] text-white'
                      : 'text-[#153B63] hover:bg-[#F5F9FC]'
                  }`}
                >
                  Drainage Network Builder
                </button>
                <button
                  type="button"
                  onClick={() => setNetworkMathSubTab('math')}
                  className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors ${
                    networkMathSubTab === 'math'
                      ? 'bg-[#1677D2] text-white'
                      : 'text-[#153B63] hover:bg-[#F5F9FC]'
                  }`}
                >
                  Mathematical Engine Lab
                </button>
              </div>

              {networkMathSubTab === 'builder' ? (
                <NetworkBuilder
                  network={network}
                  simulation={simulation}
                  savedNetworks={savedNetworks}
                  user={user}
                  onUpdateNetwork={setNetwork}
                  onSaveDesign={handleSaveDesign}
                  onLoadDesign={(design) => setNetwork(design)}
                  onDeleteDesign={handleDeleteDesign}
                  onResetStarter={() => setNetwork(createStarterNetworkForCity(selectedCity))}
                />
              ) : (
                <MathEngineLab
                  network={network}
                  simulationInput={simulationInput}
                  simulation={simulation}
                />
              )}
            </div>
          )}

          {activeTab === 'risk-compare' && (
            <div className="space-y-5">
              <div className="flex items-center gap-1 p-1 bg-white border border-[#DCE6F0] rounded-lg w-fit">
                <button
                  type="button"
                  onClick={() => setRiskCompareSubTab('risk')}
                  className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors ${
                    riskCompareSubTab === 'risk'
                      ? 'bg-[#1677D2] text-white'
                      : 'text-[#153B63] hover:bg-[#F5F9FC]'
                  }`}
                >
                  Flood Risk & Disaster Mode
                </button>
                <button
                  type="button"
                  onClick={() => setRiskCompareSubTab('compare')}
                  className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors ${
                    riskCompareSubTab === 'compare'
                      ? 'bg-[#1677D2] text-white'
                      : 'text-[#153B63] hover:bg-[#F5F9FC]'
                  }`}
                >
                  City Comparison
                </button>
              </div>

              {riskCompareSubTab === 'risk' ? (
                <FloodDisasterView
                  network={network}
                  baseInput={simulationInput}
                  baseSimulation={simulation}
                  onApplyNetworkFix={setNetwork}
                />
              ) : (
                <CityComparisonView
                  catchmentAreaSqM={network.catchmentAreaSqM}
                  runoffCoefficient={network.runoffCoefficient}
                />
              )}
            </div>
          )}

          {activeTab === 'research' && (
            <ResearchDataCenter
              city={selectedCity}
              simulation={simulation}
              records={simRecords}
              user={user}
              onSaveExperimentRecord={handleSaveExperimentRecord}
              onDeleteExperimentRecord={handleDeleteExperimentRecord}
              onApplyCsvRainfall={(series, labels) => {
                setSimMode('custom-rainfall');
                setUploadedCsvInput({ series, labels });
                setActiveTab('dashboard');
              }}
              onExportPdf={handleExportPdf}
            />
          )}
        </main>

        {/* Quiet Footer */}
        <footer className="bg-white border-t border-[#DCE6F0] py-4 px-4 sm:px-6 text-xs text-slate-500">
          <div className="max-w-[1440px] mx-auto flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <div>
              <span className="font-display font-bold text-[#153B63] mr-2">DRAINAGEX</span>
              <span>Understand the Flow. Predict the Risk. Prevent the Flood.</span>
            </div>
            <div>
              Educational urban hydrology screening platform · Live weather via Open-Meteo / NASA POWER · Map context via OpenStreetMap
            </div>
          </div>
        </footer>
      </div>
    </ErrorBoundary>
  );
}
