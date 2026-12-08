export interface CityInfo {
  id: string;
  name: string;
  district?: string;
  state: string;
  country: string;
  countryCode: string;
  latitude: number;
  longitude: number;
  elevationM: number | null;
  timezone: string;
  population?: number;
}

export interface HourlyWeatherPoint {
  time: string;
  precipitationMm: number;
  rainMm: number;
  precipitationProbPct: number | null;
  temperatureC: number;
  windSpeedKmh: number;
}

export interface DailyWeatherPoint {
  date: string;
  precipitationSumMm: number;
  rainSumMm: number;
  precipitationProbMaxPct: number | null;
  tempMaxC: number;
  tempMinC: number;
}

export interface ImdWarning {
  title: string;
  severity: string;
  validUntil?: string;
}

export interface WeatherData {
  source: string;
  fetchedAt: string;
  stale: boolean;
  unavailableReason?: string;
  timezone: string;
  elevationM: number | null;
  current: {
    temperatureC: number | null;
    precipitationMm: number | null;
    rainMm: number | null;
    humidityPct: number | null;
    windSpeedKmh: number | null;
    windDirectionDeg: number | null;
    cloudCoverPct: number | null;
    weatherCode: number | null;
    weatherLabel: string;
    localTimeIso: string;
  };
  lastHourRainMm: number | null;
  last24HoursRainMm: number | null;
  hourly: HourlyWeatherPoint[];
  daily: DailyWeatherPoint[];
  imdStatus: {
    available: boolean;
    note: string;
    warnings: ImdWarning[];
  };
  nasaGpmStatus: {
    available: boolean;
    providerLabel: string;
    resolutionNote: string;
    latencyNote: string;
    recentDailySeries: Array<{ date: string; precipitationMm: number }>;
  };
}

export interface HistoricalWeatherResult {
  source: string;
  fetchedAt: string;
  startDate: string;
  endDate: string;
  daily: DailyWeatherPoint[];
}

export interface OsmRoadFeature {
  id: string;
  name: string;
  highway: string;
  coords: [number, number][];
}

export interface OsmWaterFeature {
  id: string;
  name: string;
  waterType: string;
  isArea: boolean;
  coords: [number, number][];
}

export interface OsmContextData {
  source: string;
  fetchedAt: string;
  available: boolean;
  disclaimer: string;
  roads: OsmRoadFeature[];
  waterways: OsmWaterFeature[];
}

export interface ElevationGridPoint {
  lat: number;
  lng: number;
  elevationM: number;
}

export type DrainageNodeType = 'junction' | 'storage' | 'pump' | 'outlet';

export interface DrainageNode {
  id: string;
  label: string;
  type: DrainageNodeType;
  lat: number;
  lng: number;
  x: number;
  y: number;
  elevationM: number;
  initialLevelM: number;
  areaSqM: number;
  maxLevelM: number;
  storageCapacityM3: number;
  pumpCapacityM3s: number;
}

export interface DrainageEdge {
  id: string;
  source: string;
  target: string;
  lengthM: number;
  diameterM: number;
  maxCapacityM3s: number;
  slope: number;
  blocked: boolean;
}

export interface DrainageNetwork {
  id: string;
  name: string;
  cityName: string;
  country: string;
  latitude: number;
  longitude: number;
  catchmentAreaSqM: number;
  runoffCoefficient: number;
  nodes: DrainageNode[];
  edges: DrainageEdge[];
  createdAt: string;
  updatedAt: string;
}

export interface SimulationInput {
  mode: 'live-weather' | 'custom-rainfall' | 'disaster';
  dataSourceTag: 'LIVE' | 'FORECAST' | 'CUSTOM' | 'DISASTER';
  rainfallSeriesMmHr: number[];
  timeLabels: string[];
  dtSeconds: number;
  catchmentAreaSqM: number;
  runoffCoefficient: number;
}

export interface NodeSimulationResult {
  nodeId: string;
  label: string;
  type: DrainageNodeType;
  levelsM: number[];
  qInM3s: number[];
  qOutM3s: number[];
  velocityMs: number[];
  peakLevelM: number;
  maxLevelM: number;
  overflowVolumeM3: number;
  overloaded: boolean;
  risk: 'Low' | 'Moderate' | 'High';
  reason: string;
}

export interface EdgeFlowResult {
  edgeId: string;
  source: string;
  target: string;
  peakFlowM3s: number;
  maxCapacityM3s: number;
  utilizationPct: number;
  velocityMs: number;
  overloaded: boolean;
  blocked: boolean;
}

export interface MatrixAnalysisResult {
  nodeIds: string[];
  nodeLabels: string[];
  adjacency: number[][];
  reachability2: number[][];
  reachability3: number[][];
  inDegrees: number[];
  outDegrees: number[];
  connectedComponents: string[][];
  isolatedNodeIds: string[];
}

export interface EngineeringRecommendation {
  id: string;
  severity: 'High' | 'Moderate' | 'Info';
  title: string;
  reason: string;
  proposedAction: string;
  actionType: 'unblock' | 'upsize' | 'storage' | 'pump' | 'connect';
  targetId?: string;
  projectedPeakReductionPct: number;
}

export interface SimulationResult {
  mode: SimulationInput['mode'];
  dataSourceTag: SimulationInput['dataSourceTag'];
  timestamps: string[];
  rainfallIntensityMmHr: number[];
  runoffVolumeStepM3: number[];
  systemInflowM3s: number[];
  systemOutflowM3s: number[];
  cumulativeRainfallMm: number;
  totalRunoffM3: number;
  totalInflowM3: number;
  totalOutflowM3: number;
  peakWaterLevelM: number;
  nodeResults: Record<string, NodeSimulationResult>;
  edgeFlows: Record<string, EdgeFlowResult>;
  overloadedNodeIds: string[];
  bottleneckEdgeIds: string[];
  blockedEdgeIds: string[];
  matrixAnalysis: MatrixAnalysisResult;
  recommendations: EngineeringRecommendation[];
}

export interface SimulationRecord {
  id: string;
  title: string;
  cityName: string;
  mode: 'live-weather' | 'custom-rainfall' | 'disaster';
  weatherProvider: string;
  totalRainfallMm: number;
  peakIntensityMmHr: number;
  totalRunoffM3: number;
  peakWaterLevelM: number;
  overloadedCount: number;
  blockedCount: number;
  summaryNote: string;
  createdAt: string;
}
