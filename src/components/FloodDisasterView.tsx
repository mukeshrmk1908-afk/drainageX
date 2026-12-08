import { useMemo, useState } from 'react';
import { runHydraulicSimulation } from '../engine/mathEngine';
import type {
  DrainageNetwork,
  EngineeringRecommendation,
  SimulationInput,
  SimulationResult,
} from '../types/drainage';
import { PlotlyChart } from './PlotlyChart';

interface FloodDisasterViewProps {
  network: DrainageNetwork;
  baseInput: SimulationInput;
  baseSimulation: SimulationResult;
  onApplyNetworkFix: (updated: DrainageNetwork) => void;
}

type DisasterScenarioId =
  | 'heavy-rain'
  | 'extreme-cloudburst'
  | 'single-blockage'
  | 'multi-blockage'
  | 'reservoir-overflow'
  | 'low-capacity'
  | 'disconnection';

const DISASTER_SCENARIOS: Array<{
  id: DisasterScenarioId;
  label: string;
  description: string;
}> = [
  { id: 'heavy-rain', label: 'Heavy Rainfall (45 mm/hr)', description: 'Monsoon burst peaking at 45 mm/hr over 8h.' },
  { id: 'extreme-cloudburst', label: 'Extreme Cloudburst (95 mm/hr)', description: 'Severe storm surge peaking at 95 mm/hr.' },
  { id: 'single-blockage', label: 'Blocked Trunk Pipe', description: 'Simulates silt/debris blockage on primary collector.' },
  { id: 'multi-blockage', label: 'Multiple Blocked Pipes', description: 'Two downstream conduits fail simultaneously.' },
  { id: 'reservoir-overflow', label: 'Reservoir High Initial Head', description: 'Storage tank starts at 90% capacity before storm.' },
  { id: 'low-capacity', label: 'Insufficient Capacity (50%)', description: 'Halves effective pipe discharge capacity.' },
  { id: 'disconnection', label: 'Network Disconnection', description: 'Disconnects pump/outfall link from trunk.' },
];

export function FloodDisasterView({
  network,
  baseInput,
  baseSimulation,
  onApplyNetworkFix,
}: FloodDisasterViewProps) {
  const [selectedNodeId, setSelectedNodeId] = useState<string>(network.nodes[0]?.id ?? '');
  const [activeDisaster, setActiveDisaster] = useState<DisasterScenarioId>('heavy-rain');
  const [interventionApplied, setInterventionApplied] = useState(false);

  const disasterRun = useMemo(() => {
    let modNet: DrainageNetwork = {
      ...network,
      nodes: network.nodes.map((n) => ({ ...n })),
      edges: network.edges.map((e) => ({ ...e })),
    };
    let modInput: SimulationInput = { ...baseInput, mode: 'disaster', dataSourceTag: 'DISASTER' };
    let capMult = 1.0;

    if (activeDisaster === 'heavy-rain') {
      modInput = {
        ...modInput,
        rainfallSeriesMmHr: Array.from({ length: 12 }, (_, i) =>
          Number((45 * Math.exp(-Math.pow((i - 4) / 2.6, 2))).toFixed(2))
        ),
        timeLabels: Array.from({ length: 12 }, (_, i) => `T+${i}h`),
      };
    } else if (activeDisaster === 'extreme-cloudburst') {
      modInput = {
        ...modInput,
        rainfallSeriesMmHr: Array.from({ length: 12 }, (_, i) =>
          Number((95 * Math.exp(-Math.pow((i - 3) / 2.1, 2))).toFixed(2))
        ),
        timeLabels: Array.from({ length: 12 }, (_, i) => `T+${i}h`),
      };
    } else if (activeDisaster === 'single-blockage' && modNet.edges.length > 0) {
      modNet.edges[0].blocked = true;
    } else if (activeDisaster === 'multi-blockage') {
      if (modNet.edges[0]) modNet.edges[0].blocked = true;
      if (modNet.edges[2]) modNet.edges[2].blocked = true;
    } else if (activeDisaster === 'reservoir-overflow') {
      modNet.nodes = modNet.nodes.map((n) =>
        n.type === 'storage' ? { ...n, initialLevelM: n.maxLevelM * 0.9 } : n
      );
      modInput = {
        ...modInput,
        rainfallSeriesMmHr: Array.from({ length: 12 }, (_, i) =>
          Number((35 * Math.exp(-Math.pow((i - 4) / 3.0, 2))).toFixed(2))
        ),
        timeLabels: Array.from({ length: 12 }, (_, i) => `T+${i}h`),
      };
    } else if (activeDisaster === 'low-capacity') {
      capMult = 0.5;
    } else if (activeDisaster === 'disconnection' && modNet.edges.length > 0) {
      modNet.edges[modNet.edges.length - 1].blocked = true;
    }

    const stressResult = runHydraulicSimulation(modNet, modInput, { capacityMultiplier: capMult });

    // Intervention simulation: unblock all + boost capacities + add storage/pump headroom
    const fixedNet: DrainageNetwork = {
      ...modNet,
      nodes: modNet.nodes.map((n) =>
        n.type === 'storage'
          ? { ...n, areaSqM: Math.round(n.areaSqM * 1.4), initialLevelM: 0.2 }
          : n.type === 'pump'
          ? { ...n, pumpCapacityM3s: Number((n.pumpCapacityM3s * 1.5).toFixed(2)) }
          : n
      ),
      edges: modNet.edges.map((e) => ({
        ...e,
        blocked: false,
        maxCapacityM3s: Number((e.maxCapacityM3s * 1.45).toFixed(2)),
      })),
    };
    const postFixResult = runHydraulicSimulation(fixedNet, modInput);

    return { stressResult, postFixResult, fixedNet };
  }, [network, baseInput, activeDisaster]);

  const applyRecommendation = (rec: EngineeringRecommendation) => {
    let nextNet: DrainageNetwork = {
      ...network,
      nodes: network.nodes.map((n) => ({ ...n })),
      edges: network.edges.map((e) => ({ ...e })),
      updatedAt: new Date().toISOString(),
    };

    if (rec.actionType === 'unblock' && rec.targetId) {
      nextNet.edges = nextNet.edges.map((e) =>
        e.id === rec.targetId ? { ...e, blocked: false } : e
      );
    } else if (rec.actionType === 'upsize' && rec.targetId) {
      nextNet.edges = nextNet.edges.map((e) =>
        e.id === rec.targetId
          ? {
              ...e,
              diameterM: Number((e.diameterM * 1.25).toFixed(2)),
              maxCapacityM3s: Number((e.maxCapacityM3s * 1.6).toFixed(2)),
            }
          : e
      );
    } else if (rec.actionType === 'storage' && rec.targetId) {
      nextNet.nodes = nextNet.nodes.map((n) =>
        n.id === rec.targetId
          ? {
              ...n,
              areaSqM: Math.round(n.areaSqM * 1.45),
              pumpCapacityM3s: Number((n.pumpCapacityM3s + 1.5).toFixed(2)),
            }
          : n
      );
    } else if (rec.actionType === 'connect' && rec.targetId) {
      const outlet = nextNet.nodes.find((n) => n.type === 'outlet') || nextNet.nodes[nextNet.nodes.length - 1];
      if (outlet && outlet.id !== rec.targetId) {
        nextNet.edges.push({
          id: `E_REC_${Date.now().toString().slice(-3)}`,
          source: rec.targetId,
          target: outlet.id,
          lengthM: 600,
          diameterM: 1.0,
          maxCapacityM3s: 2.0,
          slope: 0.005,
          blocked: false,
        });
      }
    }
    onApplyNetworkFix(nextNet);
  };

  const nodeResultsList = Object.values(baseSimulation.nodeResults);
  const inspectedNode = baseSimulation.nodeResults[selectedNodeId] || nodeResultsList[0];

  return (
    <div className="space-y-6">
      {/* Engineering Screening Disclaimer */}
      <div className="bg-white border border-[#DCE6F0] rounded-xl px-4 py-3 text-xs text-slate-600">
        <span className="font-mono font-semibold text-[#153B63] mr-2">ENGINEERING SCREENING NOTICE:</span>
        Risk ratings (Low / Moderate / High) are computed transparently from your virtual network geometry and rainfall input. This module is an educational engineering screening tool, not an official emergency flood warning system.
      </div>

      {/* Flood Risk Screening Table + Mathematical Reasoning */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div className="lg:col-span-2 bg-white border border-[#DCE6F0] rounded-xl p-5 overflow-x-auto">
          <div className="flex items-center justify-between mb-3">
            <div>
              <span className="font-mono text-[11px] text-[#1677D2]">▲ SIMULATED RISK SCREENING</span>
              <h2 className="font-display text-base font-bold text-[#153B63]">
                Junction Water Levels & Overload Diagnostics
              </h2>
            </div>
            <span className="font-mono text-xs text-slate-500">Click row to inspect math</span>
          </div>

          <table className="w-full text-xs text-left border-collapse">
            <thead>
              <tr className="border-b border-[#DCE6F0] text-slate-500">
                <th className="py-2 pr-3">Node</th>
                <th className="py-2 pr-3">Type</th>
                <th className="py-2 pr-3 text-right">Peak Head (m)</th>
                <th className="py-2 pr-3 text-right">Design Max (m)</th>
                <th className="py-2 pr-3 text-right">Overflow (m³)</th>
                <th className="py-2 text-right">Risk</th>
              </tr>
            </thead>
            <tbody>
              {nodeResultsList.map((nr) => {
                const riskColor =
                  nr.risk === 'High'
                    ? 'text-[#DC5555]'
                    : nr.risk === 'Moderate'
                    ? 'text-[#B45309]'
                    : 'text-[#21966B]';
                const riskGlyph = nr.risk === 'High' ? '✖' : nr.risk === 'Moderate' ? '▲' : '●';
                return (
                  <tr
                    key={nr.nodeId}
                    onClick={() => setSelectedNodeId(nr.nodeId)}
                    className={`border-b border-slate-100 cursor-pointer transition-colors ${
                      selectedNodeId === nr.nodeId ? 'bg-[#EBF4FC]' : 'hover:bg-[#F5F9FC]'
                    }`}
                  >
                    <td className="py-2.5 pr-3 font-medium text-[#153B63]">{nr.label}</td>
                    <td className="py-2.5 pr-3 font-mono text-slate-500 uppercase">{nr.type}</td>
                    <td className="py-2.5 pr-3 text-right font-mono tabular-nums">{nr.peakLevelM.toFixed(2)}</td>
                    <td className="py-2.5 pr-3 text-right font-mono tabular-nums">{nr.maxLevelM.toFixed(2)}</td>
                    <td className="py-2.5 pr-3 text-right font-mono tabular-nums">{nr.overflowVolumeM3.toFixed(1)}</td>
                    <td className={`py-2.5 text-right font-mono font-semibold ${riskColor}`}>
                      {riskGlyph} {nr.risk}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* Selected Node Mathematical Justification */}
        <div className="bg-white border border-[#DCE6F0] rounded-xl p-5 space-y-3">
          <span className="font-mono text-[11px] text-[#1677D2]">MATHEMATICAL EXPLANATION</span>
          {inspectedNode ? (
            <>
              <h3 className="font-display text-base font-bold text-[#153B63]">
                {inspectedNode.label}
              </h3>
              <p className="text-xs text-slate-600 leading-relaxed">{inspectedNode.reason}</p>
              <div className="p-3 bg-[#F5F9FC] border border-[#DCE6F0] rounded-lg font-mono text-xs space-y-1 tabular-nums">
                <div>Peak Level: {inspectedNode.peakLevelM} m</div>
                <div>Capacity Limit: {inspectedNode.maxLevelM} m</div>
                <div>Surcharge Ratio: {Math.round((inspectedNode.peakLevelM / inspectedNode.maxLevelM) * 100)}%</div>
                <div>Overflow Volume: {inspectedNode.overflowVolumeM3} m³</div>
              </div>
            </>
          ) : (
            <p className="text-xs text-slate-500">Select a junction to view hydraulic details.</p>
          )}
        </div>
      </div>

      {/* Disaster Simulation Mode */}
      <div className="bg-white border border-[#DCE6F0] rounded-xl p-5 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
          <div>
            <span className="font-mono text-[11px] text-[#DC5555] font-semibold">
              HYPOTHETICAL DISASTER SIMULATION MODE
            </span>
            <h2 className="font-display text-lg font-bold text-[#153B63]">
              Emergency Stress-Testing & Recovery Comparison
            </h2>
          </div>

          <button
            type="button"
            onClick={() => {
              onApplyNetworkFix(disasterRun.fixedNet);
              setInterventionApplied(true);
            }}
            className="px-4 py-2 text-xs font-medium bg-[#20A995] hover:bg-[#198C7B] text-white rounded-lg whitespace-nowrap transition-colors"
          >
            {interventionApplied ? 'Interventions Applied to Network' : 'Apply Emergency Mitigation to Network'}
          </button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2">
          {DISASTER_SCENARIOS.map((sc) => (
            <button
              key={sc.id}
              type="button"
              onClick={() => {
                setActiveDisaster(sc.id);
                setInterventionApplied(false);
              }}
              className={`p-2.5 text-left rounded-lg border text-xs transition-colors ${
                activeDisaster === sc.id
                  ? 'bg-[#153B63] text-white border-[#153B63]'
                  : 'bg-[#F5F9FC] text-[#153B63] border-[#DCE6F0] hover:bg-[#E7F1FA]'
              }`}
            >
              <div className="font-semibold leading-snug">{sc.label}</div>
            </button>
          ))}
        </div>

        {/* Before / During / After Comparison */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div className="p-4 bg-[#F5F9FC] border border-[#DCE6F0] rounded-xl">
            <div className="font-mono text-[11px] text-slate-500">1. INITIAL SYSTEM CONDITION</div>
            <div className="font-mono text-2xl font-bold text-[#153B63] mt-1 tabular-nums">
              {baseSimulation.peakWaterLevelM.toFixed(2)} m
            </div>
            <div className="text-xs text-slate-600 mt-1">
              Overloaded junctions: {baseSimulation.overloadedNodeIds.length} · Blocked pipes: {baseSimulation.blockedEdgeIds.length}
            </div>
          </div>

          <div className="p-4 bg-[#FEF2F2] border border-[#DC5555]/40 rounded-xl">
            <div className="font-mono text-[11px] text-[#DC5555] font-semibold">2. DURING DISASTER STRESS</div>
            <div className="font-mono text-2xl font-bold text-[#DC5555] mt-1 tabular-nums">
              {disasterRun.stressResult.peakWaterLevelM.toFixed(2)} m
            </div>
            <div className="text-xs text-slate-700 mt-1">
              Overloaded junctions: {disasterRun.stressResult.overloadedNodeIds.length} · Runoff: {disasterRun.stressResult.totalRunoffM3.toLocaleString()} m³
            </div>
          </div>

          <div className="p-4 bg-[#ECFDF5] border border-[#21966B]/40 rounded-xl">
            <div className="font-mono text-[11px] text-[#21966B] font-semibold">3. AFTER INTERVENTION</div>
            <div className="font-mono text-2xl font-bold text-[#21966B] mt-1 tabular-nums">
              {disasterRun.postFixResult.peakWaterLevelM.toFixed(2)} m
            </div>
            <div className="text-xs text-slate-700 mt-1">
              Overloaded junctions: {disasterRun.postFixResult.overloadedNodeIds.length} · Blocked pipes cleared
            </div>
          </div>
        </div>

        <PlotlyChart
          height={290}
          data={[
            {
              x: baseSimulation.timestamps,
              y: Object.values(baseSimulation.nodeResults)[0]?.levelsM ?? [],
              type: 'scatter',
              mode: 'lines',
              name: 'Baseline Condition (m)',
              line: { color: '#64748B', width: 2 },
            },
            {
              x: disasterRun.stressResult.timestamps,
              y: Object.values(disasterRun.stressResult.nodeResults).reduce(
                (maxArr, nr) =>
                  nr.levelsM.map((v, i) => Math.max(v, maxArr[i] ?? 0)),
                [] as number[]
              ),
              type: 'scatter',
              mode: 'lines',
              name: 'During Disaster Stress (Max Node m)',
              line: { color: '#DC5555', width: 2.5 },
            },
            {
              x: disasterRun.postFixResult.timestamps,
              y: Object.values(disasterRun.postFixResult.nodeResults).reduce(
                (maxArr, nr) =>
                  nr.levelsM.map((v, i) => Math.max(v, maxArr[i] ?? 0)),
                [] as number[]
              ),
              type: 'scatter',
              mode: 'lines',
              name: 'After Engineering Intervention (m)',
              line: { color: '#21966B', width: 2.5, dash: 'dash' },
            },
          ]}
          layout={{
            title: { text: 'Scenario Comparison: Peak Water Head Trajectory (m)', font: { size: 13 } },
            yaxis: { title: { text: 'Water Level (m)' } },
            legend: { orientation: 'h', y: 1.15 },
          }}
        />
      </div>

      {/* Smart Rule-Based Engineering Recommendations */}
      <div className="bg-white border border-[#DCE6F0] rounded-xl p-5 space-y-4">
        <div>
          <span className="font-mono text-[11px] text-[#20A995] font-semibold">
            RULE-BASED ENGINEERING RECOMMENDATIONS
          </span>
          <h2 className="font-display text-base font-bold text-[#153B63]">
            Simulation-Driven Mitigation Actions
          </h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {baseSimulation.recommendations.map((rec) => (
            <div
              key={rec.id}
              className="p-4 bg-[#F5F9FC] border border-[#DCE6F0] rounded-xl flex flex-col justify-between gap-3"
            >
              <div>
                <div className="flex items-center justify-between gap-2 mb-1">
                  <span
                    className={`font-mono text-[11px] font-semibold ${
                      rec.severity === 'High'
                        ? 'text-[#DC5555]'
                        : rec.severity === 'Moderate'
                        ? 'text-[#B45309]'
                        : 'text-[#21966B]'
                    }`}
                  >
                    {rec.severity.toUpperCase()} PRIORITY
                  </span>
                  {rec.projectedPeakReductionPct > 0 && (
                    <span className="font-mono text-[11px] text-[#20A995]">
                      Est. Peak Reduction: ~{rec.projectedPeakReductionPct}%
                    </span>
                  )}
                </div>
                <h3 className="text-sm font-bold text-[#153B63]">{rec.title}</h3>
                <p className="text-xs text-slate-600 mt-1">{rec.reason}</p>
                <p className="text-xs font-medium text-[#153B63] mt-1.5">{rec.proposedAction}</p>
              </div>

              {rec.severity !== 'Info' && (
                <button
                  type="button"
                  onClick={() => applyRecommendation(rec)}
                  className="self-start px-3 py-1.5 text-xs font-medium bg-[#1677D2] hover:bg-[#125FA8] text-white rounded-lg transition-colors"
                >
                  Apply & Rerun Simulation
                </button>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
