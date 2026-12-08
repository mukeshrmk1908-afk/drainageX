import { useEffect, useRef } from 'react';
import Plotly from 'plotly.js-dist-min';
import type { Config, Data, Layout } from 'plotly.js';

interface PlotlyChartProps {
  data: Data[];
  layout?: Partial<Layout>;
  config?: Partial<Config>;
  className?: string;
  height?: number;
}

export function PlotlyChart({
  data,
  layout = {},
  config = {},
  className = '',
  height = 290,
}: PlotlyChartProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const mergedLayout: Partial<Layout> = {
      autosize: true,
      height,
      margin: { l: 48, r: 20, t: 28, b: 42, ...(layout.margin || {}) },
      paper_bgcolor: 'rgba(255,255,255,0)',
      plot_bgcolor: '#F9FBFD',
      font: {
        family: 'DM Sans, system-ui, sans-serif',
        size: 11,
        color: '#153B63',
      },
      xaxis: {
        gridcolor: '#E5EEF5',
        linecolor: '#CBD9E6',
        zerolinecolor: '#CBD9E6',
        ...(layout.xaxis || {}),
      },
      yaxis: {
        gridcolor: '#E5EEF5',
        linecolor: '#CBD9E6',
        zerolinecolor: '#CBD9E6',
        ...(layout.yaxis || {}),
      },
      ...layout,
    };

    const mergedConfig: Partial<Config> = {
      responsive: true,
      displaylogo: false,
      modeBarButtonsToRemove: ['lasso2d', 'select2d'],
      ...config,
    };

    Plotly.react(
      el,
      data as unknown as Parameters<typeof Plotly.react>[1],
      mergedLayout as unknown as Parameters<typeof Plotly.react>[2],
      mergedConfig as unknown as Parameters<typeof Plotly.react>[3]
    );

    const observer = new ResizeObserver(() => {
      if (el) {
        Plotly.Plots.resize(el);
      }
    });
    observer.observe(el);

    return () => {
      observer.disconnect();
    };
  }, [data, layout, config, height]);

  useEffect(() => {
    const el = containerRef.current;
    return () => {
      if (el) {
        Plotly.purge(el);
      }
    };
  }, []);

  return <div ref={containerRef} className={`w-full ${className}`} style={{ minHeight: height }} />;
}
