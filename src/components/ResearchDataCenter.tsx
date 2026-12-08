import { useMemo, useState, type ChangeEvent } from 'react';
import type { User } from 'firebase/auth';
import { fetchHistoricalWeather } from '../services/weatherApi';
import type {
  CityInfo,
  DailyWeatherPoint,
  HistoricalWeatherResult,
  SimulationRecord,
  SimulationResult,
} from '../types/drainage';
import { PlotlyChart } from './PlotlyChart';

interface ResearchDataCenterProps {
  city: CityInfo;
  simulation: SimulationResult;
  records: SimulationRecord[];
  user: User | null;
  onSaveExperimentRecord: (title: string, note: string) => Promise<void>;
  onDeleteExperimentRecord: (id: string) => Promise<void>;
  onApplyCsvRainfall: (seriesMmHr: number[], labels: string[]) => void;
  onExportPdf: () => void;
}

function computeStats(values: number[]) {
  if (values.length === 0) {
    return { count: 0, total: 0, mean: 0, max: 0, stdDev: 0, rainyDays: 0 };
  }
  const total = values.reduce((a, b) => a + b, 0);
  const mean = total / values.length;
  const max = Math.max(...values);
  const variance = values.reduce((acc, v) => acc + Math.pow(v - mean, 2), 0) / values.length;
  const rainyDays = values.filter((v) => v >= 0.5).length;
  return {
    count: values.length,
    total: Number(total.toFixed(2)),
    mean: Number(mean.toFixed(2)),
    max: Number(max.toFixed(2)),
    stdDev: Number(Math.sqrt(variance).toFixed(2)),
    rainyDays,
  };
}

export function ResearchDataCenter({
  city,
  simulation,
  records,
  user,
  onSaveExperimentRecord,
  onDeleteExperimentRecord,
  onApplyCsvRainfall,
  onExportPdf,
}: ResearchDataCenterProps) {
  const defaultEnd = new Date(Date.now() - 5 * 86400000).toISOString().slice(0, 10);
  const defaultStart = new Date(Date.now() - 35 * 86400000).toISOString().slice(0, 10);

  const [startDate, setStartDate] = useState(defaultStart);
  const [endDate, setEndDate] = useState(defaultEnd);
  const [minFilterMm, setMinFilterMm] = useState(0);
  const [histResult, setHistResult] = useState<HistoricalWeatherResult | null>(null);
  const [loadingHist, setLoadingHist] = useState(false);
  const [histError, setHistError] = useState<string | null>(null);

  const [csvSeries, setCsvSeries] = useState<Array<{ label: string; rainfallMm: number }>>([]);
  const [csvFilename, setCsvFilename] = useState<string>('');
  const [csvError, setCsvError] = useState<string | null>(null);

  const [expTitle, setExpTitle] = useState(`${city.name} Hydraulic Run`);
  const [expNote, setExpNote] = useState('');
  const [savingExp, setSavingExp] = useState(false);

  const handleFetchHistorical = async () => {
    setLoadingHist(true);
    setHistError(null);
    try {
      const res = await fetchHistoricalWeather(city.latitude, city.longitude, startDate, endDate);
      setHistResult(res);
    } catch (err) {
      setHistError(err instanceof Error ? err.message : 'Failed to fetch archive');
    } finally {
      setLoadingHist(false);
    }
  };

  const filteredHistorical: DailyWeatherPoint[] = useMemo(() => {
    if (!histResult?.daily) return [];
    return histResult.daily.filter((d) => d.precipitationSumMm >= minFilterMm);
  }, [histResult, minFilterMm]);

  const histStats = useMemo(
    () => computeStats(filteredHistorical.map((d) => d.precipitationSumMm)),
    [filteredHistorical]
  );

  const csvStats = useMemo(
    () => computeStats(csvSeries.map((c) => c.rainfallMm)),
    [csvSeries]
  );

  const handleCsvUpload = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setCsvError(null);
    setCsvFilename(file.name);

    const reader = new FileReader();
    reader.onload = () => {
      try {
        const text = String(reader.result || '');
        const lines = text
          .split(/\r?\n/)
          .map((l) => l.trim())
          .filter(Boolean);
        const parsed: Array<{ label: string; rainfallMm: number }> = [];
        for (let i = 0; i < lines.length; i++) {
          const cols = lines[i].split(',').map((c) => c.trim());
          if (i === 0 && Number.isNaN(Number(cols[cols.length - 1]))) {
            continue; // skip header row
          }
          if (cols.length >= 2) {
            const val = Number(cols[1]);
            if (!Number.isNaN(val) && val >= 0) {
              parsed.push({ label: cols[0] || `Step ${i + 1}`, rainfallMm: val });
            }
          } else if (cols.length === 1) {
            const val = Number(cols[0]);
            if (!Number.isNaN(val) && val >= 0) {
              parsed.push({ label: `Step ${i + 1}`, rainfallMm: val });
            }
          }
        }
        if (parsed.length === 0) {
          setCsvError('No valid numeric rainfall rows found. Expected CSV format: time,rainfall_mm');
          return;
        }
        setCsvSeries(parsed.slice(0, 120));
      } catch {
        setCsvError('Could not parse CSV file.');
      }
    };
    reader.readAsText(file);
  };

  const downloadCsv = (rows: Array<{ label: string; value: number }>, filename: string) => {
    const header = 'timestamp,rainfall_mm\n';
    const body = rows.map((r) => `${r.label},${r.value}`).join('\n');
    const blob = new Blob([header + body], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleSaveRecord = async () => {
    setSavingExp(true);
    try {
      await onSaveExperimentRecord(expTitle.trim() || `${city.name} Experiment`, expNote.trim());
      setExpNote('');
    } finally {
      setSavingExp(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Historical Rainfall Search */}
      <section className="bg-white border border-[#DCE6F0] rounded-xl p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
          <div>
            <span className="font-mono text-[11px] text-[#1677D2] font-semibold">
              ▣ HISTORICAL ARCHIVE · Open-Meteo ERA5
            </span>
            <h2 className="font-display text-lg font-bold text-[#153B63]">
              Historical Rainfall Search & Statistical Summary ({city.name})
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="px-2.5 py-1.5 text-xs font-mono bg-[#F5F9FC] border border-[#DCE6F0] rounded-lg"
            />
            <span className="text-xs text-slate-500">to</span>
            <input
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="px-2.5 py-1.5 text-xs font-mono bg-[#F5F9FC] border border-[#DCE6F0] rounded-lg"
            />
            <button
              type="button"
              onClick={handleFetchHistorical}
              disabled={loadingHist}
              className="px-3.5 py-1.5 text-xs font-medium bg-[#1677D2] hover:bg-[#125FA8] text-white rounded-lg transition-colors disabled:opacity-60"
            >
              {loadingHist ? 'Fetching...' : 'Query Archive'}
            </button>
          </div>
        </div>

        {histError && (
          <div className="text-xs text-[#DC5555] bg-red-50 border border-red-200 rounded-lg px-3 py-2">
            {histError}
          </div>
        )}

        {histResult ? (
          <>
            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100">
              <div className="flex items-center gap-3 text-xs">
                <label className="text-slate-600">
                  Filter min daily rain (mm):{' '}
                  <input
                    type="number"
                    min={0}
                    step={1}
                    value={minFilterMm}
                    onChange={(e) => setMinFilterMm(Math.max(0, Number(e.target.value)))}
                    className="w-16 ml-1 px-2 py-1 font-mono bg-[#F5F9FC] border border-[#DCE6F0] rounded"
                  />
                </label>
                <span className="font-mono text-slate-500">Source: {histResult.source}</span>
              </div>

              <button
                type="button"
                onClick={() =>
                  downloadCsv(
                    filteredHistorical.map((d) => ({ label: d.date, value: d.precipitationSumMm })),
                    `${city.name}_historical_${startDate}_${endDate}.csv`
                  )
                }
                className="px-3 py-1.5 text-xs font-medium bg-[#F5F9FC] hover:bg-[#E7F1FA] text-[#153B63] border border-[#DCE6F0] rounded-lg"
              >
                Download Filtered CSV
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-6 gap-3">
              {[
                { label: 'Records', val: String(histStats.count) },
                { label: 'Total Rain', val: `${histStats.total} mm` },
                { label: 'Mean Daily', val: `${histStats.mean} mm` },
                { label: 'Peak Day', val: `${histStats.max} mm` },
                { label: 'Std Dev', val: `${histStats.stdDev} mm` },
                { label: 'Rainy Days (>=0.5mm)', val: String(histStats.rainyDays) },
              ].map((s) => (
                <div key={s.label} className="p-3 bg-[#F5F9FC] border border-[#DCE6F0] rounded-lg">
                  <div className="text-[11px] text-slate-500">{s.label}</div>
                  <div className="font-mono text-sm font-bold text-[#153B63] tabular-nums mt-0.5">
                    {s.val}
                  </div>
                </div>
              ))}
            </div>

            <PlotlyChart
              height={260}
              data={[
                {
                  x: filteredHistorical.map((d) => d.date),
                  y: filteredHistorical.map((d) => d.precipitationSumMm),
                  type: 'bar',
                  name: 'Historical Daily Rainfall (mm)',
                  marker: { color: '#1677D2' },
                },
              ]}
              layout={{ yaxis: { title: { text: 'Precipitation (mm)' } } }}
            />
          </>
        ) : (
          <p className="text-xs text-slate-500">
            Select a date range and click Query Archive to retrieve verified ERA5 historical daily rainfall for {city.name}.
          </p>
        )}
      </section>

      {/* CSV Upload & Student Dataset Analysis + Experiment Log */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <section className="bg-white border border-[#DCE6F0] rounded-xl p-5 space-y-4">
          <div>
            <span className="font-mono text-[11px] text-[#20A995] font-semibold">
              CUSTOM RESEARCH DATASET
            </span>
            <h2 className="font-display text-base font-bold text-[#153B63]">
              Upload CSV Rainfall Series
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Upload a CSV file (`timestamp,rainfall_mm`) to compute statistics and run the drainage simulator on your own dataset.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <label className="px-3.5 py-2 text-xs font-medium bg-[#F5F9FC] hover:bg-[#E7F1FA] text-[#153B63] border border-[#DCE6F0] rounded-lg cursor-pointer">
              Choose CSV File
              <input type="file" accept=".csv,text/csv" onChange={handleCsvUpload} className="hidden" />
            </label>
            {csvFilename && <span className="font-mono text-xs text-slate-600">{csvFilename}</span>}
          </div>

          {csvError && <div className="text-xs text-[#DC5555]">{csvError}</div>}

          {csvSeries.length > 0 && (
            <>
              <div className="grid grid-cols-4 gap-2 text-xs">
                <div className="p-2.5 bg-[#F5F9FC] rounded-lg border border-[#DCE6F0]">
                  <div className="text-slate-500">Points</div>
                  <div className="font-mono font-bold text-[#153B63]">{csvStats.count}</div>
                </div>
                <div className="p-2.5 bg-[#F5F9FC] rounded-lg border border-[#DCE6F0]">
                  <div className="text-slate-500">Total</div>
                  <div className="font-mono font-bold text-[#153B63]">{csvStats.total} mm</div>
                </div>
                <div className="p-2.5 bg-[#F5F9FC] rounded-lg border border-[#DCE6F0]">
                  <div className="text-slate-500">Mean</div>
                  <div className="font-mono font-bold text-[#153B63]">{csvStats.mean} mm</div>
                </div>
                <div className="p-2.5 bg-[#F5F9FC] rounded-lg border border-[#DCE6F0]">
                  <div className="text-slate-500">Peak</div>
                  <div className="font-mono font-bold text-[#1677D2]">{csvStats.max} mm</div>
                </div>
              </div>

              <PlotlyChart
                height={200}
                data={[
                  {
                    x: csvSeries.map((c) => c.label),
                    y: csvSeries.map((c) => c.rainfallMm),
                    type: 'scatter',
                    mode: 'lines+markers',
                    line: { color: '#20A995', width: 2 },
                  },
                ]}
                layout={{ yaxis: { title: { text: 'mm/hr' } } }}
              />

              <button
                type="button"
                onClick={() =>
                  onApplyCsvRainfall(
                    csvSeries.map((c) => c.rainfallMm),
                    csvSeries.map((c) => c.label)
                  )
                }
                className="px-3.5 py-2 text-xs font-medium bg-[#1677D2] hover:bg-[#125FA8] text-white rounded-lg"
              >
                Drive Drainage Simulator with Uploaded CSV
              </button>
            </>
          )}
        </section>

        {/* Experiment Records & PDF Export */}
        <section className="bg-white border border-[#DCE6F0] rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <span className="font-mono text-[11px] text-[#1677D2] font-semibold">
                EXPERIMENT LOGBOOK & EXPORT
              </span>
              <h2 className="font-display text-base font-bold text-[#153B63]">
                Mathematical Experiment Records
              </h2>
            </div>
            <button
              type="button"
              onClick={onExportPdf}
              className="px-3.5 py-1.5 text-xs font-medium bg-[#153B63] hover:bg-[#1D4E82] text-white rounded-lg shrink-0"
            >
              Download PDF Report
            </button>
          </div>

          <div className="p-3.5 bg-[#F5F9FC] border border-[#DCE6F0] rounded-lg space-y-2.5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <input
                type="text"
                value={expTitle}
                onChange={(e) => setExpTitle(e.target.value)}
                placeholder="Experiment title"
                className="px-2.5 py-1.5 text-xs bg-white border border-[#DCE6F0] rounded-lg"
              />
              <input
                type="text"
                value={expNote}
                onChange={(e) => setExpNote(e.target.value)}
                placeholder="Engineering observation note"
                className="px-2.5 py-1.5 text-xs bg-white border border-[#DCE6F0] rounded-lg"
              />
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-[11px] text-slate-500">
                Current Run: {simulation.totalRunoffM3.toLocaleString()} m³ runoff · Peak{' '}
                {simulation.peakWaterLevelM.toFixed(2)} m
              </span>
              <button
                type="button"
                onClick={handleSaveRecord}
                disabled={savingExp}
                className="px-3 py-1.5 text-xs font-medium bg-[#20A995] hover:bg-[#188B7A] text-white rounded-lg"
              >
                {savingExp ? 'Logging...' : user ? 'Save to Firestore' : 'Save Locally'}
              </button>
            </div>
          </div>

          <div className="space-y-2 max-h-60 overflow-y-auto">
            {records.length === 0 ? (
              <p className="text-xs text-slate-500">
                No experiment runs logged yet. Save the current simulation to record parameters and results.
              </p>
            ) : (
              records.map((rec) => (
                <div
                  key={rec.id}
                  className="p-3 bg-[#F9FBFD] border border-[#DCE6F0] rounded-lg flex items-start justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-[#153B63] truncate">{rec.title}</div>
                    <div className="font-mono text-[11px] text-slate-500 tabular-nums mt-0.5">
                      {rec.cityName} · {rec.mode} · {rec.totalRainfallMm.toFixed(1)} mm ·{' '}
                      {rec.totalRunoffM3.toLocaleString()} m³ · Peak {rec.peakWaterLevelM.toFixed(2)} m
                    </div>
                    {rec.summaryNote && (
                      <div className="text-xs text-slate-600 mt-1">{rec.summaryNote}</div>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => onDeleteExperimentRecord(rec.id)}
                    className="text-[11px] font-medium text-[#DC5555] hover:underline shrink-0"
                  >
                    Delete
                  </button>
                </div>
              ))
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
