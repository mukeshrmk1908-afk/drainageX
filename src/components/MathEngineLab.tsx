import { useMemo, useState } from 'react';
import {
  computePartialDerivativeSensitivity,
  computeVectorCalculusField,
} from '../engine/mathEngine';
import type { DrainageNetwork, SimulationInput, SimulationResult } from '../types/drainage';
import { PlotlyChart } from './PlotlyChart';

interface MathEngineLabProps {
  network: DrainageNetwork;
  simulationInput: SimulationInput;
  simulation: SimulationResult;
}

type MathModule = 'matrix' | 'ode' | 'partial' | 'vector' | 'integration';

export function MathEngineLab({ network, simulationInput, simulation }: MathEngineLabProps) {
  const [activeModule, setActiveModule] = useState<MathModule>('matrix');
  const [matrixPower, setMatrixPower] = useState<1 | 2 | 3>(1);

  const sensitivity = useMemo(
    () => computePartialDerivativeSensitivity(network, simulationInput),
    [network, simulationInput]
  );

  const vectorField = useMemo(
    () => computeVectorCalculusField(network, simulation),
    [network, simulation]
  );

  const displayedMatrix =
    matrixPower === 1
      ? simulation.matrixAnalysis.adjacency
      : matrixPower === 2
      ? simulation.matrixAnalysis.reachability2
      : simulation.matrixAnalysis.reachability3;

  const edgeList = Object.values(simulation.edgeFlows);

  // Build cumulative rainfall & accumulation arrays for Integration module
  const cumulativeSeries = useMemo(() => {
    const dtHr = simulationInput.dtSeconds / 3600;
    const cumRain: number[] = [];
    const cumRunoff: number[] = [];
    let rAcc = 0;
    let vAcc = 0;
    simulation.rainfallIntensityMmHr.forEach((intens, i) => {
      rAcc += intens * dtHr;
      vAcc += simulation.runoffVolumeStepM3[i] ?? 0;
      cumRain.push(Number(rAcc.toFixed(2)));
      cumRunoff.push(Number(vAcc.toFixed(1)));
    });
    return { cumRain, cumRunoff };
  }, [simulation, simulationInput.dtSeconds]);

  return (
    <div className="space-y-5">
      {/* Module Switcher */}
      <div className="bg-white border border-[#DCE6F0] rounded-xl p-4 flex flex-col md:flex-row md:items-center md:justify-between gap-3">
        <div>
          <span className="font-mono text-[11px] uppercase tracking-wider text-[#1677D2]">
            SI Mathematical Modelling Engine
          </span>
          <h2 className="font-display text-lg font-bold text-[#153B63]">
            Five Core Engineering Mathematics Modules
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-1 p-1 bg-[#F5F9FC] border border-[#DCE6F0] rounded-lg">
          {(
            [
              { id: 'matrix', label: '1. Matrix Algebra' },
              { id: 'ode', label: '2. Differential Eqs' },
              { id: 'partial', label: '3. Partial Derivatives' },
              { id: 'vector', label: '4. Vector Calculus' },
              { id: 'integration', label: '5. Integration' },
            ] as const
          ).map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => setActiveModule(m.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap transition-colors ${
                activeModule === m.id
                  ? 'bg-[#1677D2] text-white'
                  : 'text-[#153B63] hover:bg-white'
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>
      </div>

      {/* 1. MATRIX ALGEBRA */}
      {activeModule === 'matrix' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          <div className="lg:col-span-2 bg-white border border-[#DCE6F0] rounded-xl p-5 overflow-x-auto">
            <div className="flex items-center justify-between mb-3 gap-2">
              <div>
                <h3 className="font-display text-sm font-bold text-[#153B63]">
                  Directed Adjacency & Multi-Step Reachability Matrix (A^{matrixPower})
                </h3>
                <p className="text-xs text-slate-500">
                  Entry (i, j) shows exact number of {matrixPower}-hop unblocked drainage paths from node i to node j.
                </p>
              </div>
              <div className="flex items-center gap-1 p-1 bg-[#F5F9FC] rounded-lg border border-[#DCE6F0]">
                {([1, 2, 3] as const).map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => setMatrixPower(p)}
                    className={`px-2.5 py-1 text-xs font-mono rounded ${
                      matrixPower === p ? 'bg-[#153B63] text-white' : 'text-[#153B63]'
                    }`}
                  >
                    A^{p}
                  </button>
                ))}
              </div>
            </div>

            <table className="w-full text-xs font-mono tabular-nums border-collapse">
              <thead>
                <tr className="border-b border-[#DCE6F0]">
                  <th className="p-2 text-left text-slate-500">From \ To</th>
                  {simulation.matrixAnalysis.nodeIds.map((id) => (
                    <th key={id} className="p-2 text-center text-[#153B63]">
                      {id}
                    </th>
                  ))}
                  <th className="p-2 text-right text-[#1677D2]">Out-Deg</th>
                </tr>
              </thead>
              <tbody>
                {displayedMatrix.map((row, rIdx) => (
                  <tr key={simulation.matrixAnalysis.nodeIds[rIdx]} className="border-b border-slate-100">
                    <td className="p-2 font-semibold text-[#153B63]">
                      {simulation.matrixAnalysis.nodeIds[rIdx]}
                    </td>
                    {row.map((val, cIdx) => (
                      <td
                        key={cIdx}
                        className={`p-2 text-center ${
                          val > 0 ? 'bg-[#EBF4FC] text-[#1677D2] font-bold' : 'text-slate-400'
                        }`}
                      >
                        {val}
                      </td>
                    ))}
                    <td className="p-2 text-right font-semibold text-[#153B63]">
                      {simulation.matrixAnalysis.outDegrees[rIdx]}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="bg-white border border-[#DCE6F0] rounded-xl p-5 space-y-4">
            <h3 className="font-display text-sm font-bold text-[#153B63]">
              Graph Connectivity Diagnostics
            </h3>
            <div className="space-y-2 text-xs">
              <div className="flex justify-between py-1.5 border-b border-slate-100">
                <span className="text-slate-600">Connected Components</span>
                <span className="font-mono font-bold text-[#153B63]">
                  {simulation.matrixAnalysis.connectedComponents.length}
                </span>
              </div>
              <div className="flex justify-between py-1.5 border-b border-slate-100">
                <span className="text-slate-600">Isolated Junctions</span>
                <span
                  className={`font-mono font-bold ${
                    simulation.matrixAnalysis.isolatedNodeIds.length > 0
                      ? 'text-[#DC5555]'
                      : 'text-[#21966B]'
                  }`}
                >
                  {simulation.matrixAnalysis.isolatedNodeIds.length}
                </span>
              </div>
            </div>

            <div>
              <div className="text-xs font-semibold text-[#153B63] mb-1.5">Component Groups</div>
              <div className="space-y-1.5">
                {simulation.matrixAnalysis.connectedComponents.map((comp, i) => (
                  <div
                    key={i}
                    className="px-2.5 py-1.5 bg-[#F5F9FC] border border-[#DCE6F0] rounded font-mono text-[11px] text-[#153B63]"
                  >
                    C{i + 1}: {comp.join(' — ')}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 2. DIFFERENTIAL EQUATIONS */}
      {activeModule === 'ode' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div className="bg-white border border-[#DCE6F0] rounded-xl p-5">
            <div className="font-mono text-xs text-[#1677D2] mb-1">
              dh_i / dt = (Q_in,i(t) - Q_out,i(t)) / A_i
            </div>
            <h3 className="font-display text-sm font-bold text-[#153B63] mb-2">
              Water Level vs Time (Numerical ODE Solver)
            </h3>
            <PlotlyChart
              height={320}
              data={Object.values(simulation.nodeResults).map((nr) => ({
                x: simulation.timestamps,
                y: nr.levelsM,
                type: 'scatter',
                mode: 'lines',
                name: nr.label,
              }))}
              layout={{
                yaxis: { title: { text: 'Water Level h(t) [m]' } },
                legend: { orientation: 'h', y: 1.18 },
              }}
            />
          </div>

          <div className="bg-white border border-[#DCE6F0] rounded-xl p-5">
            <div className="font-mono text-xs text-[#20A995] mb-1">
              Pipe Utilization = Q_peak / Q_max × 100%
            </div>
            <h3 className="font-display text-sm font-bold text-[#153B63] mb-2">
              Drainage Capacity vs Peak Simulated Flow (m³/s)
            </h3>
            <PlotlyChart
              height={320}
              data={[
                {
                  x: edgeList.map((e) => e.edgeId),
                  y: edgeList.map((e) => e.maxCapacityM3s),
                  type: 'bar',
                  name: 'Design Capacity (m³/s)',
                  marker: { color: '#CBD9E6' },
                },
                {
                  x: edgeList.map((e) => e.edgeId),
                  y: edgeList.map((e) => e.peakFlowM3s),
                  type: 'bar',
                  name: 'Simulated Peak Flow (m³/s)',
                  marker: { color: '#1677D2' },
                },
              ]}
              layout={{
                barmode: 'group',
                yaxis: { title: { text: 'Discharge (m³/s)' } },
                legend: { orientation: 'h', y: 1.15 },
              }}
            />
          </div>
        </div>
      )}

      {/* 3. PARTIAL DERIVATIVES */}
      {activeModule === 'partial' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          <div className="bg-white border border-[#DCE6F0] rounded-xl p-5 space-y-4">
            <div>
              <span className="font-mono text-[11px] text-[#1677D2]">FINITE DIFFERENCE JACOBIAN</span>
              <h3 className="font-display text-sm font-bold text-[#153B63]">
                Water-Level Sensitivity Analysis
              </h3>
            </div>

            <div className="p-3.5 bg-[#F5F9FC] border border-[#DCE6F0] rounded-lg">
              <div className="font-mono text-xs text-slate-500">∂h_peak / ∂I (Rainfall Intensity)</div>
              <div className="font-mono text-2xl font-bold text-[#1677D2] mt-1 tabular-nums">
                {sensitivity.dHdI >= 0 ? `+${sensitivity.dHdI}` : sensitivity.dHdI}{' '}
                <span className="text-xs font-normal text-slate-500">m / (mm/hr)</span>
              </div>
              <p className="text-xs text-slate-600 mt-1">
                Positive sensitivity: higher rainfall intensity raises peak junction water head.
              </p>
            </div>

            <div className="p-3.5 bg-[#F5F9FC] border border-[#DCE6F0] rounded-lg">
              <div className="font-mono text-xs text-slate-500">∂h_peak / ∂C_pipe (Capacity Scale)</div>
              <div className="font-mono text-2xl font-bold text-[#20A995] mt-1 tabular-nums">
                {sensitivity.dHdC}{' '}
                <span className="text-xs font-normal text-slate-500">m / unit</span>
              </div>
              <p className="text-xs text-slate-600 mt-1">
                Negative sensitivity: expanding pipe conveyance capacity reduces peak water accumulation.
              </p>
            </div>
          </div>

          <div className="lg:col-span-2 bg-white border border-[#DCE6F0] rounded-xl p-5">
            <h3 className="font-display text-sm font-bold text-[#153B63] mb-1">
              Interactive 3D Sensitivity Surface: h_peak(Intensity I, Pipe Capacity Scale C)
            </h3>
            <p className="text-xs text-slate-500 mb-2">
              Rotate or hover to inspect how peak water head responds jointly to storm intensity and drainage capacity.
            </p>
            <PlotlyChart
              height={370}
              data={[
                {
                  type: 'surface',
                  x: sensitivity.intensities,
                  y: sensitivity.capacities,
                  z: sensitivity.surfaceZ,
                  colorscale: 'YlGnBu',
                  colorbar: { title: { text: 'h_peak (m)' } },
                },
              ]}
              layout={{
                margin: { l: 10, r: 10, t: 10, b: 10 },
                scene: {
                  xaxis: { title: { text: 'Intensity (mm/hr)' } },
                  yaxis: { title: { text: 'Capacity Scale' } },
                  zaxis: { title: { text: 'Peak Head (m)' } },
                },
              }}
            />
          </div>
        </div>
      )}

      {/* 4. VECTOR CALCULUS */}
      {activeModule === 'vector' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div className="bg-white border border-[#DCE6F0] rounded-xl p-5">
            <h3 className="font-display text-sm font-bold text-[#153B63] mb-1">
              Pipe Flow Velocity Field (m/s)
            </h3>
            <p className="text-xs text-slate-500 mb-2">
              Magnitude |v| = Q / (π r²) along each active conduit segment.
            </p>
            <PlotlyChart
              height={300}
              data={[
                {
                  x: vectorField.vectors.map((v) => v.edgeId),
                  y: vectorField.vectors.map((v) => v.speedMs),
                  type: 'bar',
                  name: 'Flow Velocity (m/s)',
                  marker: { color: '#37BFD3' },
                  text: vectorField.vectors.map((v) => `${v.speedMs.toFixed(2)} m/s`),
                  textposition: 'auto',
                },
              ]}
              layout={{ yaxis: { title: { text: 'Velocity |v| (m/s)' } } }}
            />
          </div>

          <div className="bg-white border border-[#DCE6F0] rounded-xl p-5">
            <h3 className="font-display text-sm font-bold text-[#153B63] mb-1">
              Discrete Node Divergence ∇·F = ΣQ_out − ΣQ_in (m³/s)
            </h3>
            <p className="text-xs text-slate-500 mb-2">
              Negative divergence indicates net convergence / water accumulation inside the junction.
            </p>
            <PlotlyChart
              height={300}
              data={[
                {
                  x: vectorField.divergences.map((d) => d.nodeId),
                  y: vectorField.divergences.map((d) => d.divergenceM3s),
                  type: 'bar',
                  marker: {
                    color: vectorField.divergences.map((d) =>
                      d.divergenceM3s < 0 ? '#DC5555' : '#21966B'
                    ),
                  },
                },
              ]}
              layout={{ yaxis: { title: { text: 'Divergence (m³/s)' } } }}
            />
          </div>
        </div>
      )}

      {/* 5. INTEGRATION */}
      {activeModule === 'integration' && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
            <div className="bg-white border border-[#DCE6F0] rounded-xl p-4">
              <div className="font-mono text-[11px] text-slate-500">∫ I(t) dt (Accumulated Rain)</div>
              <div className="font-mono text-2xl font-bold text-[#1677D2] mt-1 tabular-nums">
                {simulation.cumulativeRainfallMm.toFixed(2)} mm
              </div>
            </div>
            <div className="bg-white border border-[#DCE6F0] rounded-xl p-4">
              <div className="font-mono text-[11px] text-slate-500">Total Catchment Runoff</div>
              <div className="font-mono text-2xl font-bold text-[#153B63] mt-1 tabular-nums">
                {simulation.totalRunoffM3.toLocaleString()} m³
              </div>
            </div>
            <div className="bg-white border border-[#DCE6F0] rounded-xl p-4">
              <div className="font-mono text-[11px] text-slate-500">∫ Q_in(t) dt (Total Inflow)</div>
              <div className="font-mono text-2xl font-bold text-[#37BFD3] mt-1 tabular-nums">
                {simulation.totalInflowM3.toLocaleString()} m³
              </div>
            </div>
            <div className="bg-white border border-[#DCE6F0] rounded-xl p-4">
              <div className="font-mono text-[11px] text-slate-500">∫ Q_out(t) dt (Total Outflow)</div>
              <div className="font-mono text-2xl font-bold text-[#21966B] mt-1 tabular-nums">
                {simulation.totalOutflowM3.toLocaleString()} m³
              </div>
            </div>
          </div>

          <div className="bg-white border border-[#DCE6F0] rounded-xl p-5">
            <h3 className="font-display text-sm font-bold text-[#153B63] mb-1">
              Rainfall Accumulation vs Cumulative Runoff Volume (Trapezoidal Integration)
            </h3>
            <PlotlyChart
              height={310}
              data={[
                {
                  x: simulation.timestamps,
                  y: cumulativeSeries.cumRain,
                  type: 'scatter',
                  mode: 'lines+markers',
                  name: 'Accumulated Rainfall (mm)',
                  line: { color: '#1677D2', width: 2.5 },
                },
                {
                  x: simulation.timestamps,
                  y: cumulativeSeries.cumRunoff,
                  type: 'scatter',
                  mode: 'lines',
                  fill: 'tozeroy',
                  name: 'Cumulative Runoff (m³)',
                  yaxis: 'y2',
                  line: { color: '#20A995', width: 2 },
                },
              ]}
              layout={{
                yaxis: { title: { text: 'Rainfall (mm)' } },
                yaxis2: { title: { text: 'Runoff Volume (m³)' }, overlaying: 'y', side: 'right' },
                legend: { orientation: 'h', y: 1.15 },
              }}
            />
          </div>
        </div>
      )}
    </div>
  );
}
