import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as d3 from 'd3';
import { ArrowUpLeft, Download, LayoutGrid } from 'lucide-react';
import {
  EnrichedCountryYear,
  REGION_COLORS,
  translateIncome,
  translateRegion,
} from '../types/worldbank';
import { exportSvgToPng } from '../utils/exportPng';

type TreemapMetric = 'internetUsers' | 'broadbandSubs' | 'mobileSubs' | 'penetrationPct';

interface DigitalTreemapProps {
  year: number;
  data: EnrichedCountryYear[];
  selectedRegion: string;
  selectedIncome: string;
  onSelectCountry: (iso3: string | null) => void;
  svgRefExternal?: React.RefObject<SVGSVGElement | null>;
}

interface TreeLeafDatum {
  name: string;
  iso3?: string;
  region?: string;
  incomeId?: string;
  value?: number;
  rawNet?: number | null;
  rawMob?: number | null;
  rawBb?: number | null;
  pop?: number | null;
  children?: TreeLeafDatum[];
}

const METRIC_INFO: Record<
  TreemapMetric,
  { label: string; unit: string; short: string }
> = {
  internetUsers: {
    label: 'Аудиторія Інтернету (осіб)',
    unit: 'осіб',
    short: 'Користувачі',
  },
  broadbandSubs: {
    label: 'Фіксований широкосмуговий доступ',
    unit: 'підкл.',
    short: 'Широкосмуговий',
  },
  mobileSubs: {
    label: 'Мобільний зв’язок (абонентів)',
    unit: 'підкл.',
    short: 'Мобільний',
  },
  penetrationPct: {
    label: 'Рівень проникнення (на 100 осіб)',
    unit: '%',
    short: 'Проникнення %',
  },
};

function formatCompactUk(val: number, metric: TreemapMetric): string {
  if (metric === 'penetrationPct') return `${val.toFixed(1)}%`;
  if (val >= 1e9) return `${(val / 1e9).toFixed(2)} млрд`;
  if (val >= 1e6) return `${(val / 1e6).toFixed(1)} млн`;
  if (val >= 1e3) return `${(val / 1e3).toFixed(1)} тис.`;
  return `${Math.round(val)}`;
}

export const DigitalTreemap: React.FC<DigitalTreemapProps> = ({
  year,
  data,
  selectedRegion,
  selectedIncome,
  onSelectCountry,
  svgRefExternal,
}) => {
  const internalSvgRef = useRef<SVGSVGElement | null>(null);
  const svgRef = svgRefExternal ?? internalSvgRef;
  const containerRef = useRef<HTMLDivElement | null>(null);

  const [metric, setMetric] = useState<TreemapMetric>('internetUsers');
  const [drillRegion, setDrillRegion] = useState<string | null>(null);
  const [tooltip, setTooltip] = useState<{
    visible: boolean;
    x: number;
    y: number;
    node: TreeLeafDatum | null;
    value: number;
    sharePct: number;
  }>({
    visible: false,
    x: 0,
    y: 0,
    node: null,
    value: 0,
    sharePct: 0,
  });

  // Reset drilldown when global region filter changes
  useEffect(() => {
    if (selectedRegion !== 'ALL') {
      setDrillRegion(null);
    }
  }, [selectedRegion]);

  const filteredData = useMemo(() => {
    return data.filter((d) => {
      if (selectedRegion !== 'ALL' && d.country.region !== selectedRegion) return false;
      if (selectedIncome !== 'ALL' && d.country.incomeId !== selectedIncome) return false;
      if (drillRegion && d.country.region !== drillRegion) return false;
      return true;
    });
  }, [data, selectedRegion, selectedIncome, drillRegion]);

  const hierarchyData = useMemo<TreeLeafDatum>(() => {
    const grouped = d3.group(filteredData, (d) => d.country.region);
    const regionChildren: TreeLeafDatum[] = [];

    for (const [regionName, items] of grouped.entries()) {
      const countryNodes: TreeLeafDatum[] = [];
      for (const item of items) {
        let val = 0;
        if (metric === 'internetUsers') {
          val = item.internetUsersEst ?? 0;
        } else if (metric === 'broadbandSubs') {
          val = item.broadbandSubsEst ?? 0;
        } else if (metric === 'mobileSubs') {
          val = item.mobileSubsEst ?? 0;
        } else {
          val = item.net ?? 0;
        }

        if (val > 0) {
          countryNodes.push({
            name: item.country.name,
            iso3: item.country.id,
            region: regionName,
            incomeId: item.country.incomeId,
            value: val,
            rawNet: item.net,
            rawMob: item.mob,
            rawBb: item.bb,
            pop: item.pop,
          });
        }
      }

      if (countryNodes.length > 0) {
        regionChildren.push({
          name: regionName,
          region: regionName,
          children: countryNodes,
        });
      }
    }

    return {
      name: drillRegion ? translateRegion(drillRegion) : 'Світ (усі регіони)',
      children: regionChildren,
    };
  }, [filteredData, metric, drillRegion]);

  useEffect(() => {
    const svgEl = svgRef.current;
    if (!svgEl) return;

    const width = 1040;
    const height = 520;
    const legendHeight = 46;
    const chartHeight = height - legendHeight;

    const svg = d3.select(svgEl);
    svg.selectAll('*').remove();

    const root = d3
      .hierarchy<TreeLeafDatum>(hierarchyData)
      .sum((d) => d.value ?? 0)
      .sort((a, b) => (b.value ?? 0) - (a.value ?? 0));

    const totalValue = root.value ?? 0;

    if (!root.children || root.children.length === 0 || totalValue <= 0) {
      svg
        .append('text')
        .attr('x', width / 2)
        .attr('y', height / 2)
        .attr('text-anchor', 'middle')
        .attr('fill', '#64748b')
        .attr('font-size', 14)
        .text('Немає даних для побудови Treemap за обраними фільтрами');
      return;
    }

    const treemapRoot = d3
      .treemap<TreeLeafDatum>()
      .size([width, chartHeight])
      .paddingOuter(4)
      .paddingTop(22)
      .paddingInner(2)
      .round(true)(root);

    const chartGroup = svg.append('g');

    // Region container headers
    const regionGroups = chartGroup
      .selectAll<SVGGElement, d3.HierarchyRectangularNode<TreeLeafDatum>>('g.region-group')
      .data(treemapRoot.children ?? [])
      .join('g')
      .attr('class', 'region-group');

    regionGroups
      .append('rect')
      .attr('x', (d) => d.x0)
      .attr('y', (d) => d.y0)
      .attr('width', (d) => Math.max(0, d.x1 - d.x0))
      .attr('height', (d) => Math.max(0, d.y1 - d.y0))
      .attr('fill', '#f8fafc')
      .attr('stroke', (d) => REGION_COLORS[d.data.name] || '#cbd5e1')
      .attr('stroke-width', 1.2)
      .attr('rx', 4)
      .style('cursor', drillRegion ? 'default' : 'pointer')
      .on('click', (_e, d) => {
        if (!drillRegion) setDrillRegion(d.data.name);
      });

    regionGroups
      .append('text')
      .attr('x', (d) => d.x0 + 6)
      .attr('y', (d) => d.y0 + 15)
      .attr('font-size', 11)
      .attr('font-weight', 700)
      .attr('fill', '#0f172a')
      .style('cursor', drillRegion ? 'default' : 'pointer')
      .text((d) => {
        const w = d.x1 - d.x0;
        if (w < 85) return '';
        const label = translateRegion(d.data.name);
        const pct = totalValue > 0 ? (((d.value ?? 0) / totalValue) * 100).toFixed(1) : '0';
        const full = `${label} (${pct}%)`;
        return w < 210 && full.length > 22 ? `${full.slice(0, 20)}…` : full;
      })
      .on('click', (_e, d) => {
        if (!drillRegion) setDrillRegion(d.data.name);
      });

    // Country leaves
    const leaves = treemapRoot.leaves();
    const leafNodes = chartGroup
      .selectAll<SVGGElement, d3.HierarchyRectangularNode<TreeLeafDatum>>('g.leaf-node')
      .data(leaves)
      .join('g')
      .attr('class', 'leaf-node')
      .attr('transform', (d) => `translate(${d.x0},${d.y0})`);

    leafNodes
      .append('rect')
      .attr('width', (d) => Math.max(0, d.x1 - d.x0))
      .attr('height', (d) => Math.max(0, d.y1 - d.y0))
      .attr('rx', 2)
      .attr('fill', (d) => {
        const base = REGION_COLORS[d.data.region || ''] || '#3b82f6';
        return base;
      })
      .attr('fill-opacity', (d) => {
        // Subtle shade variation by penetration rate
        const net = d.data.rawNet ?? 50;
        return 0.48 + (Math.min(100, Math.max(0, net)) / 100) * 0.45;
      })
      .attr('stroke', '#ffffff')
      .attr('stroke-width', 1)
      .style('cursor', 'pointer')
      .on('mouseenter', function (event, d) {
        d3.select(this).attr('stroke', '#0f172a').attr('stroke-width', 1.8);
        const rect = containerRef.current?.getBoundingClientRect();
        if (!rect) return;
        const val = d.value ?? 0;
        setTooltip({
          visible: true,
          x: event.clientX - rect.left,
          y: event.clientY - rect.top,
          node: d.data,
          value: val,
          sharePct: totalValue > 0 ? (val / totalValue) * 100 : 0,
        });
      })
      .on('mousemove', function (event) {
        const rect = containerRef.current?.getBoundingClientRect();
        if (!rect) return;
        setTooltip((prev) => ({
          ...prev,
          x: event.clientX - rect.left,
          y: event.clientY - rect.top,
        }));
      })
      .on('mouseleave', function () {
        d3.select(this).attr('stroke', '#ffffff').attr('stroke-width', 1);
        setTooltip((prev) => ({ ...prev, visible: false }));
      })
      .on('click', (_e, d) => {
        if (d.data.iso3) onSelectCountry(d.data.iso3);
      });

    leafNodes
      .append('text')
      .attr('x', 5)
      .attr('y', 15)
      .attr('font-size', 11)
      .attr('font-weight', 600)
      .attr('fill', '#ffffff')
      .style('pointer-events', 'none')
      .text((d) => {
        const w = d.x1 - d.x0;
        const h = d.y1 - d.y0;
        if (w < 46 || h < 22) return '';
        const maxChars = Math.floor((w - 10) / 6.5);
        return d.data.name.length > maxChars ? `${d.data.name.slice(0, Math.max(3, maxChars - 1))}…` : d.data.name;
      });

    leafNodes
      .append('text')
      .attr('x', 5)
      .attr('y', 29)
      .attr('font-size', 10)
      .attr('fill', 'rgba(255,255,255,0.92)')
      .attr('class', 'mono-label')
      .style('pointer-events', 'none')
      .text((d) => {
        const w = d.x1 - d.x0;
        const h = d.y1 - d.y0;
        if (w < 58 || h < 36) return '';
        return formatCompactUk(d.value ?? 0, metric);
      });

    // Embedded SVG Regional Legend at bottom
    const regionList = root.children.slice(0, 7);
    const legendGroup = svg
      .append('g')
      .attr('transform', `translate(8, ${chartHeight + 16})`);

    let xOffset = 0;
    regionList.forEach((reg) => {
      const color = REGION_COLORS[reg.data.name] || '#64748b';
      const label = translateRegion(reg.data.name);
      const itemW = Math.min(180, label.length * 6.2 + 26);
      if (xOffset + itemW > width - 10) return;

      legendGroup
        .append('rect')
        .attr('x', xOffset)
        .attr('y', 0)
        .attr('width', 10)
        .attr('height', 10)
        .attr('rx', 2)
        .attr('fill', color);

      legendGroup
        .append('text')
        .attr('x', xOffset + 15)
        .attr('y', 9)
        .attr('font-size', 10.5)
        .attr('fill', '#334155')
        .text(label);

      xOffset += itemW + 10;
    });
  }, [hierarchyData, metric, drillRegion, onSelectCountry, svgRef]);

  const handleExport = () => {
    exportSvgToPng(svgRef.current, `var8_2_digital_treemap_${metric}_${year}.png`, {
      title: `Treemap: ${METRIC_INFO[metric].label} за регіонами (${year})`,
      subtitle: `World Bank Open Data · Інтенсивність кольору відповідає рівню проникнення Інтернету (IT.NET.USER.ZS)`,
    });
  };

  return (
    <section
      id="treemap-section"
      className="bg-white border border-slate-200 rounded-xl p-6"
    >
      <div className="flex flex-col xl:flex-row xl:items-start xl:justify-between gap-4 pb-5 border-b border-slate-200">
        <div className="space-y-1 max-w-3xl">
          <div className="flex items-center gap-2 text-xs text-slate-500">
            <LayoutGrid className="w-3.5 h-3.5 text-teal-600" />
            <span>Візуалізація 02</span>
            <span aria-hidden="true">·</span>
            <span>D3 Hierarchy + Treemap</span>
            <span aria-hidden="true">·</span>
            <span>Регіональна агрегація</span>
          </div>
          <h2 className="text-xl font-bold text-slate-900 tracking-tight">
            Treemap: Розподіл цифрових технологій серед регіонів ({year})
          </h2>
          <p className="text-sm text-slate-600 leading-relaxed">
            Площа кожного блоку пропорційна обраному цифровому показнику, а насиченість кольору відображає частку користувачів Інтернету.
            Натисніть на заголовок регіону для деталізації країн усередині нього.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {(Object.keys(METRIC_INFO) as TreemapMetric[]).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setMetric(m)}
                className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  metric === m
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {METRIC_INFO[m].short}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={handleExport}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Експорт PNG</span>
          </button>
        </div>
      </div>

      {drillRegion && (
        <div className="mt-4 flex items-center justify-between text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-lg px-3.5 py-2">
          <div>
            Ієрархія: <span className="font-medium text-slate-900">Усі регіони</span> /{' '}
            <span className="font-semibold text-blue-700">{translateRegion(drillRegion)}</span>
          </div>
          <button
            type="button"
            onClick={() => setDrillRegion(null)}
            className="inline-flex items-center gap-1 font-medium text-slate-800 hover:text-blue-700 cursor-pointer whitespace-nowrap"
          >
            <ArrowUpLeft className="w-3.5 h-3.5" />
            <span>Повернутися до всіх регіонів</span>
          </button>
        </div>
      )}

      <div ref={containerRef} className="relative mt-5 w-full overflow-hidden rounded-lg border border-slate-100 bg-white">
        <svg
          ref={svgRef}
          viewBox="0 0 1040 520"
          className="w-full h-auto block select-none"
          aria-label="Treemap розподілу цифрових технологій"
        />

        {tooltip.visible && tooltip.node && (
          <div
            className="pointer-events-none absolute z-20 w-64 rounded-lg bg-slate-900/95 text-white p-3 shadow-lg text-xs"
            style={{
              left: Math.min(tooltip.x + 14, (containerRef.current?.clientWidth || 800) - 270),
              top: Math.max(12, tooltip.y - 16),
            }}
          >
            <div className="font-semibold text-sm text-white mb-0.5">{tooltip.node.name}</div>
            <div className="text-[11px] text-slate-400 mb-2">
              {translateRegion(tooltip.node.region || '')} · {translateIncome(tooltip.node.incomeId || '')}
            </div>
            <div className="space-y-1 border-t border-slate-700/80 pt-1.5 text-slate-200">
              <div className="flex justify-between">
                <span>{METRIC_INFO[metric].short}:</span>
                <span className="font-mono tabular-nums font-semibold text-teal-300">
                  {formatCompactUk(tooltip.value, metric)}
                </span>
              </div>
              <div className="flex justify-between">
                <span>Частка на схемі:</span>
                <span className="font-mono tabular-nums">{tooltip.sharePct.toFixed(2)}%</span>
              </div>
              <div className="flex justify-between">
                <span>Інтернет / 100 осіб:</span>
                <span className="font-mono tabular-nums">
                  {tooltip.node.rawNet != null ? `${tooltip.node.rawNet.toFixed(1)}%` : 'н/д'}
                </span>
              </div>
              <div className="flex justify-between">
                <span>ШПД / 100 осіб:</span>
                <span className="font-mono tabular-nums">
                  {tooltip.node.rawBb != null ? tooltip.node.rawBb.toFixed(1) : 'н/д'}
                </span>
              </div>
            </div>
          </div>
        )}
      </div>
    </section>
  );
};
