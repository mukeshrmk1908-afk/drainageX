import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ReactFlow,
  Background,
  Controls,
  MiniMap,
  addEdge,
  useNodesState,
  useEdgesState,
  MarkerType,
  type Connection,
  type Edge,
  type Node,
} from '@xyflow/react';
import type { User } from 'firebase/auth';
import type {
  DrainageEdge,
  DrainageNetwork,
  DrainageNode,
  DrainageNodeType,
  SimulationResult,
} from '../types/drainage';

interface NetworkBuilderProps {
  network: DrainageNetwork;
  simulation: SimulationResult;
  savedNetworks: DrainageNetwork[];
  user: User | null;
  onUpdateNetwork: (updated: DrainageNetwork) => void;
  onSaveDesign: (name: string) => Promise<void>;
  onLoadDesign: (design: DrainageNetwork) => void;
  onDeleteDesign: (id: string) => Promise<void>;
  onResetStarter: () => void;
}

function getNodeColor(type: DrainageNodeType, risk?: 'Low' | 'Moderate' | 'High') {
  if (risk === 'High') return '#DC5555';
  if (risk === 'Moderate') return '#E7A23B';
  if (type === 'outlet') return '#20A995';
  if (type === 'storage') return '#37BFD3';
  if (type === 'pump') return '#153B63';
  return '#1677D2';
}

export function NetworkBuilder({
  network,
  simulation,
  savedNetworks,
  user,
  onUpdateNetwork,
  onSaveDesign,
  onLoadDesign,
  onDeleteDesign,
  onResetStarter,
}: NetworkBuilderProps) {
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(
    network.nodes[0]?.id ?? null
  );
  const [selectedEdgeId, setSelectedEdgeId] = useState<string | null>(
    network.edges[0]?.id ?? null
  );
  const [designName, setDesignName] = useState(network.name);
  const [saving, setSaving] = useState(false);
  const [saveNotice, setSaveNotice] = useState<string | null>(null);

  useEffect(() => {
    setDesignName(network.name);
  }, [network.name]);

  const rfNodesInitial: Node[] = useMemo(
    () =>
      network.nodes.map((nd) => {
        const res = simulation.nodeResults[nd.id];
        const borderColor = getNodeColor(nd.type, res?.risk);
        return {
          id: nd.id,
          position: { x: nd.x, y: nd.y },
          data: {
            label: `${nd.label}\n${nd.type.toUpperCase()} · ${res ? `${res.peakLevelM.toFixed(2)}m` : `${nd.initialLevelM}m`}`,
          },
          style: {
            background: '#FFFFFF',
            color: '#153B63',
            border: `2px solid ${borderColor}`,
            borderRadius: '10px',
            padding: '8px 10px',
            fontSize: '11px',
            fontWeight: 600,
            width: 155,
            whiteSpace: 'pre-line',
            textAlign: 'center',
          },
        };
      }),
    [network.nodes, simulation.nodeResults]
  );

  const rfEdgesInitial: Edge[] = useMemo(
    () =>
      network.edges.map((ed) => {
        const flow = simulation.edgeFlows[ed.id];
        const stroke = ed.blocked ? '#DC5555' : flow?.overloaded ? '#E7A23B' : '#1677D2';
        return {
          id: ed.id,
          source: ed.source,
          target: ed.target,
          animated: !ed.blocked && (flow?.peakFlowM3s ?? 0) > 0.05,
          label: ed.blocked
            ? `${ed.id} BLOCKED`
            : `${ed.id} (${flow?.peakFlowM3s.toFixed(2) ?? '0.00'}/${ed.maxCapacityM3s} m³/s)`,
          markerEnd: { type: MarkerType.ArrowClosed, color: stroke },
          style: {
            stroke,
            strokeWidth: ed.blocked ? 2.5 : 2,
            strokeDasharray: ed.blocked ? '5 5' : undefined,
          },
          labelStyle: { fontSize: 10, fill: '#153B63', fontFamily: 'JetBrains Mono, monospace' },
        };
      }),
    [network.edges, simulation.edgeFlows]
  );

  const [rfNodes, setRfNodes, onRfNodesChange] = useNodesState(rfNodesInitial);
  const [rfEdges, setRfEdges, onRfEdgesChange] = useEdgesState(rfEdgesInitial);

  useEffect(() => {
    setRfNodes(rfNodesInitial);
  }, [rfNodesInitial, setRfNodes]);

  useEffect(() => {
    setRfEdges(rfEdgesInitial);
  }, [rfEdgesInitial, setRfEdges]);

  const handleNodeDragStop = useCallback(
    (_: unknown, node: Node) => {
      onUpdateNetwork({
        ...network,
        nodes: network.nodes.map((n) =>
          n.id === node.id
            ? { ...n, x: Math.round(node.position.x), y: Math.round(node.position.y) }
            : n
        ),
        updatedAt: new Date().toISOString(),
      });
    },
    [network, onUpdateNetwork]
  );

  const handleConnect = useCallback(
    (connection: Connection) => {
      if (!connection.source || !connection.target || connection.source === connection.target) return;
      const newEdge: DrainageEdge = {
        id: `E${network.edges.length + 1}_${Date.now().toString().slice(-3)}`,
        source: connection.source,
        target: connection.target,
        lengthM: 600,
        diameterM: 1.0,
        maxCapacityM3s: 1.8,
        slope: 0.004,
        blocked: false,
      };
      setRfEdges((eds) => addEdge(connection, eds));
      onUpdateNetwork({
        ...network,
        edges: [...network.edges, newEdge],
        updatedAt: new Date().toISOString(),
      });
      setSelectedEdgeId(newEdge.id);
    },
    [network, onUpdateNetwork, setRfEdges]
  );

  const addNode = (type: DrainageNodeType) => {
    const count = network.nodes.length + 1;
    const prefix =
      type === 'storage' ? 'S' : type === 'pump' ? 'P' : type === 'outlet' ? 'O' : 'J';
    const id = `${prefix}${count}_${Date.now().toString().slice(-3)}`;
    const newNode: DrainageNode = {
      id,
      label: `${prefix}${count} ${type.charAt(0).toUpperCase() + type.slice(1)}`,
      type,
      lat: Number((network.latitude + (Math.random() - 0.5) * 0.01).toFixed(6)),
      lng: Number((network.longitude + (Math.random() - 0.5) * 0.01).toFixed(6)),
      x: 120 + (count % 4) * 180,
      y: 80 + Math.floor(count / 4) * 140,
      elevationM: 100,
      initialLevelM: 0.25,
      areaSqM: type === 'storage' ? 400 : 120,
      maxLevelM: type === 'storage' ? 3.2 : 2.3,
      storageCapacityM3: type === 'storage' ? 1280 : 276,
      pumpCapacityM3s: type === 'pump' ? 2.4 : type === 'outlet' ? 5.5 : 0,
    };
    onUpdateNetwork({
      ...network,
      nodes: [...network.nodes, newNode],
      updatedAt: new Date().toISOString(),
    });
    setSelectedNodeId(id);
    setSelectedEdgeId(null);
  };

  const selectedNode = network.nodes.find((n) => n.id === selectedNodeId);
  const selectedEdge = network.edges.find((e) => e.id === selectedEdgeId);

  const updateSelectedNode = (patch: Partial<DrainageNode>) => {
    if (!selectedNode) return;
    onUpdateNetwork({
      ...network,
      nodes: network.nodes.map((n) => (n.id === selectedNode.id ? { ...n, ...patch } : n)),
      updatedAt: new Date().toISOString(),
    });
  };

  const deleteSelectedNode = () => {
    if (!selectedNode) return;
    onUpdateNetwork({
      ...network,
      nodes: network.nodes.filter((n) => n.id !== selectedNode.id),
      edges: network.edges.filter(
        (e) => e.source !== selectedNode.id && e.target !== selectedNode.id
      ),
      updatedAt: new Date().toISOString(),
    });
    setSelectedNodeId(null);
  };

  const updateSelectedEdge = (patch: Partial<DrainageEdge>) => {
    if (!selectedEdge) return;
    onUpdateNetwork({
      ...network,
      edges: network.edges.map((e) => (e.id === selectedEdge.id ? { ...e, ...patch } : e)),
      updatedAt: new Date().toISOString(),
    });
  };

  const deleteSelectedEdge = () => {
    if (!selectedEdge) return;
    onUpdateNetwork({
      ...network,
      edges: network.edges.filter((e) => e.id !== selectedEdge.id),
      updatedAt: new Date().toISOString(),
    });
    setSelectedEdgeId(null);
  };

  const handleSave = async () => {
    setSaving(true);
    setSaveNotice(null);
    try {
      await onSaveDesign(designName.trim() || network.name);
      setSaveNotice(user ? 'Saved to Cloud Firestore & Local Library.' : 'Saved to Local Library (Sign in to sync to Cloud).');
    } catch (err) {
      setSaveNotice(err instanceof Error ? err.message : 'Save failed');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Builder Action Ribbon */}
      <div className="bg-white border border-[#DCE6F0] rounded-xl p-4 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => addNode('junction')}
            className="px-3 py-1.5 text-xs font-medium bg-[#1677D2] hover:bg-[#125FA8] text-white rounded-lg transition-colors"
          >
            + Add Junction
          </button>
          <button
            type="button"
            onClick={() => addNode('storage')}
            className="px-3 py-1.5 text-xs font-medium bg-[#F5F9FC] hover:bg-[#E7F1FA] text-[#153B63] border border-[#DCE6F0] rounded-lg transition-colors"
          >
            + Storage Tank
          </button>
          <button
            type="button"
            onClick={() => addNode('pump')}
            className="px-3 py-1.5 text-xs font-medium bg-[#F5F9FC] hover:bg-[#E7F1FA] text-[#153B63] border border-[#DCE6F0] rounded-lg transition-colors"
          >
            + Pump Station
          </button>
          <button
            type="button"
            onClick={() => addNode('outlet')}
            className="px-3 py-1.5 text-xs font-medium bg-[#F5F9FC] hover:bg-[#E7F1FA] text-[#153B63] border border-[#DCE6F0] rounded-lg transition-colors"
          >
            + Outlet
          </button>
          <button
            type="button"
            onClick={onResetStarter}
            className="px-3 py-1.5 text-xs font-medium text-slate-600 hover:text-[#153B63] underline"
          >
            Reset City Starter
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            type="text"
            value={designName}
            onChange={(e) => setDesignName(e.target.value)}
            placeholder="Design Name"
            className="px-3 py-1.5 text-xs bg-[#F5F9FC] border border-[#DCE6F0] rounded-lg text-[#153B63] w-52"
          />
          <button
            type="button"
            onClick={handleSave}
            disabled={saving}
            className="px-3.5 py-1.5 text-xs font-medium bg-[#20A995] hover:bg-[#188B7A] text-white rounded-lg transition-colors disabled:opacity-60"
          >
            {saving ? 'Saving...' : 'Save Design'}
          </button>
        </div>
      </div>

      {saveNotice && (
        <div className="bg-[#E9F7F4] border border-[#20A995]/40 rounded-lg px-4 py-2 text-xs text-[#153B63]">
          {saveNotice}
        </div>
      )}

      {/* Main Split: React Flow Canvas + Inspector */}
      <div className="grid grid-cols-1 xl:grid-cols-4 gap-5">
        <div className="xl:col-span-3 bg-white border border-[#DCE6F0] rounded-xl overflow-hidden">
          <div className="px-4 py-2.5 border-b border-slate-100 flex items-center justify-between text-xs">
            <span className="font-semibold text-[#153B63]">
              Virtual Drainage Topology Editor (Drag handles between nodes to connect pipes)
            </span>
            <span className="font-mono text-slate-500 tabular-nums">
              Components: {simulation.matrixAnalysis.connectedComponents.length} · Isolated:{' '}
              {simulation.matrixAnalysis.isolatedNodeIds.length}
            </span>
          </div>
          <div className="w-full h-[480px] bg-[#F9FBFD]">
            <ReactFlow
              nodes={rfNodes}
              edges={rfEdges}
              onNodesChange={onRfNodesChange}
              onEdgesChange={onRfEdgesChange}
              onNodeDragStop={handleNodeDragStop}
              onConnect={handleConnect}
              onNodeClick={(_, node) => {
                setSelectedNodeId(node.id);
                setSelectedEdgeId(null);
              }}
              onEdgeClick={(_, edge) => {
                setSelectedEdgeId(edge.id);
                setSelectedNodeId(null);
              }}
              fitView
            >
              <Background color="#D8E4F0" gap={18} />
              <Controls />
              <MiniMap nodeColor="#1677D2" maskColor="rgba(245, 249, 252, 0.7)" />
            </ReactFlow>
          </div>
        </div>

        {/* Right Inspector & Saved Designs */}
        <div className="space-y-4">
          <div className="bg-white border border-[#DCE6F0] rounded-xl p-4 space-y-3">
            <h3 className="font-display text-sm font-bold text-[#153B63]">
              {selectedNode
                ? `Node Properties: ${selectedNode.id}`
                : selectedEdge
                ? `Pipe Properties: ${selectedEdge.id}`
                : 'Select a Node or Pipe'}
            </h3>

            {selectedNode && (
              <div className="space-y-2.5 text-xs">
                <div>
                  <label className="block text-slate-500 mb-1">Label</label>
                  <input
                    type="text"
                    value={selectedNode.label}
                    onChange={(e) => updateSelectedNode({ label: e.target.value })}
                    className="w-full px-2.5 py-1.5 bg-[#F5F9FC] border border-[#DCE6F0] rounded-lg text-[#153B63]"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-slate-500 mb-1">Elevation (m)</label>
                    <input
                      type="number"
                      step={0.5}
                      value={selectedNode.elevationM}
                      onChange={(e) => updateSelectedNode({ elevationM: Number(e.target.value) })}
                      className="w-full px-2.5 py-1.5 font-mono bg-[#F5F9FC] border border-[#DCE6F0] rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-500 mb-1">Init Level (m)</label>
                    <input
                      type="number"
                      step={0.05}
                      min={0}
                      value={selectedNode.initialLevelM}
                      onChange={(e) =>
                        updateSelectedNode({ initialLevelM: Math.max(0, Number(e.target.value)) })
                      }
                      className="w-full px-2.5 py-1.5 font-mono bg-[#F5F9FC] border border-[#DCE6F0] rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-500 mb-1">Area A (m²)</label>
                    <input
                      type="number"
                      min={10}
                      step={10}
                      value={selectedNode.areaSqM}
                      onChange={(e) =>
                        updateSelectedNode({ areaSqM: Math.max(10, Number(e.target.value)) })
                      }
                      className="w-full px-2.5 py-1.5 font-mono bg-[#F5F9FC] border border-[#DCE6F0] rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-500 mb-1">Max Depth (m)</label>
                    <input
                      type="number"
                      min={0.5}
                      step={0.1}
                      value={selectedNode.maxLevelM}
                      onChange={(e) =>
                        updateSelectedNode({ maxLevelM: Math.max(0.5, Number(e.target.value)) })
                      }
                      className="w-full px-2.5 py-1.5 font-mono bg-[#F5F9FC] border border-[#DCE6F0] rounded-lg"
                    />
                  </div>
                </div>
                {(selectedNode.type === 'pump' || selectedNode.type === 'outlet') && (
                  <div>
                    <label className="block text-slate-500 mb-1">Pump / Discharge Cap (m³/s)</label>
                    <input
                      type="number"
                      min={0}
                      step={0.2}
                      value={selectedNode.pumpCapacityM3s}
                      onChange={(e) =>
                        updateSelectedNode({ pumpCapacityM3s: Math.max(0, Number(e.target.value)) })
                      }
                      className="w-full px-2.5 py-1.5 font-mono bg-[#F5F9FC] border border-[#DCE6F0] rounded-lg"
                    />
                  </div>
                )}
                <button
                  type="button"
                  onClick={deleteSelectedNode}
                  className="w-full py-1.5 text-xs font-medium text-[#DC5555] border border-[#DC5555]/40 rounded-lg hover:bg-red-50 transition-colors"
                >
                  Delete Node
                </button>
              </div>
            )}

            {selectedEdge && (
              <div className="space-y-2.5 text-xs">
                <div className="font-mono text-slate-600">
                  {selectedEdge.source} → {selectedEdge.target}
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-slate-500 mb-1">Length (m)</label>
                    <input
                      type="number"
                      min={10}
                      step={50}
                      value={selectedEdge.lengthM}
                      onChange={(e) =>
                        updateSelectedEdge({ lengthM: Math.max(10, Number(e.target.value)) })
                      }
                      className="w-full px-2.5 py-1.5 font-mono bg-[#F5F9FC] border border-[#DCE6F0] rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-500 mb-1">Diameter (m)</label>
                    <input
                      type="number"
                      min={0.2}
                      step={0.1}
                      value={selectedEdge.diameterM}
                      onChange={(e) =>
                        updateSelectedEdge({ diameterM: Math.max(0.2, Number(e.target.value)) })
                      }
                      className="w-full px-2.5 py-1.5 font-mono bg-[#F5F9FC] border border-[#DCE6F0] rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-500 mb-1">Max Flow (m³/s)</label>
                    <input
                      type="number"
                      min={0.1}
                      step={0.2}
                      value={selectedEdge.maxCapacityM3s}
                      onChange={(e) =>
                        updateSelectedEdge({ maxCapacityM3s: Math.max(0.1, Number(e.target.value)) })
                      }
                      className="w-full px-2.5 py-1.5 font-mono bg-[#F5F9FC] border border-[#DCE6F0] rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-500 mb-1">Slope (m/m)</label>
                    <input
                      type="number"
                      min={0.001}
                      step={0.001}
                      value={selectedEdge.slope}
                      onChange={(e) =>
                        updateSelectedEdge({ slope: Math.max(0.001, Number(e.target.value)) })
                      }
                      className="w-full px-2.5 py-1.5 font-mono bg-[#F5F9FC] border border-[#DCE6F0] rounded-lg"
                    />
                  </div>
                </div>
                <label className="flex items-center justify-between py-1 cursor-pointer">
                  <span className="font-medium text-[#153B63]">Block Pipeline (Failure)</span>
                  <input
                    type="checkbox"
                    checked={selectedEdge.blocked}
                    onChange={(e) => updateSelectedEdge({ blocked: e.target.checked })}
                    className="accent-[#DC5555] w-4 h-4"
                  />
                </label>
                <button
                  type="button"
                  onClick={deleteSelectedEdge}
                  className="w-full py-1.5 text-xs font-medium text-[#DC5555] border border-[#DC5555]/40 rounded-lg hover:bg-red-50 transition-colors"
                >
                  Delete Pipe
                </button>
              </div>
            )}
          </div>

          {/* Saved Networks Library */}
          <div className="bg-white border border-[#DCE6F0] rounded-xl p-4">
            <h3 className="font-display text-sm font-bold text-[#153B63] mb-2">
              Saved Drainage Designs ({savedNetworks.length})
            </h3>
            {savedNetworks.length === 0 ? (
              <p className="text-xs text-slate-500">
                Save your current network layout to build a reusable design library.
              </p>
            ) : (
              <div className="space-y-2 max-h-52 overflow-y-auto">
                {savedNetworks.map((item) => (
                  <div
                    key={item.id}
                    className="p-2.5 bg-[#F5F9FC] border border-[#DCE6F0] rounded-lg flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-[#153B63] truncate">{item.name}</div>
                      <div className="text-[11px] font-mono text-slate-500">
                        {item.cityName} · {item.nodes.length}N / {item.edges.length}P
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => onLoadDesign(item)}
                        className="px-2 py-1 text-[11px] font-medium bg-white border border-[#DCE6F0] rounded hover:bg-[#E7F1FA]"
                      >
                        Load
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteDesign(item.id)}
                        className="px-2 py-1 text-[11px] font-medium text-[#DC5555] hover:underline"
                      >
                        Del
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
