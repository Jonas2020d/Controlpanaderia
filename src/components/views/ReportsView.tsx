import React, { useMemo, useState } from 'react';
import { Download, Search, XCircle } from 'lucide-react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useBakery } from '../../context/BakeryContext';
import { PaymentMethod, Sale } from '../../types';
import {
  downloadCSV,
  formatDateES,
  formatMoney,
  formatShortDateES,
  formatTimeES,
  getDateDaysAgoISO,
  paymentMethodLabel,
} from '../../utils/format';
import { ConfirmDialog } from '../ConfirmModal';

type Period = 'semanal' | 'mensual';

export const ReportsView: React.FC = () => {
  const { state, voidSale, formatDualMoney } = useBakery();
  const sym = state.settings.currencySymbol;
  const bsSym = state.settings.secondarySymbol || 'Bs.';
  const rate = state.settings.exchangeRate || 60;

  const [period, setPeriod] = useState<Period>('semanal');
  const [methodFilter, setMethodFilter] = useState<'todos' | PaymentMethod>('todos');
  const [search, setSearch] = useState('');
  const [voidTarget, setVoidTarget] = useState<Sale | null>(null);

  const days = period === 'semanal' ? 7 : 30;
  const startDate = getDateDaysAgoISO(days - 1);

  const periodData = useMemo(() => {
    const validSales = state.sales.filter(
      (s) => s.status === 'completada' && s.date >= startDate
    );

    const totalRevenue = validSales.reduce((acc, s) => acc + s.total, 0);
    const totalCost = validSales.reduce((acc, s) => acc + s.totalCost, 0);
    const grossProfit = totalRevenue - totalCost;
    const profitMargin = totalRevenue > 0 ? (grossProfit / totalRevenue) * 100 : 0;
    const totalUnits = validSales.reduce(
      (acc, s) => acc + s.items.reduce((isum, i) => isum + i.quantity, 0),
      0
    );

    const byMethod = {
      efectivo: validSales
        .filter((s) => s.paymentMethod === 'efectivo')
        .reduce((acc, s) => acc + s.total, 0),
      pago_movil: validSales
        .filter((s) => s.paymentMethod === 'pago_movil')
        .reduce((acc, s) => acc + s.total, 0),
      punto: validSales
        .filter((s) => s.paymentMethod === 'punto')
        .reduce((acc, s) => acc + s.total, 0),
      fiado: validSales
        .filter((s) => s.paymentMethod === 'fiado')
        .reduce((acc, s) => acc + s.total, 0),
    };

    // Time series
    const series = Array.from({ length: days }, (_, idx) => {
      const dateStr = getDateDaysAgoISO(days - 1 - idx);
      const daySales = validSales.filter((s) => s.date === dateStr);
      const ventasUsd = daySales.reduce((a, b) => a + b.total, 0);
      const utilidadUsd = daySales.reduce((a, b) => a + (b.total - b.totalCost), 0);
      return {
        date: dateStr,
        label: period === 'semanal' ? formatShortDateES(dateStr) : dateStr.slice(5),
        ventas: Math.round(ventasUsd * rate * 100) / 100,
        utilidad: Math.round(utilidadUsd * rate * 100) / 100,
      };
    });

    // Top products
    const productMap = new Map<
      string,
      { name: string; qty: number; revenue: number; profit: number }
    >();
    for (const s of validSales) {
      for (const item of s.items) {
        const cur = productMap.get(item.productId) || {
          name: item.productName,
          qty: 0,
          revenue: 0,
          profit: 0,
        };
        cur.qty += item.quantity;
        cur.revenue += item.subtotal;
        cur.profit += (item.unitPrice - item.unitCost) * item.quantity;
        productMap.set(item.productId, cur);
      }
    }
    const topProducts = Array.from(productMap.values()).sort(
      (a, b) => b.revenue - a.revenue
    );

    return {
      salesCount: validSales.length,
      totalRevenue,
      totalCost,
      grossProfit,
      profitMargin,
      totalUnits,
      byMethod,
      series,
      topProducts,
    };
  }, [days, period, rate, startDate, state.sales]);

  const historySales = useMemo(() => {
    const q = search.trim().toLowerCase();
    return state.sales.filter((s) => {
      if (s.date < startDate) return false;
      if (methodFilter !== 'todos' && s.paymentMethod !== methodFilter) return false;
      if (q) {
        return (
          s.ticketNumber.toLowerCase().includes(q) ||
          (s.customerName || '').toLowerCase().includes(q) ||
          (s.reference || '').toLowerCase().includes(q) ||
          s.items.some((i) => i.productName.toLowerCase().includes(q))
        );
      }
      return true;
    });
  }, [methodFilter, search, startDate, state.sales]);

  function handleExportCSV() {
    const headers = [
      'Ticket',
      'Fecha',
      'Hora',
      'Productos',
      'Metodo',
      'Referencia',
      'Estado',
      `Total (${sym})`,
      `Total (${bsSym})`,
      'Precio base est.',
    ];
    const rows = historySales.map((s) => [
      s.ticketNumber,
      s.date,
      formatTimeES(s.createdAt),
      s.items.map((i) => `${i.quantity}x ${i.productName}`).join(' | '),
      paymentMethodLabel(s.paymentMethod),
      s.reference || '',
      s.status,
      s.total.toFixed(2),
      (s.total * rate).toFixed(2),
      s.totalCost.toFixed(2),
    ]);
    downloadCSV(`reporte-ventas-${period}.csv`, headers, rows);
  }

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <p className="text-xs text-stone-500">
            Resumen desde {formatDateES(startDate)} · {periodData.salesCount} ventas
          </p>
          <h2 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-stone-900 mt-0.5">
            Reportes
          </h2>
        </div>

        <div className="flex items-center gap-2">
          <div className="inline-flex items-center gap-1 p-1 bg-stone-200/60 rounded-lg">
            <button
              type="button"
              onClick={() => setPeriod('semanal')}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                period === 'semanal'
                  ? 'bg-white text-stone-900 shadow-sm'
                  : 'text-stone-600 hover:text-stone-900'
              }`}
            >
              Semanal
            </button>
            <button
              type="button"
              onClick={() => setPeriod('mensual')}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                period === 'mensual'
                  ? 'bg-white text-stone-900 shadow-sm'
                  : 'text-stone-600 hover:text-stone-900'
              }`}
            >
              Mensual
            </button>
          </div>

          <button
            type="button"
            onClick={handleExportCSV}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-stone-800 bg-white border border-[#E6E4DF] rounded-lg hover:bg-stone-50 whitespace-nowrap shrink-0"
          >
            <Download className="h-3.5 w-3.5" />
            Exportar CSV
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <section className="bg-white border border-[#E6E4DF] rounded-xl grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-[#E6E4DF]">
        <div className="p-4 sm:p-5 border-r lg:border-r-0 border-[#E6E4DF]">
          <p className="text-xs text-stone-500">Ingresos totales</p>
          <p className="font-display text-2xl sm:text-3xl font-semibold text-stone-900 tabular-nums mt-1">
            {formatDualMoney(periodData.totalRevenue).primary}
          </p>
          <p className="text-xs text-stone-500 mt-1 tabular-nums">
            {formatDualMoney(periodData.totalRevenue).secondary
              ? `${formatDualMoney(periodData.totalRevenue).secondary} · `
              : ''}
            {periodData.salesCount} tickets
          </p>
        </div>
        <div className="p-4 sm:p-5">
          <p className="text-xs text-stone-500">Utilidad bruta est.</p>
          <p className="font-display text-2xl sm:text-3xl font-semibold text-emerald-700 tabular-nums mt-1">
            {formatDualMoney(periodData.grossProfit).primary}
          </p>
          <p className="text-xs text-stone-500 mt-1 tabular-nums">
            {formatDualMoney(periodData.grossProfit).secondary
              ? `${formatDualMoney(periodData.grossProfit).secondary} · `
              : ''}
            Margen {periodData.profitMargin.toFixed(1)}%
          </p>
        </div>
        <div className="p-4 sm:p-5 border-r lg:border-r-0 border-[#E6E4DF]">
          <p className="text-xs text-stone-500">Precio base est.</p>
          <p className="font-display text-2xl sm:text-3xl font-semibold text-stone-900 tabular-nums mt-1">
            {formatDualMoney(periodData.totalCost).primary}
          </p>
          <p className="text-xs text-stone-500 mt-1 tabular-nums">
            {formatDualMoney(periodData.totalCost).secondary || 'Según precio base vigente'}
          </p>
        </div>
        <div className="p-4 sm:p-5">
          <p className="text-xs text-stone-500">Unidades vendidas</p>
          <p className="font-display text-2xl sm:text-3xl font-semibold text-stone-900 tabular-nums mt-1">
            {periodData.totalUnits}
          </p>
          <p className="text-xs text-stone-500 mt-1">
            En los últimos {days} días
          </p>
        </div>
      </section>

      {/* Chart + Top Products */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        <section className="lg:col-span-7 bg-white border border-[#E6E4DF] rounded-xl p-5 flex flex-col">
          <div className="mb-4">
            <h3 className="font-display text-base font-semibold text-stone-900">
              Ventas y utilidad ({period === 'semanal' ? '7 días' : '30 días'})
            </h3>
            <p className="text-xs text-stone-500 mt-0.5 tabular-nums">
              Efectivo {formatDualMoney(periodData.byMethod.efectivo).primary} · Pago móvil{' '}
              {formatDualMoney(periodData.byMethod.pago_movil).primary} · Punto{' '}
              {formatDualMoney(periodData.byMethod.punto).primary} · Fiado{' '}
              {formatDualMoney(periodData.byMethod.fiado).primary}
            </p>
          </div>

          <div className="h-64 w-full min-w-0">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart
                data={periodData.series}
                margin={{ top: 8, right: 8, left: -16, bottom: 0 }}
              >
                <defs>
                  <linearGradient id="ventasGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#B45309" stopOpacity={0.22} />
                    <stop offset="95%" stopColor="#B45309" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#ECEAE4" vertical={false} />
                <XAxis
                  dataKey="label"
                  axisLine={false}
                  tickLine={false}
                  tick={{ fill: '#78716C', fontSize: 11 }}
                  minTickGap={20}
                />
                <YAxis
                  axisLine={false}
                  tickLine={false}
                  tick={{ fill: '#78716C', fontSize: 11 }}
                  tickFormatter={(v) => `${bsSym}${Math.round(v)}`}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#FFFFFF',
                    border: '1px solid #E6E4DF',
                    borderRadius: '8px',
                    fontSize: '12px',
                  }}
                  formatter={(value: unknown, name: unknown) => {
                    const bs = Number(value) || 0;
                    return [
                      `${formatMoney(bs, bsSym)} (${formatMoney(bs / rate, sym)})`,
                      name === 'ventas' ? 'Ventas' : 'Utilidad est.',
                    ];
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="ventas"
                  stroke="#B45309"
                  strokeWidth={2}
                  fill="url(#ventasGrad)"
                />
                <Area
                  type="monotone"
                  dataKey="utilidad"
                  stroke="#15803D"
                  strokeWidth={1.75}
                  fillOpacity={0}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section className="lg:col-span-5 bg-white border border-[#E6E4DF] rounded-xl p-5">
          <h3 className="font-display text-base font-semibold text-stone-900 mb-3">
            Productos más vendidos
          </h3>
          {periodData.topProducts.length === 0 ? (
            <p className="text-sm text-stone-500 py-8 text-center">
              Sin ventas en este período.
            </p>
          ) : (
            <ul className="space-y-3">
              {periodData.topProducts.slice(0, 6).map((item, idx) => {
                const maxRev = periodData.topProducts[0]?.revenue || 1;
                const pct = Math.max(6, Math.round((item.revenue / maxRev) * 100));
                return (
                  <li key={item.name}>
                    <div className="flex items-baseline justify-between gap-2 text-sm">
                      <span className="font-medium text-stone-900 truncate">
                        {idx + 1}. {item.name}
                      </span>
                      <span className="text-xs text-stone-500 tabular-nums whitespace-nowrap shrink-0 text-right">
                        {item.qty} und ·{' '}
                        <span className="font-mono font-semibold text-stone-900">
                          {formatDualMoney(item.revenue).primary}
                        </span>
                        <span className="block text-[10px] font-mono text-stone-400">
                          {formatDualMoney(item.revenue).secondary}
                        </span>
                      </span>
                    </div>
                    <div className="mt-1.5 h-1.5 w-full bg-stone-100 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-stone-800 rounded-full"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>

      {/* Historial de ventas */}
      <section className="bg-white border border-[#E6E4DF] rounded-xl overflow-hidden">
        <div className="p-4 border-b border-[#E6E4DF] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <h3 className="font-display text-base font-semibold text-stone-900">
            Historial de ventas ({historySales.length})
          </h3>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 sm:flex-none sm:w-52">
              <Search className="h-3.5 w-3.5 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Ticket, pan, ref..."
                className="w-full pl-8 pr-3 py-1.5 text-xs sm:text-sm border border-[#E6E4DF] rounded-lg focus:border-amber-700 outline-none"
              />
            </div>

            <div className="inline-flex items-center gap-1 p-1 bg-stone-200/60 rounded-lg overflow-x-auto no-scrollbar">
              {([
                ['todos', 'Todos'],
                ['efectivo', 'Efectivo'],
                ['pago_movil', 'Pago móvil'],
                ['punto', 'Punto'],
                ['fiado', 'Fiado'],
              ] as const).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setMethodFilter(key)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md whitespace-nowrap shrink-0 ${
                    methodFilter === key
                      ? 'bg-white text-stone-900 shadow-sm'
                      : 'text-stone-600 hover:text-stone-900'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {historySales.length === 0 ? (
          <p className="py-10 text-center text-sm text-stone-500">
            No hay ventas que coincidan con los filtros seleccionados.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs text-stone-500 bg-stone-50/70 border-b border-[#E6E4DF]">
                  <th className="py-2.5 px-4 font-medium">Ticket</th>
                  <th className="py-2.5 px-3 font-medium">Fecha</th>
                  <th className="py-2.5 px-3 font-medium">Productos</th>
                  <th className="py-2.5 px-3 font-medium">Pago</th>
                  <th className="py-2.5 px-3 font-medium text-right">Total</th>
                  <th className="py-2.5 px-4 font-medium text-right">Estado</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F0EEE9]">
                {historySales.slice(0, 60).map((s) => (
                  <tr
                    key={s.id}
                    className={`hover:bg-stone-50/60 ${
                      s.status === 'anulada' ? 'opacity-55' : ''
                    }`}
                  >
                    <td className="py-2.5 px-4 font-mono text-xs font-medium text-stone-900 whitespace-nowrap">
                      {s.ticketNumber}
                    </td>
                    <td className="py-2.5 px-3 text-xs text-stone-500 tabular-nums whitespace-nowrap">
                      {formatDateES(s.date)} · {formatTimeES(s.createdAt)}
                    </td>
                    <td className="py-2.5 px-3 text-xs text-stone-700 max-w-[260px] truncate">
                      {s.items.map((i) => `${i.quantity}× ${i.productName}`).join(', ')}
                    </td>
                    <td className="py-2.5 px-3 text-xs text-stone-600 whitespace-nowrap">
                      {paymentMethodLabel(s.paymentMethod)}
                      {s.reference ? ` · ${s.reference}` : ''}
                    </td>
                    <td
                      className={`py-2.5 px-3 text-right font-mono font-semibold tabular-nums whitespace-nowrap ${
                        s.status === 'anulada'
                          ? 'line-through text-stone-400'
                          : 'text-stone-900'
                      }`}
                    >
                      <div>{formatDualMoney(s.total).primary}</div>
                      {formatDualMoney(s.total).secondary && (
                        <div className="text-[10px] font-normal text-stone-500">
                          {formatDualMoney(s.total).secondary}
                        </div>
                      )}
                    </td>
                    <td className="py-2.5 px-4 text-right whitespace-nowrap">
                      {s.status === 'anulada' ? (
                        <span className="text-xs text-red-700 font-medium">Anulada</span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setVoidTarget(s)}
                          className="inline-flex items-center gap-1 text-xs text-stone-500 hover:text-red-700"
                          title="Anular venta"
                        >
                          <XCircle className="h-3.5 w-3.5" />
                          Anular
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <ConfirmDialog
        open={Boolean(voidTarget)}
        title="Anular venta"
        description={
          voidTarget
            ? `¿Seguro que deseas anular el ticket ${voidTarget.ticketNumber} por ${
                formatDualMoney(voidTarget.total).primary
              } (${formatDualMoney(voidTarget.total).secondary})? Ya no sumará en reportes ni en caja.`
            : ''
        }
        confirmLabel="Sí, anular venta"
        onConfirm={() => {
          if (voidTarget) voidSale(voidTarget.id);
        }}
        onClose={() => setVoidTarget(null)}
      />
    </div>
  );
};
