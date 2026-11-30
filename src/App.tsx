import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Download,
  Pause,
  Play,
  SlidersHorizontal,
} from 'lucide-react';
import {
  CountryMeta,
  EnrichedCountryYear,
  INCOME_LABELS_UK,
  WorldBankDataset,
  YearRecord,
  translateRegion,
} from './types/worldbank';
import { ChoroplethMap } from './components/ChoroplethMap';
import { DigitalTreemap } from './components/DigitalTreemap';
import { RadialIncomeGraph } from './components/RadialIncomeGraph';
import { DataExplorerTable } from './components/DataExplorerTable';
import { ControlQuestionsPanel } from './components/ControlQuestionsPanel';
import { exportSvgToPng } from './utils/exportPng';

type ActiveSection = 'visualizations' | 'data' | 'questions';

const QUICK_YEARS = [2000, 2008, 2015, 2020, 2023, 2024];

export default function App() {
  const [dataset, setDataset] = useState<WorldBankDataset | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [year, setYear] = useState<number>(2022);
  const [isPlaying, setIsPlaying] = useState(false);
  const [selectedRegion, setSelectedRegion] = useState<string>('ALL');
  const [selectedIncome, setSelectedIncome] = useState<string>('ALL');
  const [selectedCountryId, setSelectedCountryId] = useState<string | null>('UKR');
  const [activeTab, setActiveTab] = useState<ActiveSection>('visualizations');
  const [isExportingAll, setIsExportingAll] = useState(false);

  const mapSvgRef = useRef<SVGSVGElement | null>(null);
  const treemapSvgRef = useRef<SVGSVGElement | null>(null);
  const radialSvgRef = useRef<SVGSVGElement | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch('/data/wb-internet-data.json')
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json();
      })
      .then((json: WorldBankDataset) => {
        if (!cancelled) {
          setDataset(json);
          setLoading(false);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Помилка завантаження даних');
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, []);

  // Timeline playback animation
  useEffect(() => {
    if (!isPlaying) return;
    const timer = window.setInterval(() => {
      setYear((prev) => (prev >= 2024 ? 2000 : prev + 1));
    }, 850);
    return () => window.clearInterval(timer);
  }, [isPlaying]);

  const countryMap = useMemo(() => {
    const map = new Map<string, CountryMeta>();
    if (!dataset) return map;
    for (const c of dataset.countries) {
      map.set(c.id, c);
    }
    return map;
  }, [dataset]);

  const recordsByYear = useMemo(() => {
    const map = new Map<number, Map<string, YearRecord>>();
    if (!dataset) return map;
    for (const r of dataset.records) {
      if (!map.has(r.y)) map.set(r.y, new Map());
      map.get(r.y)!.set(r.c, r);
    }
    return map;
  }, [dataset]);

  const regionsList = useMemo(() => {
    if (!dataset) return [];
    const set = new Set(dataset.countries.map((c) => c.region));
    return Array.from(set).sort();
  }, [dataset]);

  const enrichedYearData = useMemo<EnrichedCountryYear[]>(() => {
    if (!dataset) return [];
    const yrMap = recordsByYear.get(year) ?? new Map<string, YearRecord>();
    const list: EnrichedCountryYear[] = [];
    for (const country of dataset.countries) {
      const rec = yrMap.get(country.id);
      const net = rec?.net ?? null;
      const mob = rec?.mob ?? null;
      const bb = rec?.bb ?? null;
      const gdp = rec?.gdp ?? null;
      const pop = rec?.pop ?? null;
      list.push({
        country,
        year,
        net,
        mob,
        bb,
        gdp,
        pop,
        internetUsersEst: net !== null && pop !== null ? (pop * net) / 100 : null,
        mobileSubsEst: mob !== null && pop !== null ? (pop * mob) / 100 : null,
        broadbandSubsEst: bb !== null && pop !== null ? (pop * bb) / 100 : null,
      });
    }
    return list;
  }, [dataset, recordsByYear, year]);

  const kpis = useMemo(() => {
    const filtered = enrichedYearData.filter((d) => {
      if (selectedRegion !== 'ALL' && d.country.region !== selectedRegion) return false;
      if (selectedIncome !== 'ALL' && d.country.incomeId !== selectedIncome) return false;
      return true;
    });

    const withNet = filtered.filter((d) => d.net !== null);
    const avgNet =
      withNet.length > 0
        ? withNet.reduce((sum, d) => sum + (d.net ?? 0), 0) / withNet.length
        : 0;

    const totalInternetUsers = filtered.reduce(
      (sum, d) => sum + (d.internetUsersEst ?? 0),
      0
    );

    const topCountry = withNet.reduce<EnrichedCountryYear | null>((best, cur) => {
      if (!best || (cur.net ?? 0) > (best.net ?? 0)) return cur;
      return best;
    }, null);

    return {
      countriesWithData: withNet.length,
      avgNet,
      totalInternetUsers,
      topCountry,
    };
  }, [enrichedYearData, selectedRegion, selectedIncome]);

  const handleExportAllPng = async () => {
    if (activeTab !== 'visualizations') {
      setActiveTab('visualizations');
      await new Promise((r) => setTimeout(r, 150));
    }
    setIsExportingAll(true);
    try {
      await exportSvgToPng(mapSvgRef.current, `var8_1_internet_map_${year}.png`, {
        title: `Глобальна карта проникнення Інтернету (${year} рік)`,
        subtitle: `World Bank Open Data · IT.NET.USER.ZS`,
      });
      await new Promise((r) => setTimeout(r, 250));
      await exportSvgToPng(treemapSvgRef.current, `var8_2_digital_treemap_${year}.png`, {
        title: `Treemap: Розподіл цифрових технологій серед регіонів (${year})`,
        subtitle: `World Bank Open Data · IT.NET.USER.ZS / SP.POP.TOTL`,
      });
      await new Promise((r) => setTimeout(r, 250));
      await exportSvgToPng(radialSvgRef.current, `var8_3_radial_income_graph_${year}.png`, {
        title: `Радіальний граф: Проникнення Інтернету vs Рівень доходу (${year})`,
        subtitle: `World Bank Open Data · IT.NET.USER.ZS & NY.GDP.PCAP.CD`,
      });
    } finally {
      setIsExportingAll(false);
    }
  };

  const scrollToViz = (id: string) => {
    if (activeTab !== 'visualizations') {
      setActiveTab('visualizations');
      setTimeout(() => {
        document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 60);
    } else {
      document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      {/* Top Bar Contract: 3 zones separated by gap-8 */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-slate-200">
        <div className="max-w-[1400px] mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <a
            href="#top"
            onClick={(e) => {
              e.preventDefault();
              setActiveTab('visualizations');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            className="text-lg font-extrabold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
          >
            Digital Divide Lab 6
          </a>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600">
            <button
              type="button"
              onClick={() => scrollToViz('geo-map')}
              className="hover:text-slate-900 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Геокарта
            </button>
            <button
              type="button"
              onClick={() => scrollToViz('treemap-section')}
              className="hover:text-slate-900 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Treemap
            </button>
            <button
              type="button"
              onClick={() => scrollToViz('radial-graph')}
              className="hover:text-slate-900 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Радіальний граф
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('data')}
              className={`hover:text-slate-900 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === 'data' ? 'text-blue-700 font-semibold' : ''
              }`}
            >
              Таблиця даних
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('questions')}
              className={`hover:text-slate-900 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === 'questions' ? 'text-blue-700 font-semibold' : ''
              }`}
            >
              Контрольні питання
            </button>
          </nav>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={handleExportAllPng}
              disabled={loading || !!error || isExportingAll}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{isExportingAll ? 'Експорт...' : 'Експорт усіх PNG'}</span>
            </button>
          </div>
        </div>
      </header>

      <main id="top" className="max-w-[1400px] mx-auto px-6 py-8 space-y-6">
        {/* Title & Lab Variant Framing */}
        <section className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-2">
          <div className="space-y-1.5 max-w-3xl">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
              <span>Лабораторна робота №6</span>
              <span aria-hidden="true">·</span>
              <span>Варіант 8</span>
              <span aria-hidden="true">·</span>
              <span>World Bank Open Data</span>
              {dataset && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">
                    {dataset.meta.observationsCount.toLocaleString('uk-UA')} спостережень (2000–2024)
                  </span>
                </>
              )}
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight text-balance">
              Глобальне проникнення Інтернету та цифрова нерівність
            </h1>
            <p className="text-sm text-slate-600 leading-relaxed">
              Інтерактивне дослідження індикатора <span className="font-mono text-slate-800">Internet users per 100 people</span> (IT.NET.USER.ZS)
              у поєднанні з геовізуалізацією, регіональним Treemap та радіальним графом залежності від рівня доходу.
            </p>
          </div>

          {/* Mobile / Workspace View Switcher */}
          <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg self-start shrink-0">
            <button
              type="button"
              onClick={() => setActiveTab('visualizations')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === 'visualizations'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Візуалізації (3)
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('data')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === 'data'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Таблиця даних
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('questions')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === 'questions'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Питання
            </button>
          </div>
        </section>

        {/* Global Interactive Year & Attribute Filter Toolbar */}
        <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-5">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            {/* Year Filtering */}
            <div className="flex-1 space-y-2">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-xs font-semibold text-slate-700">
                  <SlidersHorizontal className="w-3.5 h-3.5 text-blue-600" />
                  <span>Фільтрація за роком</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-xl font-extrabold font-mono tabular-nums text-blue-700">
                    {year}
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => setIsPlaying((p) => !p)}
                  aria-label={isPlaying ? 'Призупинити анімацію років' : 'Запустити анімацію років'}
                  className="inline-flex items-center justify-center w-9 h-9 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 transition-colors shrink-0 cursor-pointer"
                >
                  {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                </button>
                <input
                  type="range"
                  min={2000}
                  max={2024}
                  step={1}
                  value={year}
                  onChange={(e) => {
                    setIsPlaying(false);
                    setYear(Number(e.target.value));
                  }}
                  aria-label="Вибір року від 2000 до 2024"
                  className="w-full accent-blue-600 cursor-pointer"
                />
              </div>

              <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                {QUICK_YEARS.map((qy) => (
                  <button
                    key={qy}
                    type="button"
                    onClick={() => {
                      setIsPlaying(false);
                      setYear(qy);
                    }}
                    className={`px-2.5 py-1 text-xs font-mono tabular-nums rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                      year === qy
                        ? 'bg-slate-900 text-white font-semibold'
                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200 hover:text-slate-900'
                    }`}
                  >
                    {qy}
                  </button>
                ))}
              </div>
            </div>

            {/* Region & Income Filters */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 lg:w-[480px] shrink-0">
              <label className="block space-y-1">
                <span className="text-xs font-medium text-slate-600">Регіон World Bank</span>
                <select
                  value={selectedRegion}
                  onChange={(e) => setSelectedRegion(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-blue-600 cursor-pointer"
                >
                  <option value="ALL">Усі регіони світу</option>
                  {regionsList.map((r) => (
                    <option key={r} value={r}>
                      {translateRegion(r)}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block space-y-1">
                <span className="text-xs font-medium text-slate-600">Група доходу</span>
                <select
                  value={selectedIncome}
                  onChange={(e) => setSelectedIncome(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-blue-600 cursor-pointer"
                >
                  <option value="ALL">Усі рівні доходу</option>
                  <option value="HIC">{INCOME_LABELS_UK.HIC}</option>
                  <option value="UMC">{INCOME_LABELS_UK.UMC}</option>
                  <option value="LMC">{INCOME_LABELS_UK.LMC}</option>
                  <option value="LIC">{INCOME_LABELS_UK.LIC}</option>
                </select>
              </label>
            </div>
          </div>

          {/* 4-Column KPI Summary Strip (no nested cards, clean hairline dividers) */}
          <div className="pt-4 border-t border-slate-200 grid grid-cols-2 lg:grid-cols-4 gap-6">
            <div>
              <div className="text-xs text-slate-500">Середнє проникнення ({year})</div>
              <div className="mt-1 text-2xl font-bold font-mono tabular-nums text-slate-900">
                {kpis.avgNet.toFixed(1)}%
              </div>
              <div className="text-[11px] text-slate-500 font-mono tabular-nums">
                по {kpis.countriesWithData} країнах
              </div>
            </div>

            <div>
              <div className="text-xs text-slate-500">Оцінка користувачів Інтернету</div>
              <div className="mt-1 text-2xl font-bold font-mono tabular-nums text-slate-900">
                {kpis.totalInternetUsers >= 1e9
                  ? `${(kpis.totalInternetUsers / 1e9).toFixed(2)} млрд`
                  : `${(kpis.totalInternetUsers / 1e6).toFixed(1)} млн`}
              </div>
              <div className="text-[11px] text-slate-500">сумарно у вибірці</div>
            </div>

            <div>
              <div className="text-xs text-slate-500">Лідер вибірки ({year})</div>
              <div className="mt-1 text-lg font-bold text-slate-900 truncate">
                {kpis.topCountry ? kpis.topCountry.country.name : '—'}
              </div>
              <div className="text-[11px] text-blue-700 font-mono tabular-nums font-semibold">
                {kpis.topCountry?.net !== null && kpis.topCountry?.net !== undefined
                  ? `${kpis.topCountry.net.toFixed(1)} / 100 осіб`
                  : '—'}
              </div>
            </div>

            <div>
              <div className="text-xs text-slate-500">Обсяг датасету World Bank</div>
              <div className="mt-1 text-2xl font-bold font-mono tabular-nums text-slate-900">
                {dataset ? dataset.meta.observationsCount.toLocaleString('uk-UA') : '—'}
              </div>
              <div className="text-[11px] text-slate-500 font-mono tabular-nums">
                {dataset ? `${dataset.meta.countryCount} країн · 2000–2024` : 'Завантаження...'}
              </div>
            </div>
          </div>
        </section>

        {/* Loading / Error States */}
        {loading && (
          <div className="bg-white border border-slate-200 rounded-xl p-12 text-center space-y-2">
            <div className="text-sm font-semibold text-slate-900">
              Завантаження набору даних World Bank Open Data...
            </div>
            <div className="text-xs text-slate-500">
              Підготовка 24 889 спостережень для інтерактивної побудови D3.js графіків
            </div>
          </div>
        )}

        {error && (
          <div className="bg-white border border-red-200 rounded-xl p-8 text-center space-y-2">
            <div className="text-sm font-semibold text-red-700">
              Не вдалося завантажити дані: {error}
            </div>
            <div className="text-xs text-slate-600">
              Переконайтеся, що файл /data/wb-internet-data.json доступний.
            </div>
          </div>
        )}

        {/* Active View Content */}
        {!loading && !error && dataset && (
          <>
            {activeTab === 'visualizations' && (
              <div className="space-y-6">
                <ChoroplethMap
                  year={year}
                  data={enrichedYearData}
                  allRecords={dataset.records}
                  selectedRegion={selectedRegion}
                  selectedIncome={selectedIncome}
                  selectedCountryId={selectedCountryId}
                  onSelectCountry={setSelectedCountryId}
                  svgRefExternal={mapSvgRef}
                />

                <DigitalTreemap
                  year={year}
                  data={enrichedYearData}
                  selectedRegion={selectedRegion}
                  selectedIncome={selectedIncome}
                  onSelectCountry={(iso3) => {
                    setSelectedCountryId(iso3);
                    if (iso3 && countryMap.has(iso3)) {
                      document
                        .getElementById('geo-map')
                        ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                    }
                  }}
                  svgRefExternal={treemapSvgRef}
                />

                <RadialIncomeGraph
                  year={year}
                  data={enrichedYearData}
                  selectedRegion={selectedRegion}
                  selectedIncome={selectedIncome}
                  selectedCountryId={selectedCountryId}
                  onSelectCountry={setSelectedCountryId}
                  svgRefExternal={radialSvgRef}
                />
              </div>
            )}

            {activeTab === 'data' && (
              <DataExplorerTable
                year={year}
                data={enrichedYearData}
                totalObservations={dataset.meta.observationsCount}
                totalRows={dataset.meta.recordRows}
                selectedRegion={selectedRegion}
                selectedIncome={selectedIncome}
                onSelectCountry={(iso3) => {
                  setSelectedCountryId(iso3);
                  setActiveTab('visualizations');
                }}
              />
            )}

            {activeTab === 'questions' && <ControlQuestionsPanel />}
          </>
        )}
      </main>

      <footer className="max-w-[1400px] mx-auto px-6 py-8 border-t border-slate-200 mt-12 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-500">
        <div>
          Лабораторна робота №6 · Варіант 8 · Джерело даних: World Bank Open Data API v2 (IT.NET.USER.ZS, IT.CEL.SETS.P2, IT.NET.BBND.P2, NY.GDP.PCAP.CD, SP.POP.TOTL)
        </div>
        <div className="font-mono tabular-nums">2000–2024 · D3.js v7</div>
      </footer>
    </div>
  );
}
