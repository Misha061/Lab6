import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as d3 from 'd3';
import { Download, Orbit } from 'lucide-react';
import {
  EnrichedCountryYear,
  INCOME_COLORS,
  INCOME_SHORT_UK,
  translateIncome,
  translateRegion,
} from '../types/worldbank';
import { exportSvgToPng } from '../utils/exportPng';

interface RadialIncomeGraphProps {
  year: number;
  data: EnrichedCountryYear[];
  selectedRegion: string;
  selectedIncome: string;
  onSelectCountry: (iso3: string | null) => void;
  selectedCountryId: string | null;
  svgRefExternal?: React.RefObject<SVGSVGElement | null>;
}

const INCOME_ORDER = ['HIC', 'UMC', 'LMC', 'LIC'];

function pearsonCorrelation(xs: number[], ys: number[]): number | null {
  if (xs.length < 3 || xs.length !== ys.length) return null;
  const meanX = d3.mean(xs) ?? 0;
  const meanY = d3.mean(ys) ?? 0;
  let num = 0;
  let denX = 0;
  let denY = 0;
  for (let i = 0; i < xs.length; i++) {
    const dx = xs[i] - meanX;
    const dy = ys[i] - meanY;
    num += dx * dy;
    denX += dx * dx;
    denY += dy * dy;
  }
  const den = Math.sqrt(denX * denY);
  return den === 0 ? null : num / den;
}

export const RadialIncomeGraph: React.FC<RadialIncomeGraphProps> = ({
  year,
  data,
  selectedRegion,
  selectedIncome,
  onSelectCountry,
  selectedCountryId,
  svgRefExternal,
}) => {
  const internalSvgRef = useRef<SVGSVGElement | null>(null);
  const svgRef = svgRefExternal ?? internalSvgRef;
  const containerRef = useRef<HTMLDivElement | null>(null);

  const [highlightIncome, setHighlightIncome] = useState<string>('ALL');
  const [tooltip, setTooltip] = useState<{
    visible: boolean;
    x: number;
    y: number;
    item: EnrichedCountryYear | null;
  }>({ visible: false, x: 0, y: 0, item: null });

  const validItems = useMemo(() => {
    return data.filter((d) => {
      if (d.net === null) return false;
      if (!INCOME_ORDER.includes(d.country.incomeId)) return false;
      if (selectedRegion !== 'ALL' && d.country.region !== selectedRegion) return false;
      if (selectedIncome !== 'ALL' && d.country.incomeId !== selectedIncome) return false;
      return true;
    });
  }, [data, selectedRegion, selectedIncome]);

  const stats = useMemo(() => {
    const paired = validItems.filter((d) => d.gdp !== null && d.gdp > 0 && d.net !== null);
    const r = pearsonCorrelation(
      paired.map((d) => Math.log10(d.gdp!)),
      paired.map((d) => d.net!)
    );

    const byIncome = INCOME_ORDER.map((inc) => {
      const subset = validItems.filter((d) => d.country.incomeId === inc);
      const avgNet = subset.length > 0 ? d3.mean(subset, (d) => d.net ?? 0) ?? 0 : null;
      return {
        id: inc,
        label: INCOME_SHORT_UK[inc] || inc,
        count: subset.length,
        avgNet,
      };
    });

    return { r, byIncome };
  }, [validItems]);

  useEffect(() => {
    const svgEl = svgRef.current;
    if (!svgEl) return;

    const width = 1040;
    const height = 640;
    const cx = width / 2;
    const cy = height / 2 + 6;
    const innerR = 54;
    const outerR = 250;

    const svg = d3.select(svgEl);
    svg.selectAll('*').remove();

    if (validItems.length === 0) {
      svg
        .append('text')
        .attr('x', cx)
        .attr('y', cy)
        .attr('text-anchor', 'middle')
        .attr('fill', '#64748b')
        .attr('font-size', 14)
        .text('Немає країн для побудови радіального графа за обраними фільтрами');
      return;
    }

    const g = svg.append('g').attr('transform', `translate(${cx},${cy})`);

    // Radial scale: 0% Internet penetration -> innerR + 18, 100% -> outerR
    const rScale = d3.scaleLinear().domain([0, 100]).range([innerR + 22, outerR]);
    const gdpRadiusScale = d3
      .scaleSqrt()
      .domain([200, 120000])
      .range([3.2, 10.5])
      .clamp(true);

    // Concentric reference rings for Internet penetration
    const ringTicks = [25, 50, 75, 100];
    ringTicks.forEach((tick) => {
      const r = rScale(tick);
      g.append('circle')
        .attr('r', r)
        .attr('fill', 'none')
        .attr('stroke', tick === 100 ? '#cbd5e1' : '#e2e8f0')
        .attr('stroke-dasharray', tick === 100 ? 'none' : '3,3')
        .attr('stroke-width', 1);

      g.append('text')
        .attr('x', 4)
        .attr('y', -r - 3)
        .attr('font-size', 9.5)
        .attr('fill', '#64748b')
        .attr('class', 'mono-label')
        .text(`${tick}%`);
    });

    // Partition angular sectors proportionally to group counts (with padding gaps)
    const activeGroups = INCOME_ORDER.filter((inc) =>
      validItems.some((d) => d.country.incomeId === inc)
    );
    const totalCount = validItems.length;
    const gapAngle = activeGroups.length > 1 ? 0.14 : 0;
    const usableAngle = Math.PI * 2 - gapAngle * activeGroups.length;

    let currentAngle = -Math.PI / 2;

    interface PositionedNode {
      item: EnrichedCountryYear;
      angle: number;
      radius: number;
      x: number;
      y: number;
      hubX: number;
      hubY: number;
      hubAngle: number;
    }

    const nodes: PositionedNode[] = [];
    const hubs: {
      id: string;
      angle: number;
      startAngle: number;
      endAngle: number;
      x: number;
      y: number;
      avgNet: number;
      count: number;
    }[] = [];

    activeGroups.forEach((inc) => {
      const groupItems = validItems
        .filter((d) => d.country.incomeId === inc)
        .sort((a, b) => (b.net ?? 0) - (a.net ?? 0));

      const sectorSpan = (groupItems.length / totalCount) * usableAngle;
      const startAngle = currentAngle;
      const endAngle = currentAngle + sectorSpan;
      const midAngle = (startAngle + endAngle) / 2;
      const hubRadius = innerR + 6;
      const hubX = Math.cos(midAngle) * hubRadius;
      const hubY = Math.sin(midAngle) * hubRadius;
      const avgNet = d3.mean(groupItems, (d) => d.net ?? 0) ?? 0;

      hubs.push({
        id: inc,
        angle: midAngle,
        startAngle,
        endAngle,
        x: hubX,
        y: hubY,
        avgNet,
        count: groupItems.length,
      });

      groupItems.forEach((item, idx) => {
        const t = groupItems.length === 1 ? 0.5 : idx / (groupItems.length - 1);
        const angle = startAngle + 0.02 + t * Math.max(0.01, sectorSpan - 0.04);
        const radius = rScale(Math.max(0, Math.min(100, item.net ?? 0)));
        nodes.push({
          item,
          angle,
          radius,
          x: Math.cos(angle) * radius,
          y: Math.sin(angle) * radius,
          hubX,
          hubY,
          hubAngle: midAngle,
        });
      });

      currentAngle = endAngle + gapAngle;
    });

    // Sector background arcs showing average penetration per income group
    hubs.forEach((hub) => {
      const avgR = rScale(hub.avgNet);
      const isDimmed = highlightIncome !== 'ALL' && highlightIncome !== hub.id;
      // Convert standard polar angle (0 = 3 o'clock) to d3.arc angle (0 = 12 o'clock)
      const d3Start = hub.startAngle + Math.PI / 2;
      const d3End = hub.endAngle + Math.PI / 2;

      const sectorArc = d3
        .arc()
        .innerRadius(avgR - 1.5)
        .outerRadius(avgR + 1.5)
        .startAngle(d3Start)
        .endAngle(d3End);

      g.append('path')
        .attr('d', sectorArc(null as never) || '')
        .attr('fill', INCOME_COLORS[hub.id] || '#64748b')
        .attr('opacity', isDimmed ? 0.15 : 0.65);

      // Outer label for Income Group sector
      const labelR = outerR + 30;
      const lx = Math.cos(hub.angle) * labelR;
      const ly = Math.sin(hub.angle) * labelR;
      g.append('text')
        .attr('x', lx)
        .attr('y', ly)
        .attr('text-anchor', Math.abs(lx) < 25 ? 'middle' : lx > 0 ? 'start' : 'end')
        .attr('dominant-baseline', 'middle')
        .attr('font-size', 11.5)
        .attr('font-weight', 700)
        .attr('fill', INCOME_COLORS[hub.id] || '#0f172a')
        .attr('opacity', isDimmed ? 0.35 : 1)
        .text(`${INCOME_SHORT_UK[hub.id]} (ср. ${hub.avgNet.toFixed(0)}%)`);
    });

    // Radial links: Center -> Income Hub -> Country Leaf
    const linkPath = (n: PositionedNode) => {
      const ctrlR = (innerR + 6 + n.radius) * 0.52;
      const cx1 = Math.cos(n.hubAngle) * ctrlR;
      const cy1 = Math.sin(n.hubAngle) * ctrlR;
      return `M ${n.hubX},${n.hubY} Q ${cx1},${cy1} ${n.x},${n.y}`;
    };

    const linksSelection = g
      .append('g')
      .attr('class', 'radial-links')
      .selectAll('path')
      .data(nodes)
      .join('path')
      .attr('d', linkPath)
      .attr('fill', 'none')
      .attr('stroke', (d) => INCOME_COLORS[d.item.country.incomeId] || '#94a3b8')
      .attr('stroke-width', (d) => (d.item.country.id === selectedCountryId ? 2 : 0.9))
      .attr('stroke-opacity', (d) => {
        if (d.item.country.id === selectedCountryId) return 0.95;
        if (highlightIncome !== 'ALL' && d.item.country.incomeId !== highlightIncome) return 0.06;
        return 0.28;
      });

    // Center World Hub -> Income Hubs
    g.append('g')
      .selectAll('line')
      .data(hubs)
      .join('line')
      .attr('x1', 0)
      .attr('y1', 0)
      .attr('x2', (d) => d.x)
      .attr('y2', (d) => d.y)
      .attr('stroke', (d) => INCOME_COLORS[d.id] || '#64748b')
      .attr('stroke-width', 2)
      .attr('stroke-opacity', (d) =>
        highlightIncome === 'ALL' || highlightIncome === d.id ? 0.65 : 0.15
      );

    // Income Hub Nodes
    g.append('g')
      .selectAll('circle.hub-node')
      .data(hubs)
      .join('circle')
      .attr('class', 'hub-node')
      .attr('cx', (d) => d.x)
      .attr('cy', (d) => d.y)
      .attr('r', 8)
      .attr('fill', (d) => INCOME_COLORS[d.id] || '#334155')
      .attr('stroke', '#ffffff')
      .attr('stroke-width', 2)
      .style('cursor', 'pointer')
      .on('click', (_e, d) => {
        setHighlightIncome((prev) => (prev === d.id ? 'ALL' : d.id));
      });

    // Center Hub
    g.append('circle')
      .attr('r', 22)
      .attr('fill', '#0f172a')
      .attr('stroke', '#ffffff')
      .attr('stroke-width', 2);

    g.append('text')
      .attr('text-anchor', 'middle')
      .attr('dominant-baseline', 'middle')
      .attr('font-size', 10)
      .attr('font-weight', 700)
      .attr('fill', '#ffffff')
      .attr('class', 'mono-label')
      .text(String(year));

    // Country Leaf Nodes
    const nodeSelection = g
      .append('g')
      .attr('class', 'country-nodes')
      .selectAll('circle')
      .data(nodes)
      .join('circle')
      .attr('cx', (d) => d.x)
      .attr('cy', (d) => d.y)
      .attr('r', (d) => (d.item.gdp ? gdpRadiusScale(d.item.gdp) : 3.5))
      .attr('fill', (d) => INCOME_COLORS[d.item.country.incomeId] || '#64748b')
      .attr('fill-opacity', (d) => {
        if (d.item.country.id === selectedCountryId) return 1;
        if (highlightIncome !== 'ALL' && d.item.country.incomeId !== highlightIncome) return 0.14;
        return 0.85;
      })
      .attr('stroke', (d) => (d.item.country.id === selectedCountryId ? '#0f172a' : '#ffffff'))
      .attr('stroke-width', (d) => (d.item.country.id === selectedCountryId ? 2 : 1))
      .style('cursor', 'pointer')
      .on('mouseenter', function (event, d) {
        d3.select(this).raise().attr('stroke', '#0f172a').attr('stroke-width', 2);
        linksSelection
          .attr('stroke-opacity', (l) => (l.item.country.id === d.item.country.id ? 0.95 : 0.08))
          .attr('stroke-width', (l) => (l.item.country.id === d.item.country.id ? 2.2 : 0.8));

        const rect = containerRef.current?.getBoundingClientRect();
        if (!rect) return;
        setTooltip({
          visible: true,
          x: event.clientX - rect.left,
          y: event.clientY - rect.top,
          item: d.item,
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
        nodeSelection
          .attr('stroke', (d) => (d.item.country.id === selectedCountryId ? '#0f172a' : '#ffffff'))
          .attr('stroke-width', (d) => (d.item.country.id === selectedCountryId ? 2 : 1));
        linksSelection
          .attr('stroke-width', (d) => (d.item.country.id === selectedCountryId ? 2 : 0.9))
          .attr('stroke-opacity', (d) => {
            if (d.item.country.id === selectedCountryId) return 0.95;
            if (highlightIncome !== 'ALL' && d.item.country.incomeId !== highlightIncome) return 0.06;
            return 0.28;
          });
        setTooltip((prev) => ({ ...prev, visible: false }));
      })
      .on('click', (_e, d) => {
        onSelectCountry(selectedCountryId === d.item.country.id ? null : d.item.country.id);
      });

    // Label top economies / highest or lowest outliers cleanly without clutter
    const labeledNodes = nodes.filter(
      (n) =>
        n.item.country.id === selectedCountryId ||
        (n.item.gdp !== null && n.item.gdp > 45000 && (highlightIncome === 'ALL' || highlightIncome === n.item.country.incomeId)) ||
        ['UKR', 'USA', 'CHN', 'DEU', 'IND', 'BRA', 'NGA', 'JPN'].includes(n.item.country.id)
    );

    g.append('g')
      .selectAll('text.country-tag')
      .data(labeledNodes.slice(0, 18))
      .join('text')
      .attr('class', 'country-tag')
      .attr('x', (d) => d.x + (d.x >= 0 ? 8 : -8))
      .attr('y', (d) => d.y + 3)
      .attr('text-anchor', (d) => (d.x >= 0 ? 'start' : 'end'))
      .attr('font-size', 9.5)
      .attr('font-weight', 600)
      .attr('fill', '#1e293b')
      .style('pointer-events', 'none')
      .text((d) => d.item.country.id);

    // Embedded Legend inside SVG (top-left) for PNG export completeness
    const legend = svg.append('g').attr('transform', 'translate(20, 22)');
    legend
      .append('text')
      .attr('x', 0)
      .attr('y', 0)
      .attr('font-size', 11)
      .attr('font-weight', 700)
      .attr('fill', '#0f172a')
      .text('Групи доходу (World Bank)');

    INCOME_ORDER.forEach((inc, idx) => {
      const ly = 18 + idx * 20;
      legend
        .append('circle')
        .attr('cx', 5)
        .attr('cy', ly - 3)
        .attr('r', 5)
        .attr('fill', INCOME_COLORS[inc]);
      legend
        .append('text')
        .attr('x', 16)
        .attr('y', ly)
        .attr('font-size', 10.5)
        .attr('fill', '#334155')
        .text(INCOME_SHORT_UK[inc]);
    });

    legend
      .append('text')
      .attr('x', 0)
      .attr('y', 112)
      .attr('font-size', 10)
      .attr('fill', '#64748b')
      .text('Радіус від центру = % Інтернету');
    legend
      .append('text')
      .attr('x', 0)
      .attr('y', 126)
      .attr('font-size', 10)
      .attr('fill', '#64748b')
      .text('Розмір вузла ~ ВВП на душу');

    if (stats.r !== null) {
      legend
        .append('text')
        .attr('x', 0)
        .attr('y', 148)
        .attr('font-size', 11)
        .attr('font-weight', 700)
        .attr('fill', '#0f172a')
        .attr('class', 'mono-label')
        .text(`Кореляція r(log ВВП, Інтернет) = ${stats.r.toFixed(2)}`);
    }
  }, [
    validItems,
    highlightIncome,
    selectedCountryId,
    year,
    stats.r,
    onSelectCountry,
    svgRef,
  ]);

  const handleExport = () => {
    exportSvgToPng(svgRef.current, `var8_3_radial_income_graph_${year}.png`, {
      title: `Радіальний граф: Проникнення Інтернету vs Рівень доходу (${year})`,
      subtitle: `World Bank Open Data · IT.NET.USER.ZS & NY.GDP.PCAP.CD · Кореляція r = ${
        stats.r !== null ? stats.r.toFixed(2) : 'н/д'
      }`,
    });
  };

  return (
    <section
      id="radial-graph"
      className="bg-white border border-slate-200 rounded-xl p-6"
    >
      <div className="flex flex-col xl:flex-row xl:items-start xl:justify-between gap-4 pb-5 border-b border-slate-200">
        <div className="space-y-1 max-w-3xl">
          <div className="flex items-center gap-2 text-xs text-slate-500">
            <Orbit className="w-3.5 h-3.5 text-amber-600" />
            <span>Візуалізація 03</span>
            <span aria-hidden="true">·</span>
            <span>D3 Radial Graph</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">
              {stats.r !== null ? `r = ${stats.r.toFixed(2)}` : 'Кореляція'}
            </span>
          </div>
          <h2 className="text-xl font-bold text-slate-900 tracking-tight">
            Радіальний граф: Залежність проникнення Інтернету від рівня доходу ({year})
          </h2>
          <p className="text-sm text-slate-600 leading-relaxed">
            Центр з’єднує чотири економічні кластери World Bank з країнами. Відстань вузла від центру відповідає рівню проникнення Інтернету (0%–100%),
            а розмір вузла — ВВП на душу населення. Дуги позначають середнє значення для кожної групи доходу.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => setHighlightIncome('ALL')}
              className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                highlightIncome === 'ALL'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Усі групи
            </button>
            {INCOME_ORDER.map((inc) => (
              <button
                key={inc}
                type="button"
                onClick={() => setHighlightIncome((prev) => (prev === inc ? 'ALL' : inc))}
                className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  highlightIncome === inc
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {INCOME_SHORT_UK[inc]}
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

      <div ref={containerRef} className="relative mt-5 w-full overflow-hidden rounded-lg border border-slate-100 bg-white">
        <svg
          ref={svgRef}
          viewBox="0 0 1040 640"
          className="w-full h-auto block select-none"
          aria-label="Радіальний граф залежності проникнення Інтернету та рівня доходу"
        />

        {tooltip.visible && tooltip.item && (
          <div
            className="pointer-events-none absolute z-20 w-64 rounded-lg bg-slate-900/95 text-white p-3 shadow-lg text-xs"
            style={{
              left: Math.min(tooltip.x + 14, (containerRef.current?.clientWidth || 800) - 270),
              top: Math.max(12, tooltip.y - 16),
            }}
          >
            <div className="font-semibold text-sm text-white mb-0.5">
              {tooltip.item.country.name} ({tooltip.item.country.id})
            </div>
            <div className="text-[11px] text-slate-400 mb-2">
              {translateIncome(tooltip.item.country.incomeId)} · {translateRegion(tooltip.item.country.region)}
            </div>
            <div className="space-y-1 border-t border-slate-700/80 pt-1.5">
              <div className="flex justify-between">
                <span>Інтернет ({year}):</span>
                <span className="font-mono tabular-nums font-semibold text-amber-300">
                  {tooltip.item.net !== null ? `${tooltip.item.net.toFixed(1)}%` : 'н/д'}
                </span>
              </div>
              <div className="flex justify-between">
                <span>ВВП на душу:</span>
                <span className="font-mono tabular-nums">
                  {tooltip.item.gdp !== null
                    ? `$${Math.round(tooltip.item.gdp).toLocaleString('en-US')}`
                    : 'н/д'}
                </span>
              </div>
              <div className="flex justify-between">
                <span>Населення:</span>
                <span className="font-mono tabular-nums">
                  {tooltip.item.pop !== null
                    ? `${(tooltip.item.pop / 1e6).toFixed(2)} млн`
                    : 'н/д'}
                </span>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Group Comparison Summary Strip */}
      <div className="mt-4 pt-4 border-t border-slate-200 grid grid-cols-2 lg:grid-cols-4 gap-4">
        {stats.byIncome.map((group) => (
          <div key={group.id} className="flex items-baseline justify-between border-b lg:border-b-0 lg:border-r last:border-r-0 border-slate-200 pb-2 lg:pb-0 lg:pr-4">
            <div>
              <div className="text-xs font-medium text-slate-700">{group.label}</div>
              <div className="text-[11px] text-slate-500 font-mono tabular-nums">{group.count} країн</div>
            </div>
            <div className="text-base font-bold font-mono tabular-nums text-slate-900">
              {group.avgNet !== null ? `${group.avgNet.toFixed(1)}%` : '—'}
            </div>
          </div>
        ))}
      </div>
    </section>
  );
};
