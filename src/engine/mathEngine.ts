import type {
  DrainageEdge,
  DrainageNetwork,
  DrainageNode,
  EdgeFlowResult,
  EngineeringRecommendation,
  MatrixAnalysisResult,
  NodeSimulationResult,
  SimulationInput,
  SimulationResult,
} from '../types/drainage';

export function multiplyMatrices(a: number[][], b: number[][]): number[][] {
  const n = a.length;
  const out = Array.from({ length: n }, () => Array(n).fill(0));
  for (let i = 0; i < n; i++) {
    for (let k = 0; k < n; k++) {
      if (a[i][k] === 0) continue;
      for (let j = 0; j < n; j++) {
        out[i][j] += a[i][k] * b[k][j];
      }
    }
  }
  return out;
}

export function analyzeNetworkMatrix(
  nodes: DrainageNode[],
  edges: DrainageEdge[]
): MatrixAnalysisResult {
  const n = nodes.length;
  const nodeIds = nodes.map((nd) => nd.id);
  const nodeLabels = nodes.map((nd) => nd.label);
  const idxMap = new Map<string, number>();
  nodeIds.forEach((id, idx) => idxMap.set(id, idx));

  const adjacency = Array.from({ length: n }, () => Array(n).fill(0));
  const undirected = Array.from({ length: n }, () => Array(n).fill(0));
  const inDegrees = Array(n).fill(0);
  const outDegrees = Array(n).fill(0);

  for (const edge of edges) {
    if (edge.blocked) continue;
    const u = idxMap.get(edge.source);
    const v = idxMap.get(edge.target);
    if (u !== undefined && v !== undefined && u !== v) {
      adjacency[u][v] = 1;
      undirected[u][v] = 1;
      undirected[v][u] = 1;
    }
  }

  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      if (adjacency[i][j] > 0) {
        outDegrees[i] += 1;
        inDegrees[j] += 1;
      }
    }
  }

  const reachability2 = n > 0 ? multiplyMatrices(adjacency, adjacency) : [];
  const reachability3 = n > 0 ? multiplyMatrices(reachability2, adjacency) : [];

  const visited = new Set<number>();
  const connectedComponents: string[][] = [];
  for (let i = 0; i < n; i++) {
    if (visited.has(i)) continue;
    const queue = [i];
    const comp: string[] = [];
    visited.add(i);
    while (queue.length > 0) {
      const curr = queue.shift()!;
      comp.push(nodeIds[curr]);
      for (let nxt = 0; nxt < n; nxt++) {
        if (undirected[curr][nxt] === 1 && !visited.has(nxt)) {
          visited.add(nxt);
          queue.push(nxt);
        }
      }
    }
    connectedComponents.push(comp);
  }

  const isolatedNodeIds = nodeIds.filter((_, i) => inDegrees[i] === 0 && outDegrees[i] === 0);

  return {
    nodeIds,
    nodeLabels,
    adjacency,
    reachability2,
    reachability3,
    inDegrees,
    outDegrees,
    connectedComponents,
    isolatedNodeIds,
  };
}

export function trapezoidalIntegrate(values: number[], dt: number): number {
  if (values.length === 0) return 0;
  if (values.length === 1) return values[0] * dt;
  let sum = 0;
  for (let i = 0; i < values.length - 1; i++) {
    sum += 0.5 * (values[i] + values[i + 1]) * dt;
  }
  return sum;
}

export function runHydraulicSimulation(
  network: DrainageNetwork,
  input: SimulationInput,
  options?: { capacityMultiplier?: number; intensityMultiplier?: number }
): SimulationResult {
  const capMult = options?.capacityMultiplier ?? 1;
  const intMult = options?.intensityMultiplier ?? 1;
  const nodes = network.nodes;
  const edges = network.edges;
  const matrixAnalysis = analyzeNetworkMatrix(nodes, edges);

  const steps = Math.max(1, input.rainfallSeriesMmHr.length);
  const dt = Math.max(60, input.dtSeconds);
  const dtHr = dt / 3600;
  const subSteps = 10;
  const subDt = dt / subSteps;

  const rainfallSeries = input.rainfallSeriesMmHr.map((v) => Math.max(0, v * intMult));
  const timestamps =
    input.timeLabels.length === steps
      ? input.timeLabels
      : Array.from({ length: steps }, (_, i) => `T+${i}h`);

  // Distribute catchment inflow over non-outlet nodes proportional to node area
  const receivingNodes = nodes.filter((n) => n.type !== 'outlet');
  const totalReceivingArea = receivingNodes.reduce((acc, n) => acc + Math.max(1, n.areaSqM), 0);

  const stateLevels = new Map<string, number>();
  nodes.forEach((n) => stateLevels.set(n.id, Math.max(0, n.initialLevelM)));

  const nodeLevelsHistory = new Map<string, number[]>();
  const nodeQInHistory = new Map<string, number[]>();
  const nodeQOutHistory = new Map<string, number[]>();
  const nodeVelHistory = new Map<string, number[]>();
  const nodeOverflowM3 = new Map<string, number>();

  nodes.forEach((n) => {
    nodeLevelsHistory.set(n.id, []);
    nodeQInHistory.set(n.id, []);
    nodeQOutHistory.set(n.id, []);
    nodeVelHistory.set(n.id, []);
    nodeOverflowM3.set(n.id, 0);
  });

  const edgePeakFlow = new Map<string, number>();
  edges.forEach((e) => edgePeakFlow.set(e.id, 0));

  const runoffVolumeStepM3: number[] = [];
  const systemInflowM3s: number[] = [];
  const systemOutflowM3s: number[] = [];

  const outgoingEdgesByNode = new Map<string, DrainageEdge[]>();
  nodes.forEach((n) => outgoingEdgesByNode.set(n.id, []));
  edges.forEach((e) => {
    const arr = outgoingEdgesByNode.get(e.source);
    if (arr) arr.push(e);
  });

  const nodeById = new Map<string, DrainageNode>();
  nodes.forEach((n) => nodeById.set(n.id, n));

  for (let t = 0; t < steps; t++) {
    const intensityMmHr = rainfallSeries[t] ?? 0;
    // Rainfall depth in metres for this time step
    const depthM = (intensityMmHr / 1000) * dtHr;
    // Runoff volume = Rainfall depth (m) * Catchment area (m2) * Runoff coefficient
    const stepRunoffM3 = depthM * input.catchmentAreaSqM * input.runoffCoefficient;
    runoffVolumeStepM3.push(Number(stepRunoffM3.toFixed(2)));
    const totalRainInflowM3s = stepRunoffM3 / dt;

    let stepSysOutM3s = 0;
    const stepQInAcc = new Map<string, number>();
    const stepQOutAcc = new Map<string, number>();
    nodes.forEach((n) => {
      stepQInAcc.set(n.id, 0);
      stepQOutAcc.set(n.id, 0);
    });

    for (let s = 0; s < subSteps; s++) {
      const qInSub = new Map<string, number>();
      const qOutSub = new Map<string, number>();
      nodes.forEach((n) => {
        qInSub.set(n.id, 0);
        qOutSub.set(n.id, 0);
      });

      // 1. Direct catchment runoff inflow
      if (receivingNodes.length > 0 && totalReceivingArea > 0) {
        for (const rn of receivingNodes) {
          const share = Math.max(1, rn.areaSqM) / totalReceivingArea;
          qInSub.set(rn.id, (qInSub.get(rn.id) ?? 0) + totalRainInflowM3s * share);
        }
      }

      // 2. Pipe & node outflows (gravity head + pump assistance)
      for (const node of nodes) {
        const h = stateLevels.get(node.id) ?? 0;
        const area = Math.max(1, node.areaSqM);
        const availableRate = (h * area) / subDt + (qInSub.get(node.id) ?? 0);

        if (node.type === 'outlet') {
          const outletCap = Math.max(4, (node.pumpCapacityM3s || 5) * capMult);
          const qDischarged = Math.min(availableRate, outletCap * Math.min(1.2, 0.35 + h / Math.max(0.5, node.maxLevelM)));
          qOutSub.set(node.id, qDischarged);
          stepSysOutM3s += qDischarged / subSteps;
          continue;
        }

        const outEdges = (outgoingEdgesByNode.get(node.id) ?? []).filter((e) => !e.blocked);
        if (outEdges.length === 0) continue;

        let totalEdgeDemand = 0;
        const edgeDemands: Array<{ edge: DrainageEdge; demand: number }> = [];

        for (const edge of outEdges) {
          const targetNode = nodeById.get(edge.target);
          if (!targetNode) continue;
          const targetH = stateLevels.get(targetNode.id) ?? 0;
          const headDiff = Math.max(0.05, node.elevationM + h - (targetNode.elevationM + targetH * 0.6));
          const maxCap = Math.max(0.05, edge.maxCapacityM3s * capMult);
          const slopeFactor = Math.max(0.25, Math.min(1.4, Math.sqrt(Math.max(0.001, edge.slope) * 40 + headDiff * 0.35)));
          const pumpBonus = node.type === 'pump' ? node.pumpCapacityM3s * capMult : 0;
          const storageHold = node.type === 'storage' && h < node.maxLevelM * 0.4 ? 0.55 : 1.0;

          const desired = Math.min(maxCap + pumpBonus * 0.35, maxCap * slopeFactor * storageHold * Math.min(1.15, h / Math.max(0.3, node.maxLevelM * 0.55)));
          const capped = Math.max(0, Math.min(maxCap, desired));
          edgeDemands.push({ edge, demand: capped });
          totalEdgeDemand += capped;
        }

        const scale = totalEdgeDemand > availableRate && totalEdgeDemand > 0 ? availableRate / totalEdgeDemand : 1;
        let nodeOut = 0;
        for (const { edge, demand } of edgeDemands) {
          const flow = demand * scale;
          nodeOut += flow;
          qInSub.set(edge.target, (qInSub.get(edge.target) ?? 0) + flow);
          if (flow > (edgePeakFlow.get(edge.id) ?? 0)) {
            edgePeakFlow.set(edge.id, flow);
          }
        }
        qOutSub.set(node.id, nodeOut);
      }

      // 3. Water balance ODE integration: dh/dt = (Qin - Qout) / A_eff
      for (const node of nodes) {
        const hPrev = stateLevels.get(node.id) ?? 0;
        const qIn = qInSub.get(node.id) ?? 0;
        const qOut = qOutSub.get(node.id) ?? 0;
        const baseArea = Math.max(1, node.areaSqM);
        // Once surcharged above maxLevelM, water spreads across wider street ponding area (12x)
        const effectiveArea = hPrev >= node.maxLevelM ? baseArea * 12 : baseArea;
        const dh = ((qIn - qOut) / effectiveArea) * subDt;
        const hNext = Math.max(0, hPrev + dh);

        if (hNext > node.maxLevelM && qIn > qOut) {
          nodeOverflowM3.set(
            node.id,
            (nodeOverflowM3.get(node.id) ?? 0) + (qIn - qOut) * subDt
          );
        }

        stateLevels.set(node.id, hNext);
        stepQInAcc.set(node.id, (stepQInAcc.get(node.id) ?? 0) + qIn / subSteps);
        stepQOutAcc.set(node.id, (stepQOutAcc.get(node.id) ?? 0) + qOut / subSteps);
      }
    }

    systemInflowM3s.push(Number(totalRainInflowM3s.toFixed(3)));
    systemOutflowM3s.push(Number(stepSysOutM3s.toFixed(3)));

    for (const node of nodes) {
      const lvl = stateLevels.get(node.id) ?? 0;
      const qInAvg = stepQInAcc.get(node.id) ?? 0;
      const qOutAvg = stepQOutAcc.get(node.id) ?? 0;
      const outEdges = (outgoingEdgesByNode.get(node.id) ?? []).filter((e) => !e.blocked);
      const totalPipeArea = outEdges.reduce((acc, e) => acc + Math.PI * Math.pow(Math.max(0.1, e.diameterM) / 2, 2), 0);
      const vel = totalPipeArea > 0 ? qOutAvg / totalPipeArea : qOutAvg / Math.max(0.5, Math.sqrt(node.areaSqM));

      nodeLevelsHistory.get(node.id)!.push(Number(lvl.toFixed(3)));
      nodeQInHistory.get(node.id)!.push(Number(qInAvg.toFixed(3)));
      nodeQOutHistory.get(node.id)!.push(Number(qOutAvg.toFixed(3)));
      nodeVelHistory.get(node.id)!.push(Number(vel.toFixed(3)));
    }
  }

  const nodeResults: Record<string, NodeSimulationResult> = {};
  const overloadedNodeIds: string[] = [];
  let peakWaterLevelM = 0;

  for (const node of nodes) {
    const levels = nodeLevelsHistory.get(node.id) ?? [0];
    const peak = Math.max(...levels, 0);
    if (peak > peakWaterLevelM) peakWaterLevelM = peak;

    const ratio = peak / Math.max(0.1, node.maxLevelM);
    const overloaded = ratio >= 0.95;
    let risk: 'Low' | 'Moderate' | 'High' = 'Low';
    if (ratio >= 0.92) risk = 'High';
    else if (ratio >= 0.65) risk = 'Moderate';

    if (overloaded) overloadedNodeIds.push(node.id);

    const outEdges = outgoingEdgesByNode.get(node.id) ?? [];
    const blockedOut = outEdges.filter((e) => e.blocked).length;
    const isIsolated = matrixAnalysis.isolatedNodeIds.includes(node.id);

    let reason = `Peak head ${peak.toFixed(2)} m vs ${node.maxLevelM.toFixed(2)} m design depth (${Math.round(
      ratio * 100
    )}% utilization).`;
    if (isIsolated && node.type !== 'outlet') {
      reason = `Isolated node: zero active hydraulic connectivity in adjacency matrix A; inflow cannot drain.`;
    } else if (blockedOut > 0 && ratio >= 0.65) {
      reason = `${blockedOut} outgoing pipeline(s) blocked; net positive dh/dt = (Qin - Qout)/A drove head to ${peak.toFixed(
        2
      )} m.`;
    } else if (overloaded) {
      reason = `Inflow Qin exceeded downstream conveyance capacity, surcharging ${node.label} to ${peak.toFixed(2)} m.`;
    }

    nodeResults[node.id] = {
      nodeId: node.id,
      label: node.label,
      type: node.type,
      levelsM: levels,
      qInM3s: nodeQInHistory.get(node.id) ?? [],
      qOutM3s: nodeQOutHistory.get(node.id) ?? [],
      velocityMs: nodeVelHistory.get(node.id) ?? [],
      peakLevelM: Number(peak.toFixed(3)),
      maxLevelM: node.maxLevelM,
      overflowVolumeM3: Number((nodeOverflowM3.get(node.id) ?? 0).toFixed(1)),
      overloaded,
      risk,
      reason,
    };
  }

  const edgeFlows: Record<string, EdgeFlowResult> = {};
  const bottleneckEdgeIds: string[] = [];
  const blockedEdgeIds: string[] = [];

  for (const edge of edges) {
    const peakFlow = edgePeakFlow.get(edge.id) ?? 0;
    const cap = Math.max(0.01, edge.maxCapacityM3s * capMult);
    const util = edge.blocked ? 0 : (peakFlow / cap) * 100;
    const pipeArea = Math.PI * Math.pow(Math.max(0.1, edge.diameterM) / 2, 2);
    const vel = edge.blocked ? 0 : peakFlow / pipeArea;
    const overloaded = !edge.blocked && util >= 88;
    if (edge.blocked) blockedEdgeIds.push(edge.id);
    if (overloaded) bottleneckEdgeIds.push(edge.id);

    edgeFlows[edge.id] = {
      edgeId: edge.id,
      source: edge.source,
      target: edge.target,
      peakFlowM3s: Number(peakFlow.toFixed(3)),
      maxCapacityM3s: Number(cap.toFixed(3)),
      utilizationPct: Number(util.toFixed(1)),
      velocityMs: Number(vel.toFixed(2)),
      overloaded,
      blocked: edge.blocked,
    };
  }

  const cumulativeRainfallMm = Number(trapezoidalIntegrate(rainfallSeries, dtHr).toFixed(2));
  const totalRunoffM3 = Number(runoffVolumeStepM3.reduce((a, b) => a + b, 0).toFixed(1));
  const totalInflowM3 = Number(trapezoidalIntegrate(systemInflowM3s, dt).toFixed(1));
  const totalOutflowM3 = Number(trapezoidalIntegrate(systemOutflowM3s, dt).toFixed(1));

  const recommendations = generateRecommendations(
    network,
    input,
    nodeResults,
    edgeFlows,
    matrixAnalysis,
    peakWaterLevelM
  );

  return {
    mode: input.mode,
    dataSourceTag: input.dataSourceTag,
    timestamps,
    rainfallIntensityMmHr: rainfallSeries.map((v) => Number(v.toFixed(2))),
    runoffVolumeStepM3,
    systemInflowM3s,
    systemOutflowM3s,
    cumulativeRainfallMm,
    totalRunoffM3,
    totalInflowM3,
    totalOutflowM3,
    peakWaterLevelM: Number(peakWaterLevelM.toFixed(3)),
    nodeResults,
    edgeFlows,
    overloadedNodeIds,
    bottleneckEdgeIds,
    blockedEdgeIds,
    matrixAnalysis,
    recommendations,
  };
}

function generateRecommendations(
  network: DrainageNetwork,
  input: SimulationInput,
  nodeResults: Record<string, NodeSimulationResult>,
  edgeFlows: Record<string, EdgeFlowResult>,
  matrix: MatrixAnalysisResult,
  baselinePeakM: number
): EngineeringRecommendation[] {
  const recs: EngineeringRecommendation[] = [];

  for (const edge of network.edges) {
    if (edge.blocked) {
      const srcLabel = network.nodes.find((n) => n.id === edge.source)?.label ?? edge.source;
      const dstLabel = network.nodes.find((n) => n.id === edge.target)?.label ?? edge.target;
      const simulatedFix = runHydraulicSimulation(
        {
          ...network,
          edges: network.edges.map((e) => (e.id === edge.id ? { ...e, blocked: false } : e)),
        },
        input
      );
      const reduction =
        baselinePeakM > 0
          ? Math.max(0, Math.round(((baselinePeakM - simulatedFix.peakWaterLevelM) / baselinePeakM) * 100))
          : 0;
      recs.push({
        id: `rec-unblock-${edge.id}`,
        severity: 'High',
        title: `Clear blockage on pipe ${srcLabel} -> ${dstLabel}`,
        reason: `Pipe ${edge.id} is marked blocked, forcing upstream accumulation at ${srcLabel} (${(
          nodeResults[edge.source]?.peakLevelM ?? 0
        ).toFixed(2)} m).`,
        proposedAction: `Unblock pipe ${edge.id} to restore ${edge.maxCapacityM3s.toFixed(2)} m³/s conveyance.`,
        actionType: 'unblock',
        targetId: edge.id,
        projectedPeakReductionPct: reduction,
      });
    }
  }

  for (const edge of network.edges) {
    const flow = edgeFlows[edge.id];
    if (flow && flow.overloaded && !edge.blocked) {
      const srcLabel = network.nodes.find((n) => n.id === edge.source)?.label ?? edge.source;
      const dstLabel = network.nodes.find((n) => n.id === edge.target)?.label ?? edge.target;
      const simulatedFix = runHydraulicSimulation(
        {
          ...network,
          edges: network.edges.map((e) =>
            e.id === edge.id
              ? { ...e, maxCapacityM3s: Number((e.maxCapacityM3s * 1.6).toFixed(2)), diameterM: Number((e.diameterM * 1.25).toFixed(2)) }
              : e
          ),
        },
        input
      );
      const reduction =
        baselinePeakM > 0
          ? Math.max(0, Math.round(((baselinePeakM - simulatedFix.peakWaterLevelM) / baselinePeakM) * 100))
          : 0;

      recs.push({
        id: `rec-upsize-${edge.id}`,
        severity: 'Moderate',
        title: `Increase capacity on bottleneck ${srcLabel} -> ${dstLabel}`,
        reason: `Simulated peak flow (${flow.peakFlowM3s.toFixed(2)} m³/s) reached ${flow.utilizationPct.toFixed(
          0
        )}% of pipe capacity (${flow.maxCapacityM3s.toFixed(2)} m³/s).`,
        proposedAction: `Upsize diameter by 25% and capacity by +60% on pipe ${edge.id}.`,
        actionType: 'upsize',
        targetId: edge.id,
        projectedPeakReductionPct: reduction,
      });
    }
  }

  for (const isoId of matrix.isolatedNodeIds) {
    const nd = network.nodes.find((n) => n.id === isoId);
    if (!nd) continue;
    recs.push({
      id: `rec-connect-${isoId}`,
      severity: 'High',
      title: `Connect isolated node ${nd.label}`,
      reason: `Adjacency matrix row and column sums are 0 for ${nd.label}, leaving it disconnected from all outlets.`,
      proposedAction: `Add an outgoing conduit from ${nd.label} toward the nearest lower-elevation junction or outlet.`,
      actionType: 'connect',
      targetId: isoId,
      projectedPeakReductionPct: 18,
    });
  }

  const overloadedNodes = Object.values(nodeResults).filter((nr) => nr.overloaded);
  if (overloadedNodes.length > 0) {
    const worst = overloadedNodes.sort((a, b) => b.peakLevelM / b.maxLevelM - a.peakLevelM / a.maxLevelM)[0];
    recs.push({
      id: `rec-storage-${worst.nodeId}`,
      severity: 'Moderate',
      title: `Add retention storage or pump boost at ${worst.label}`,
      reason: `${worst.label} reached ${worst.peakLevelM.toFixed(2)} m (max ${worst.maxLevelM.toFixed(
        2
      )} m), producing ${worst.overflowVolumeM3.toFixed(1)} m³ simulated surface overflow.`,
      proposedAction: `Increase basin area by +45% or add 1.5 m³/s storm pumping capacity at ${worst.label}.`,
      actionType: 'storage',
      targetId: worst.nodeId,
      projectedPeakReductionPct: 22,
    });
  }

  if (recs.length === 0) {
    recs.push({
      id: 'rec-nominal',
      severity: 'Info',
      title: 'Network operates within simulated hydraulic capacity',
      reason: `All ${network.nodes.length} junctions and ${network.edges.length} pipes stayed below surcharge thresholds under ${input.dataSourceTag} rainfall.`,
      proposedAction: 'Stress-test the network using Disaster Simulation Mode (heavy rainfall or blocked trunk pipes).',
      actionType: 'pump',
      projectedPeakReductionPct: 0,
    });
  }

  return recs.slice(0, 6);
}

export interface SensitivityAnalysisResult {
  dHdI: number; // partial h / partial I (m per mm/hr)
  dHdC: number; // partial h / partial capacity multiplier (m per unit)
  intensities: number[];
  capacities: number[];
  surfaceZ: number[][]; // [capIdx][intIdx]
}

export function computePartialDerivativeSensitivity(
  network: DrainageNetwork,
  baseInput: SimulationInput
): SensitivityAnalysisResult {
  const baseRun = runHydraulicSimulation(network, baseInput);
  const basePeak = baseRun.peakWaterLevelM;

  // Finite difference wrt intensity multiplier (+/- 10%)
  const meanIntensity =
    baseInput.rainfallSeriesMmHr.reduce((a, b) => a + b, 0) / Math.max(1, baseInput.rainfallSeriesMmHr.length);
  const effMean = Math.max(5, meanIntensity);
  const epsI = 0.1;
  const runIPlus = runHydraulicSimulation(network, baseInput, { intensityMultiplier: 1 + epsI });
  const runIMinus = runHydraulicSimulation(network, baseInput, { intensityMultiplier: Math.max(0.1, 1 - epsI) });
  const dHdI = Number(((runIPlus.peakWaterLevelM - runIMinus.peakWaterLevelM) / (2 * epsI * effMean)).toFixed(4));

  // Finite difference wrt capacity multiplier (+/- 10%)
  const epsC = 0.1;
  const runCPlus = runHydraulicSimulation(network, baseInput, { capacityMultiplier: 1 + epsC });
  const runCMinus = runHydraulicSimulation(network, baseInput, { capacityMultiplier: 1 - epsC });
  const dHdC = Number(((runCPlus.peakWaterLevelM - runCMinus.peakWaterLevelM) / (2 * epsC)).toFixed(4));

  const intensities = [5, 15, 25, 40, 60, 85, 110, 140];
  const capacities = [0.4, 0.6, 0.8, 1.0, 1.25, 1.5, 1.8, 2.2];

  const surfaceZ: number[][] = capacities.map((cap) =>
    intensities.map((intensity) => {
      const syntheticInput: SimulationInput = {
        ...baseInput,
        rainfallSeriesMmHr: Array.from({ length: 12 }, (_, idx) =>
          Number((intensity * Math.exp(-Math.pow((idx - 4) / 3.2, 2))).toFixed(2))
        ),
        timeLabels: Array.from({ length: 12 }, (_, idx) => `T+${idx}h`),
      };
      const res = runHydraulicSimulation(network, syntheticInput, { capacityMultiplier: cap });
      return res.peakWaterLevelM;
    })
  );

  // Use basePeak to keep reference crisp
  void basePeak;

  return {
    dHdI,
    dHdC,
    intensities,
    capacities,
    surfaceZ,
  };
}

export interface VectorFieldItem {
  edgeId: string;
  label: string;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  vx: number;
  vy: number;
  speedMs: number;
  flowM3s: number;
}

export interface NodeDivergenceItem {
  nodeId: string;
  label: string;
  divergenceM3s: number; // sum Qout - sum Qin
  lat: number;
  lng: number;
}

export function computeVectorCalculusField(
  network: DrainageNetwork,
  simResult: SimulationResult
): { vectors: VectorFieldItem[]; divergences: NodeDivergenceItem[] } {
  const nodeMap = new Map(network.nodes.map((n) => [n.id, n]));
  const vectors: VectorFieldItem[] = [];

  for (const edge of network.edges) {
    const src = nodeMap.get(edge.source);
    const dst = nodeMap.get(edge.target);
    if (!src || !dst) continue;
    const flowInfo = simResult.edgeFlows[edge.id];
    const speed = flowInfo?.velocityMs ?? 0;
    const flowM3s = flowInfo?.peakFlowM3s ?? 0;

    const dx = dst.lng - src.lng;
    const dy = dst.lat - src.lat;
    const mag = Math.hypot(dx, dy) || 1;
    const vx = Number(((dx / mag) * speed).toFixed(3));
    const vy = Number(((dy / mag) * speed).toFixed(3));

    vectors.push({
      edgeId: edge.id,
      label: `${src.label} -> ${dst.label}`,
      x0: src.lng,
      y0: src.lat,
      x1: dst.lng,
      y1: dst.lat,
      vx,
      vy,
      speedMs: speed,
      flowM3s,
    });
  }

  const divergences: NodeDivergenceItem[] = network.nodes.map((n) => {
    const nr = simResult.nodeResults[n.id];
    const peakIdx = nr && nr.levelsM.length > 0 ? nr.levelsM.indexOf(Math.max(...nr.levelsM)) : 0;
    const qIn = nr?.qInM3s[peakIdx] ?? 0;
    const qOut = nr?.qOutM3s[peakIdx] ?? 0;
    return {
      nodeId: n.id,
      label: n.label,
      divergenceM3s: Number((qOut - qIn).toFixed(3)),
      lat: n.lat,
      lng: n.lng,
    };
  });

  return { vectors, divergences };
}
