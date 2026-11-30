import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as d3 from 'd3';
import { feature } from 'topojson-client';
import type { Topology, GeometryCollection } from 'topojson-specification';
import worldAtlas from 'world-atlas/countries-110m.json';
import { Download, RotateCcw, Globe } from 'lucide-react';
import {
  EnrichedCountryYear,
  YearRecord,
  translateIncome,
  translateRegion,
} from '../types/worldbank';
import { exportSvgToPng } from '../utils/exportPng';

interface ChoroplethMapProps {
  year: number;
  data: EnrichedCountryYear[];
  allRecords: YearRecord[];
  selectedRegion: string;
  selectedIncome: string;
  onSelectCountry: (iso3: string | null) => void;
  selectedCountryId: string | null;
  svgRefExternal?: React.RefObject<SVGSVGElement | null>;
}

interface TooltipState {
  visible: boolean;
  x: number;
  y: number;
  countryName: string;
  item: EnrichedCountryYear | null;
}

export const ChoroplethMap: React.FC<ChoroplethMapProps> = ({
  year,
  data,
  allRecords,
  selectedRegion,
  selectedIncome,
  onSelectCountry,
  selectedCountryId,
  svgRefExternal,
}) => {
  const internalSvgRef = useRef<SVGSVGElement | null>(null);
  const svgRef = svgRefExternal ?? internalSvgRef;
  const containerRef = useRef<HTMLDivElement | null>(null);
  const zoomBehaviorRef = useRef<d3.ZoomBehavior<SVGSVGElement, unknown> | null>(null);

  const [tooltip, setTooltip] = useState<TooltipState>({
    visible: false,
    x: 0,
    y: 0,
    countryName: '',
    item: null,
  });
  const [zoomLevel, setZoomLevel] = useState(1);

  const geoFeatures = useMemo(() => {
    const topo = worldAtlas as unknown as Topology<{
      countries: GeometryCollection<{ name: string }>;
    }>;
    const geo = feature(topo, topo.objects.countries);
    return geo.features.filter((f) => String(f.id) !== '010'); // Exclude Antarctica for cleaner analytical framing
  }, []);

  const lookupByNumId = useMemo(() => {
    const map = new Map<string, EnrichedCountryYear>();
    for (const d of data) {
      if (d.country.numId) {
        map.set(d.country.numId, d);
      }
      if (d.country.id === 'XKX') {
        map.set('XKX', d);
      }
    }
    return map;
  }, [data]);

  const selectedCountrySeries = useMemo(() => {
    if (!selectedCountryId) return [];
    return allRecords
      .filter((r) => r.c === selectedCountryId && r.net !== undefined)
      .sort((a, b) => a.y - b.y);
  }, [allRecords, selectedCountryId]);

  const selectedCountryItem = useMemo(() => {
    if (!selectedCountryId) return null;
    return data.find((d) => d.country.id === selectedCountryId) ?? null;
  }, [data, selectedCountryId]);

  useEffect(() => {
    const svgEl = svgRef.current;
    if (!svgEl) return;

    const width = 1040;
    const height = 500;

    const svg = d3.select(svgEl);
    svg.selectAll('*').remove();

    const defs = svg.append('defs');
    const grad = defs
      .append('linearGradient')
      .attr('id', 'map-legend-grad')
      .attr('x1', '0%')
      .attr('y1', '0%')
      .attr('x2', '100%')
      .attr('y2', '0%');

    const colorScale = d3
      .scaleSequential(d3.interpolateYlGnBu)
      .domain([0, 100]);

    [0, 0.25, 0.5, 0.75, 1].forEach((stop) => {
      grad
        .append('stop')
        .attr('offset', `${stop * 100}%`)
        .attr('stop-color', colorScale(stop * 100));
    });

    const mapGroup = svg.append('g').attr('class', 'map-viewport');

    const projection = d3
      .geoNaturalEarth1()
      .scale(192)
      .translate([width / 2, height / 2 + 12]);

    const pathGenerator = d3.geoPath().projection(projection);

    // Subtle ocean sphere outline
    mapGroup
      .append('path')
      .datum({ type: 'Sphere' } as d3.GeoPermissibleObjects)
      .attr('d', pathGenerator)
      .attr('fill', '#f8fafc')
      .attr('stroke', '#e2e8f0')
      .attr('stroke-width', 1);

    // Subtle graticule
    const graticule = d3.geoGraticule10();
    mapGroup
      .append('path')
      .datum(graticule)
      .attr('d', pathGenerator)
      .attr('fill', 'none')
      .attr('stroke', '#e2e8f0')
      .attr('stroke-width', 0.4)
      .attr('stroke-opacity', 0.7);

    const countriesGroup = mapGroup.append('g').attr('class', 'countries-layer');

    const resolveItem = (feat: (typeof geoFeatures)[number]): EnrichedCountryYear | null => {
      const numId = feat.id ? String(feat.id).padStart(3, '0') : '';
      if (numId && lookupByNumId.has(numId)) return lookupByNumId.get(numId)!;
      if (feat.properties?.name === 'Kosovo' && lookupByNumId.has('XKX')) {
        return lookupByNumId.get('XKX')!;
      }
      return null;
    };

    countriesGroup
      .selectAll('path')
      .data(geoFeatures)
      .join('path')
      .attr('d', (d) => pathGenerator(d) || '')
      .attr('fill', (d) => {
        const item = resolveItem(d);
        if (!item) return '#f1f5f9';
        const matchesRegion = selectedRegion === 'ALL' || item.country.region === selectedRegion;
        const matchesIncome = selectedIncome === 'ALL' || item.country.incomeId === selectedIncome;
        if (!matchesRegion || !matchesIncome) return '#e2e8f0';
        if (item.net === null) return '#f1f5f9';
        return colorScale(Math.max(0, Math.min(100, item.net)));
      })
      .attr('stroke', (d) => {
        const item = resolveItem(d);
        if (item && item.country.id === selectedCountryId) return '#0f172a';
        return '#cbd5e1';
      })
      .attr('stroke-width', (d) => {
        const item = resolveItem(d);
        return item && item.country.id === selectedCountryId ? 1.6 : 0.5;
      })
      .style('cursor', (d) => (resolveItem(d) ? 'pointer' : 'default'))
      .on('mouseenter', function (event, d) {
        const item = resolveItem(d);
        d3.select(this)
          .raise()
          .attr('stroke', '#0f172a')
          .attr('stroke-width', 1.4);

        const rect = containerRef.current?.getBoundingClientRect();
        if (!rect) return;
        setTooltip({
          visible: true,
          x: event.clientX - rect.left,
          y: event.clientY - rect.top,
          countryName: item?.country.name || d.properties?.name || 'Невідомо',
          item,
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
      .on('mouseleave', function (_event, d) {
        const item = resolveItem(d);
        const isSelected = item && item.country.id === selectedCountryId;
        d3.select(this)
          .attr('stroke', isSelected ? '#0f172a' : '#cbd5e1')
          .attr('stroke-width', isSelected ? 1.6 : 0.5);
        setTooltip((prev) => ({ ...prev, visible: false }));
      })
      .on('click', (_event, d) => {
        const item = resolveItem(d);
        if (item) {
          onSelectCountry(selectedCountryId === item.country.id ? null : item.country.id);
        }
      });

    // Embedded SVG Legend (bottom-left inside SVG so it exports cleanly to PNG)
    const legendGroup = svg
      .append('g')
      .attr('transform', `translate(24, ${height - 56})`);

    legendGroup
      .append('rect')
      .attr('x', -10)
      .attr('y', -18)
      .attr('width', 278)
      .attr('height', 62)
      .attr('rx', 6)
      .attr('fill', 'rgba(255,255,255,0.92)')
      .attr('stroke', '#e2e8f0')
      .attr('stroke-width', 1);

    legendGroup
      .append('text')
      .attr('x', 0)
      .attr('y', -2)
      .attr('font-size', 11)
      .attr('font-weight', 600)
      .attr('fill', '#0f172a')
      .text(`Користувачів Інтернету на 100 осіб (${year})`);

    legendGroup
      .append('rect')
      .attr('x', 0)
      .attr('y', 6)
      .attr('width', 190)
      .attr('height', 10)
      .attr('rx', 2)
      .attr('fill', 'url(#map-legend-grad)')
      .attr('stroke', '#cbd5e1')
      .attr('stroke-width', 0.5);

    [0, 25, 50, 75, 100].forEach((val, idx) => {
      legendGroup
        .append('text')
        .attr('x', (idx / 4) * 190)
        .attr('y', 30)
        .attr('text-anchor', idx === 0 ? 'start' : idx === 4 ? 'end' : 'middle')
        .attr('font-size', 10)
        .attr('fill', '#475569')
        .attr('class', 'mono-label')
        .text(`${val}%`);
    });

    // No-data swatch
    legendGroup
      .append('rect')
      .attr('x', 206)
      .attr('y', 6)
      .attr('width', 14)
      .attr('height', 10)
      .attr('rx', 2)
      .attr('fill', '#f1f5f9')
      .attr('stroke', '#cbd5e1');

    legendGroup
      .append('text')
      .attr('x', 224)
      .attr('y', 15)
      .attr('font-size', 10)
      .attr('fill', '#64748b')
      .text('н/д');

    const zoom = d3
      .zoom<SVGSVGElement, unknown>()
      .scaleExtent([1, 7])
      .on('zoom', (event) => {
        mapGroup.attr('transform', event.transform.toString());
        setZoomLevel(Number(event.transform.k.toFixed(1)));
      });

    svg.call(zoom);
    zoomBehaviorRef.current = zoom;
  }, [
    geoFeatures,
    lookupByNumId,
    selectedRegion,
    selectedIncome,
    selectedCountryId,
    year,
    onSelectCountry,
    svgRef,
  ]);

  const handleResetZoom = () => {
    if (svgRef.current && zoomBehaviorRef.current) {
      d3.select(svgRef.current)
        .transition()
        .duration(350)
        .call(zoomBehaviorRef.current.transform, d3.zoomIdentity);
    }
  };

  const handleExport = () => {
    exportSvgToPng(svgRef.current, `var8_1_internet_map_${year}.png`, {
      title: `Глобальна карта проникнення Інтернету (${year} рік)`,
      subtitle: `Індикатор World Bank: IT.NET.USER.ZS (Internet users per 100 people) · Фільтр регіону: ${
        selectedRegion === 'ALL' ? 'Усі регіони' : translateRegion(selectedRegion)
      }`,
    });
  };

  return (
    <section
      id="geo-map"
      className="bg-white border border-slate-200 rounded-xl p-6"
    >
      <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-4 pb-5 border-b border-slate-200">
        <div className="space-y-1 max-w-3xl">
          <div className="flex items-center gap-2 text-xs text-slate-500">
            <Globe className="w-3.5 h-3.5 text-blue-600" />
            <span>Візуалізація 01</span>
            <span aria-hidden="true">·</span>
            <span>D3 GeoNaturalEarth1 + TopoJSON</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">IT.NET.USER.ZS</span>
          </div>
          <h2 className="text-xl font-bold text-slate-900 tracking-tight">
            Карта проникнення Інтернету у світі ({year})
          </h2>
          <p className="text-sm text-slate-600 leading-relaxed">
            Хороплетна геовізуалізація відображає частку населення, що користується Інтернетом (осіб на 100 жителів).
            Прокручуйте коліщатко для масштабування або клацніть на країну для перегляду динаміки за 2000–2024 роки.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {zoomLevel > 1 && (
            <button
              type="button"
              onClick={handleResetZoom}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Скинути ({zoomLevel}x)</span>
            </button>
          )}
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

      <div ref={containerRef} className="relative mt-5 w-full overflow-hidden rounded-lg border border-slate-100 bg-slate-50/50">
        <svg
          ref={svgRef}
          viewBox="0 0 1040 500"
          className="w-full h-auto block select-none"
          aria-label="Карта проникнення Інтернету"
        />

        {tooltip.visible && (
          <div
            className="pointer-events-none absolute z-20 w-64 rounded-lg bg-slate-900/95 text-white p-3 shadow-lg text-xs"
            style={{
              left: Math.min(tooltip.x + 14, (containerRef.current?.clientWidth || 800) - 270),
              top: Math.max(12, tooltip.y - 16),
            }}
          >
            <div className="font-semibold text-sm text-white mb-1">{tooltip.countryName}</div>
            {tooltip.item ? (
              <div className="space-y-1 text-slate-300">
                <div className="text-[11px] text-slate-400">
                  {translateRegion(tooltip.item.country.region)} · {translateIncome(tooltip.item.country.incomeId)}
                </div>
                <div className="pt-1 border-t border-slate-700/80 flex justify-between">
                  <span>Інтернет ({year}):</span>
                  <span className="font-mono tabular-nums font-semibold text-sky-300">
                    {tooltip.item.net !== null ? `${tooltip.item.net.toFixed(1)}%` : 'н/д'}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span>Мобільний зв'язок:</span>
                  <span className="font-mono tabular-nums">
                    {tooltip.item.mob !== null ? `${tooltip.item.mob.toFixed(1)} / 100` : 'н/д'}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span>ВВП на душу:</span>
                  <span className="font-mono tabular-nums">
                    {tooltip.item.gdp !== null ? `$${Math.round(tooltip.item.gdp).toLocaleString('en-US')}` : 'н/д'}
                  </span>
                </div>
              </div>
            ) : (
              <div className="text-slate-400">Дані World Bank відсутні</div>
            )}
          </div>
        )}
      </div>

      {selectedCountryItem && (
        <div className="mt-4 pt-4 border-t border-slate-200 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-xs text-slate-500">
              <span>Обрана країна</span>
              <span aria-hidden="true">·</span>
              <span>{translateRegion(selectedCountryItem.country.region)}</span>
              <span aria-hidden="true">·</span>
              <span>{translateIncome(selectedCountryItem.country.incomeId)}</span>
            </div>
            <div className="flex items-baseline gap-4">
              <h3 className="text-base font-bold text-slate-900">
                {selectedCountryItem.country.name} ({selectedCountryItem.country.id})
              </h3>
              <span className="text-sm font-mono tabular-nums text-blue-700 font-semibold">
                {selectedCountryItem.net !== null
                  ? `${selectedCountryItem.net.toFixed(1)} користувачів / 100 осіб (${year})`
                  : `Немає даних за ${year}`}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-4">
            <CountrySparkline series={selectedCountrySeries} activeYear={year} />
            <button
              type="button"
              onClick={() => onSelectCountry(null)}
              className="text-xs text-slate-500 hover:text-slate-900 underline underline-offset-2 cursor-pointer whitespace-nowrap"
            >
              Очистити вибір
            </button>
          </div>
        </div>
      )}
    </section>
  );
};

const CountrySparkline: React.FC<{ series: YearRecord[]; activeYear: number }> = ({
  series,
  activeYear,
}) => {
  if (series.length < 2) return null;
  const w = 220;
  const h = 44;
  const pad = 6;
  const x = d3
    .scaleLinear()
    .domain(d3.extent(series, (d) => d.y) as [number, number])
    .range([pad, w - pad]);
  const y = d3.scaleLinear().domain([0, 100]).range([h - pad, pad]);
  const line = d3
    .line<YearRecord>()
    .x((d) => x(d.y))
    .y((d) => y(d.net ?? 0));

  const activePoint = series.find((d) => d.y === activeYear);

  return (
    <div className="flex items-center gap-2">
      <svg width={w} height={h} className="overflow-visible">
        <path
          d={line(series) || ''}
          fill="none"
          stroke="#2563eb"
          strokeWidth={1.75}
        />
        {activePoint && (
          <circle
            cx={x(activePoint.y)}
            cy={y(activePoint.net ?? 0)}
            r={3.5}
            fill="#0f172a"
            stroke="#ffffff"
            strokeWidth={1.5}
          />
        )}
      </svg>
      <span className="text-[11px] font-mono tabular-nums text-slate-500 whitespace-nowrap">
        2000–2024
      </span>
    </div>
  );
};
