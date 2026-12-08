import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import type {
  CityInfo,
  DrainageEdge,
  DrainageNetwork,
  DrainageNode,
  DrainageNodeType,
  ElevationGridPoint,
  OsmContextData,
  SimulationResult,
  WeatherData,
} from '../types/drainage';

interface LiveCityMapProps {
  city: CityInfo;
  weather: WeatherData | null;
  osm: OsmContextData | null;
  elevationGrid: ElevationGridPoint[];
  network: DrainageNetwork;
  simulation: SimulationResult;
  onAddNodeFromMap: (node: DrainageNode) => void;
  onAddEdgeFromMap: (edge: DrainageEdge) => void;
  onToggleEdgeBlocked: (edgeId: string) => void;
}

export function LiveCityMap({
  city,
  weather,
  osm,
  elevationGrid,
  network,
  simulation,
  onAddNodeFromMap,
  onAddEdgeFromMap,
  onToggleEdgeBlocked,
}: LiveCityMapProps) {
  const mapElRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layersRef = useRef<{
    roads: L.LayerGroup;
    waterways: L.LayerGroup;
    rainfall: L.LayerGroup;
    terrain: L.LayerGroup;
    network: L.LayerGroup;
    hotspots: L.LayerGroup;
  } | null>(null);

  const [showRainfall, setShowRainfall] = useState(true);
  const [showWaterways, setShowWaterways] = useState(true);
  const [showRoads, setShowRoads] = useState(true);
  const [showNetwork, setShowNetwork] = useState(true);
  const [showHotspots, setShowHotspots] = useState(true);
  const [showTerrain, setShowTerrain] = useState(false);

  const [placementMode, setPlacementMode] = useState<'inspect' | DrainageNodeType>('inspect');
  const [connectSourceId, setConnectSourceId] = useState<string>('');
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);

  // Initialize Leaflet map once
  useEffect(() => {
    if (!mapElRef.current || mapRef.current) return;

    const map = L.map(mapElRef.current, {
      center: [city.latitude, city.longitude],
      zoom: 14,
      zoomControl: true,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
    }).addTo(map);

    const groups = {
      roads: L.layerGroup().addTo(map),
      waterways: L.layerGroup().addTo(map),
      rainfall: L.layerGroup().addTo(map),
      terrain: L.layerGroup(),
      network: L.layerGroup().addTo(map),
      hotspots: L.layerGroup().addTo(map),
    };

    mapRef.current = map;
    layersRef.current = groups;

    return () => {
      map.remove();
      mapRef.current = null;
      layersRef.current = null;
    };
  }, []);

  // Recenter when city changes
  useEffect(() => {
    if (mapRef.current) {
      mapRef.current.setView([city.latitude, city.longitude], 14);
    }
  }, [city.latitude, city.longitude]);

  // Handle map click to place virtual nodes
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const handleClick = (e: L.LeafletMouseEvent) => {
      if (placementMode === 'inspect') return;
      const idx = network.nodes.length + 1;
      const prefix =
        placementMode === 'storage'
          ? 'S'
          : placementMode === 'pump'
          ? 'P'
          : placementMode === 'outlet'
          ? 'O'
          : 'J';
      const id = `${prefix}${idx}_${Date.now().toString().slice(-3)}`;

      // Sample nearest DEM point if available
      let nearestElev = weather?.elevationM ?? city.elevationM ?? 100;
      if (elevationGrid.length > 0) {
        let bestDist = Infinity;
        for (const pt of elevationGrid) {
          const d = Math.hypot(pt.lat - e.latlng.lat, pt.lng - e.latlng.lng);
          if (d < bestDist) {
            bestDist = d;
            nearestElev = pt.elevationM;
          }
        }
      }

      const newNode: DrainageNode = {
        id,
        label: `${prefix}${idx} ${placementMode.charAt(0).toUpperCase() + placementMode.slice(1)}`,
        type: placementMode,
        lat: Number(e.latlng.lat.toFixed(6)),
        lng: Number(e.latlng.lng.toFixed(6)),
        x: 120 + (idx % 5) * 140,
        y: 90 + Math.floor(idx / 5) * 130,
        elevationM: Number(nearestElev.toFixed(1)),
        initialLevelM: 0.25,
        areaSqM: placementMode === 'storage' ? 380 : 120,
        maxLevelM: placementMode === 'storage' ? 3.2 : 2.3,
        storageCapacityM3: placementMode === 'storage' ? 1200 : 280,
        pumpCapacityM3s: placementMode === 'pump' ? 2.2 : placementMode === 'outlet' ? 5.5 : 0,
      };
      onAddNodeFromMap(newNode);
      setSelectedNodeId(id);
    };

    map.on('click', handleClick);
    return () => {
      map.off('click', handleClick);
    };
  }, [placementMode, network.nodes.length, city.elevationM, weather?.elevationM, elevationGrid, onAddNodeFromMap]);

  // Sync layers
  useEffect(() => {
    const map = mapRef.current;
    const layers = layersRef.current;
    if (!map || !layers) return;

    // Roads
    layers.roads.clearLayers();
    if (showRoads && osm?.roads) {
      for (const road of osm.roads) {
        L.polyline(road.coords, {
          color: '#64748B',
          weight: road.highway === 'trunk' || road.highway === 'primary' ? 2.5 : 1.5,
          opacity: 0.55,
          dashArray: '4 4',
        })
          .bindTooltip(`${road.name} (${road.highway}) — Surface road context`)
          .addTo(layers.roads);
      }
    }

    // Waterways
    layers.waterways.clearLayers();
    if (showWaterways && osm?.waterways) {
      for (const water of osm.waterways) {
        if (water.isArea) {
          L.polygon(water.coords, {
            color: '#1677D2',
            fillColor: '#37BFD3',
            fillOpacity: 0.35,
            weight: 1.5,
          })
            .bindTooltip(`${water.name} (${water.waterType})`)
            .addTo(layers.waterways);
        } else {
          L.polyline(water.coords, {
            color: '#0284C7',
            weight: 3,
            opacity: 0.75,
          })
            .bindTooltip(`${water.name} (${water.waterType})`)
            .addTo(layers.waterways);
        }
      }
    }

    // Rainfall spatial overlay
    layers.rainfall.clearLayers();
    if (showRainfall) {
      const currentRain = weather?.current.rainMm ?? 0;
      const nextPeak = Math.max(
        currentRain,
        ...(simulation.rainfallIntensityMmHr.slice(0, 6) || [0])
      );
      const radiusMeters = 1350;
      const color = nextPeak >= 25 ? '#DC5555' : nextPeak >= 8 ? '#E7A23B' : '#37BFD3';
      L.circle([city.latitude, city.longitude], {
        radius: radiusMeters,
        color,
        weight: 1.5,
        fillColor: color,
        fillOpacity: Math.min(0.28, 0.08 + nextPeak * 0.005),
      })
        .bindTooltip(
          `Catchment Rainfall Zone · Current: ${currentRain.toFixed(1)} mm | Peak Sim Input: ${nextPeak.toFixed(
            1
          )} mm/hr`
        )
        .addTo(layers.rainfall);
    }

    // Terrain & elevation grid
    layers.terrain.clearLayers();
    if (showTerrain && elevationGrid.length > 0) {
      if (!map.hasLayer(layers.terrain)) layers.terrain.addTo(map);
      const minE = Math.min(...elevationGrid.map((g) => g.elevationM));
      const maxE = Math.max(...elevationGrid.map((g) => g.elevationM));
      for (const pt of elevationGrid) {
        const norm = maxE > minE ? (pt.elevationM - minE) / (maxE - minE) : 0.5;
        const fill = norm < 0.33 ? '#DC5555' : norm < 0.66 ? '#E7A23B' : '#21966B';
        L.circleMarker([pt.lat, pt.lng], {
          radius: 5,
          color: '#153B63',
          weight: 1,
          fillColor: fill,
          fillOpacity: 0.75,
        })
          .bindTooltip(`DEM Elevation: ${pt.elevationM.toFixed(1)} m ASL`)
          .addTo(layers.terrain);
      }
    } else if (map.hasLayer(layers.terrain)) {
      map.removeLayer(layers.terrain);
    }

    // Hotspots
    layers.hotspots.clearLayers();
    if (showHotspots) {
      for (const node of network.nodes) {
        const res = simulation.nodeResults[node.id];
        if (!res || res.risk === 'Low') continue;
        const color = res.risk === 'High' ? '#DC5555' : '#E7A23B';
        L.circle([node.lat, node.lng], {
          radius: res.risk === 'High' ? 190 : 125,
          color,
          weight: 1.5,
          fillColor: color,
          fillOpacity: res.risk === 'High' ? 0.28 : 0.18,
        })
          .bindPopup(
            `<div style="font-family: DM Sans, sans-serif; font-size: 12px;">
              <strong>${node.label}</strong> (${res.risk} Simulated Risk)<br/>
              Peak Level: ${res.peakLevelM} m / ${res.maxLevelM} m<br/>
              ${res.reason}
            </div>`
          )
          .addTo(layers.hotspots);
      }
    }

    // Virtual Drainage Network
    layers.network.clearLayers();
    if (showNetwork) {
      const nodeMap = new Map(network.nodes.map((n) => [n.id, n]));
      for (const edge of network.edges) {
        const src = nodeMap.get(edge.source);
        const dst = nodeMap.get(edge.target);
        if (!src || !dst) continue;
        const flow = simulation.edgeFlows[edge.id];
        const color = edge.blocked
          ? '#DC5555'
          : flow?.overloaded
          ? '#E7A23B'
          : '#1677D2';

        const poly = L.polyline(
          [
            [src.lat, src.lng],
            [dst.lat, dst.lng],
          ],
          {
            color,
            weight: edge.blocked ? 4 : 3.5,
            dashArray: edge.blocked ? '6 6' : undefined,
          }
        )
          .bindPopup(
            `<div style="font-family: DM Sans, sans-serif; font-size: 12px;">
              <strong>Pipe ${edge.id}</strong> (${src.label} → ${dst.label})<br/>
              Diameter: ${edge.diameterM} m | Cap: ${edge.maxCapacityM3s} m³/s<br/>
              Peak Flow: ${flow?.peakFlowM3s ?? 0} m³/s (${flow?.utilizationPct ?? 0}%)<br/>
              Status: ${edge.blocked ? 'BLOCKED' : 'Active'}
            </div>`
          )
          .addTo(layers.network);

        poly.on('dblclick', () => onToggleEdgeBlocked(edge.id));
      }

      for (const node of network.nodes) {
        const res = simulation.nodeResults[node.id];
        const fill =
          res?.risk === 'High'
            ? '#DC5555'
            : res?.risk === 'Moderate'
            ? '#E7A23B'
            : node.type === 'outlet'
            ? '#20A995'
            : node.type === 'storage'
            ? '#37BFD3'
            : '#1677D2';

        const marker = L.circleMarker([node.lat, node.lng], {
          radius: node.type === 'storage' || node.type === 'outlet' ? 9 : 7,
          color: '#FFFFFF',
          weight: 2,
          fillColor: fill,
          fillOpacity: 1,
        })
          .bindPopup(
            `<div style="font-family: DM Sans, sans-serif; font-size: 12px;">
              <strong>${node.label}</strong> (${node.type})<br/>
              Elevation: ${node.elevationM} m | Peak Head: ${res?.peakLevelM ?? 0} m<br/>
              Risk: <strong>${res?.risk ?? 'Low'}</strong><br/>
              ${res?.reason ?? ''}
            </div>`
          )
          .addTo(layers.network);

        marker.on('click', () => setSelectedNodeId(node.id));
      }
    }
  }, [
    city,
    weather,
    osm,
    elevationGrid,
    network,
    simulation,
    showRoads,
    showWaterways,
    showRainfall,
    showTerrain,
    showHotspots,
    showNetwork,
    onToggleEdgeBlocked,
  ]);

  const selectedNode = network.nodes.find((n) => n.id === selectedNodeId);
  const selectedNodeSim = selectedNode ? simulation.nodeResults[selectedNode.id] : null;

  return (
    <div className="space-y-4">
      {/* Important OSM vs Underground GIS Disclaimer */}
      <div className="bg-white border border-[#DCE6F0] rounded-xl px-4 py-3 flex flex-col md:flex-row md:items-center md:justify-between gap-2">
        <div className="text-xs text-slate-600">
          <span className="font-mono font-semibold text-[#153B63] mr-2">GIS DATA BOUNDARY:</span>
          {osm?.disclaimer ||
            'OpenStreetMap road and waterway vectors provide geographical surface context only. They do not represent verified underground municipal storm drains.'}
        </div>
        <span className="font-mono text-[11px] text-[#1677D2] shrink-0">
          Virtual Network Overlay · {network.nodes.length} nodes
        </span>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-4 gap-5">
        {/* Left Map Controls & Layers */}
        <div className="bg-white border border-[#DCE6F0] rounded-xl p-4 space-y-5">
          <div>
            <h3 className="font-display text-sm font-bold text-[#153B63] mb-2.5">
              Map Layer Controls
            </h3>
            <div className="space-y-2 text-xs">
              {[
                { label: 'Virtual Drainage Network', checked: showNetwork, set: setShowNetwork },
                { label: 'Simulated Waterlogging Hotspots', checked: showHotspots, set: setShowHotspots },
                { label: 'Rainfall Intensity Zone', checked: showRainfall, set: setShowRainfall },
                { label: 'OSM Waterways & Lakes', checked: showWaterways, set: setShowWaterways },
                { label: 'OSM Road Arteries', checked: showRoads, set: setShowRoads },
                { label: 'DEM Terrain Elevation Grid', checked: showTerrain, set: setShowTerrain },
              ].map((layer) => (
                <label key={layer.label} className="flex items-center justify-between cursor-pointer py-1">
                  <span className="text-slate-700">{layer.label}</span>
                  <input
                    type="checkbox"
                    checked={layer.checked}
                    onChange={(e) => layer.set(e.target.checked)}
                    className="accent-[#1677D2] w-4 h-4"
                  />
                </label>
              ))}
            </div>
          </div>

          <div className="border-t border-slate-100 pt-4">
            <h3 className="font-display text-sm font-bold text-[#153B63] mb-2">
              Place Virtual Infrastructure
            </h3>
            <p className="text-xs text-slate-500 mb-2.5">
              Select a node type and click anywhere on the city map to anchor it using real coordinates and DEM elevation.
            </p>
            <div className="grid grid-cols-2 gap-1.5">
              {(
                [
                  { id: 'inspect', label: 'Inspect Map' },
                  { id: 'junction', label: '+ Junction' },
                  { id: 'storage', label: '+ Storage Tank' },
                  { id: 'pump', label: '+ Pump Station' },
                  { id: 'outlet', label: '+ Outlet' },
                ] as const
              ).map((tool) => (
                <button
                  key={tool.id}
                  type="button"
                  onClick={() => setPlacementMode(tool.id)}
                  className={`px-2.5 py-1.5 text-xs font-medium rounded-lg border transition-colors ${
                    placementMode === tool.id
                      ? 'bg-[#1677D2] text-white border-[#1677D2]'
                      : 'bg-[#F5F9FC] text-[#153B63] border-[#DCE6F0] hover:bg-[#E7F1FA]'
                  }`}
                >
                  {tool.label}
                </button>
              ))}
            </div>
          </div>

          {/* Connect two nodes directly on map */}
          <div className="border-t border-slate-100 pt-4">
            <h3 className="font-display text-sm font-bold text-[#153B63] mb-2">
              Connect Pipe on Map
            </h3>
            <div className="space-y-2">
              <select
                value={connectSourceId}
                onChange={(e) => setConnectSourceId(e.target.value)}
                className="w-full px-2.5 py-1.5 text-xs bg-[#F5F9FC] border border-[#DCE6F0] rounded-lg text-[#153B63]"
              >
                <option value="">Select Source Node...</option>
                {network.nodes.map((n) => (
                  <option key={n.id} value={n.id}>
                    {n.label}
                  </option>
                ))}
              </select>
              <select
                value=""
                disabled={!connectSourceId}
                onChange={(e) => {
                  const targetId = e.target.value;
                  if (!connectSourceId || !targetId || connectSourceId === targetId) return;
                  onAddEdgeFromMap({
                    id: `E${network.edges.length + 1}_${Date.now().toString().slice(-3)}`,
                    source: connectSourceId,
                    target: targetId,
                    lengthM: 650,
                    diameterM: 1.0,
                    maxCapacityM3s: 1.9,
                    slope: 0.004,
                    blocked: false,
                  });
                  setConnectSourceId('');
                }}
                className="w-full px-2.5 py-1.5 text-xs bg-[#F5F9FC] border border-[#DCE6F0] rounded-lg text-[#153B63] disabled:opacity-50"
              >
                <option value="">Connect to Target Node...</option>
                {network.nodes
                  .filter((n) => n.id !== connectSourceId)
                  .map((n) => (
                    <option key={n.id} value={n.id}>
                      {n.label}
                    </option>
                  ))}
              </select>
            </div>
          </div>

          {selectedNode && selectedNodeSim && (
            <div className="border-t border-slate-100 pt-4">
              <div className="font-mono text-[11px] text-[#1677D2] font-semibold">
                SELECTED NODE · {selectedNodeSim.risk.toUpperCase()} RISK
              </div>
              <div className="text-sm font-bold text-[#153B63] mt-0.5">{selectedNode.label}</div>
              <div className="text-xs font-mono text-slate-500 mt-1 tabular-nums">
                {selectedNode.lat.toFixed(4)}, {selectedNode.lng.toFixed(4)} · {selectedNode.elevationM} m
              </div>
              <div className="text-xs text-slate-600 mt-1.5">{selectedNodeSim.reason}</div>
            </div>
          )}
        </div>

        {/* Main Leaflet Map Canvas */}
        <div className="xl:col-span-3 bg-white border border-[#DCE6F0] rounded-xl overflow-hidden flex flex-col">
          <div className="px-4 py-2.5 border-b border-slate-100 flex items-center justify-between text-xs">
            <span className="font-medium text-[#153B63]">
              Interactive City Twin Map — {city.name}, {city.country}
            </span>
            <span className="font-mono text-slate-500">
              {placementMode === 'inspect'
                ? 'Mode: Inspect (Click markers or double-click pipes to block/unblock)'
                : `Mode: Click map to place ${placementMode}`}
            </span>
          </div>
          <div ref={mapElRef} className="w-full h-[560px]" />
        </div>
      </div>
    </div>
  );
}
