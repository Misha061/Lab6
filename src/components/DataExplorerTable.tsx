import React, { useMemo, useState } from 'react';
import { ArrowUpDown, Download, Search } from 'lucide-react';
import {
  EnrichedCountryYear,
  INCOME_SHORT_UK,
  translateRegion,
} from '../types/worldbank';

interface DataExplorerTableProps {
  year: number;
  data: EnrichedCountryYear[];
  totalObservations: number;
  totalRows: number;
  selectedRegion: string;
  selectedIncome: string;
  onSelectCountry: (iso3: string) => void;
}

type SortKey = 'name' | 'net' | 'mob' | 'bb' | 'gdp' | 'pop';

export const DataExplorerTable: React.FC<DataExplorerTableProps> = ({
  year,
  data,
  totalObservations,
  totalRows,
  selectedRegion,
  selectedIncome,
  onSelectCountry,
}) => {
  const [search, setSearch] = useState('');
  const [sortKey, setSortKey] = useState<SortKey>('net');
  const [sortAsc, setSortAsc] = useState(false);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return data
      .filter((d) => {
        if (selectedRegion !== 'ALL' && d.country.region !== selectedRegion) return false;
        if (selectedIncome !== 'ALL' && d.country.incomeId !== selectedIncome) return false;
        if (
          q &&
          !d.country.name.toLowerCase().includes(q) &&
          !d.country.id.toLowerCase().includes(q)
        ) {
          return false;
        }
        return true;
      })
      .sort((a, b) => {
        const dir = sortAsc ? 1 : -1;
        if (sortKey === 'name') {
          return a.country.name.localeCompare(b.country.name) * dir;
        }
        const av = a[sortKey] ?? -Infinity;
        const bv = b[sortKey] ?? -Infinity;
        return (av - bv) * dir;
      });
  }, [data, selectedRegion, selectedIncome, search, sortKey, sortAsc]);

  const toggleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortAsc(!sortAsc);
    } else {
      setSortKey(key);
      setSortAsc(key === 'name');
    }
  };

  const handleDownloadCsv = () => {
    const header = [
      'ISO3',
      'Country',
      'Region',
      'IncomeGroup',
      'Year',
      'InternetUsersPer100',
      'MobilePer100',
      'BroadbandPer100',
      'GDPPerCapitaUSD',
      'Population',
    ];
    const rows = filtered.map((d) => [
      d.country.id,
      `"${d.country.name.replace(/"/g, '""')}"`,
      `"${d.country.region}"`,
      d.country.incomeId,
      d.year,
      d.net ?? '',
      d.mob ?? '',
      d.bb ?? '',
      d.gdp ?? '',
      d.pop ?? '',
    ]);
    const csv = [header.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `worldbank_internet_var8_${year}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  return (
    <section className="bg-white border border-slate-200 rounded-xl p-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-5 border-b border-slate-200">
        <div>
          <div className="text-xs text-slate-500 mb-1 font-mono tabular-nums">
            World Bank Open Data · {totalObservations.toLocaleString('uk-UA')} спостережень · {totalRows.toLocaleString('uk-UA')} рядків (2000–2024)
          </div>
          <h2 className="text-xl font-bold text-slate-900 tracking-tight">
            Таблиця індикаторів за {year} рік ({filtered.length} країн)
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Пошук країни або ISO..."
              className="pl-8 pr-3 py-1.5 text-xs border border-slate-200 rounded-lg bg-slate-50 text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-blue-600 focus:bg-white w-56"
            />
          </div>
          <button
            type="button"
            onClick={handleDownloadCsv}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Завантажити CSV</span>
          </button>
        </div>
      </div>

      <div className="mt-4 overflow-x-auto max-h-[560px] overflow-y-auto border border-slate-200 rounded-lg">
        <table className="w-full text-left border-collapse text-xs">
          <thead className="bg-slate-50 text-slate-600 sticky top-0 z-10 border-b border-slate-200">
            <tr className="h-10">
              <th className="px-3 font-semibold">
                <button
                  type="button"
                  onClick={() => toggleSort('name')}
                  className="inline-flex items-center gap-1 hover:text-slate-900 cursor-pointer"
                >
                  <span>Країна</span>
                  <ArrowUpDown className="w-3 h-3" />
                </button>
              </th>
              <th className="px-3 font-semibold">Регіон</th>
              <th className="px-3 font-semibold">Рівень доходу</th>
              <th className="px-3 font-semibold text-right">
                <button
                  type="button"
                  onClick={() => toggleSort('net')}
                  className="inline-flex items-center gap-1 hover:text-slate-900 cursor-pointer"
                >
                  <span>Інтернет / 100</span>
                  <ArrowUpDown className="w-3 h-3" />
                </button>
              </th>
              <th className="px-3 font-semibold text-right">
                <button
                  type="button"
                  onClick={() => toggleSort('bb')}
                  className="inline-flex items-center gap-1 hover:text-slate-900 cursor-pointer"
                >
                  <span>ШПД / 100</span>
                  <ArrowUpDown className="w-3 h-3" />
                </button>
              </th>
              <th className="px-3 font-semibold text-right">
                <button
                  type="button"
                  onClick={() => toggleSort('mob')}
                  className="inline-flex items-center gap-1 hover:text-slate-900 cursor-pointer"
                >
                  <span>Мобільний / 100</span>
                  <ArrowUpDown className="w-3 h-3" />
                </button>
              </th>
              <th className="px-3 font-semibold text-right">
                <button
                  type="button"
                  onClick={() => toggleSort('gdp')}
                  className="inline-flex items-center gap-1 hover:text-slate-900 cursor-pointer"
                >
                  <span>ВВП / душу ($)</span>
                  <ArrowUpDown className="w-3 h-3" />
                </button>
              </th>
              <th className="px-3 font-semibold text-right">
                <button
                  type="button"
                  onClick={() => toggleSort('pop')}
                  className="inline-flex items-center gap-1 hover:text-slate-900 cursor-pointer"
                >
                  <span>Населення</span>
                  <ArrowUpDown className="w-3 h-3" />
                </button>
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={8} className="px-4 py-10 text-center text-slate-500">
                  За вашим запитом країн не знайдено. Спробуйте змінити фільтри.
                </td>
              </tr>
            ) : (
              filtered.map((row) => (
                <tr
                  key={row.country.id}
                  onClick={() => onSelectCountry(row.country.id)}
                  className="h-10 hover:bg-slate-50 transition-colors cursor-pointer"
                >
                  <td className="px-3 font-medium text-slate-900 whitespace-nowrap">
                    {row.country.name}{' '}
                    <span className="text-slate-400 font-mono text-[11px]">{row.country.id}</span>
                  </td>
                  <td className="px-3 text-slate-600 whitespace-nowrap">
                    {translateRegion(row.country.region)}
                  </td>
                  <td className="px-3 text-slate-600 whitespace-nowrap">
                    {INCOME_SHORT_UK[row.country.incomeId] || row.country.income}
                  </td>
                  <td className="px-3 text-right font-mono tabular-nums font-semibold text-blue-700">
                    {row.net !== null ? `${row.net.toFixed(1)}%` : '—'}
                  </td>
                  <td className="px-3 text-right font-mono tabular-nums text-slate-700">
                    {row.bb !== null ? row.bb.toFixed(1) : '—'}
                  </td>
                  <td className="px-3 text-right font-mono tabular-nums text-slate-700">
                    {row.mob !== null ? row.mob.toFixed(1) : '—'}
                  </td>
                  <td className="px-3 text-right font-mono tabular-nums text-slate-900">
                    {row.gdp !== null ? `$${Math.round(row.gdp).toLocaleString('en-US')}` : '—'}
                  </td>
                  <td className="px-3 text-right font-mono tabular-nums text-slate-600">
                    {row.pop !== null ? `${(row.pop / 1e6).toFixed(2)}M` : '—'}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
};
