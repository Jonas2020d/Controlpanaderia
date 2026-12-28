import React, { useMemo } from 'react';
import {
  CheckCircle2,
  Flame,
  MessageCircle,
  Scale,
  Send,
  ShoppingBag,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useBakery } from '../../context/BakeryContext';
import { NavSection } from '../../types';
import {
  buildFiadoReminderMessage,
  formatDateES,
  formatShortDateES,
  getDateDaysAgoISO,
  getTodayISO,
  getWhatsAppUrl,
} from '../../utils/format';

interface DashboardViewProps {
  onNavigate: (section: NavSection) => void;
  onOpenRateModal?: () => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  onNavigate,
}) => {
  const { state, getPackSize, formatDualMoney, markCreditPaid } = useBakery();
  const today = getTodayISO();

  const metrics = useMemo(() => {
    const todaySales = state.sales.filter(
      (s) => s.date === today && s.status === 'completada'
    );
    const totalSales = todaySales.reduce((acc, s) => acc + s.total, 0);
    const cashSales = todaySales
      .filter((s) => s.paymentMethod === 'efectivo')
      .reduce((acc, s) => acc + s.total, 0);
    const mobileSales = todaySales
      .filter((s) => s.paymentMethod === 'pago_movil')
      .reduce((acc, s) => acc + s.total, 0);
    const fiadoSales = todaySales
      .filter((s) => s.paymentMethod === 'fiado')
      .reduce((acc, s) => acc + s.total, 0);
    const posSales = todaySales
      .filter((s) => s.paymentMethod === 'punto')
      .reduce((acc, s) => acc + s.total, 0);

    const todayBatches = state.batches.filter((b) => b.date === today);
    const totalProduced = todayBatches.reduce((acc, b) => acc + b.quantityProduced, 0);
    const totalProducedPacks = todayBatches.reduce((acc, b) => {
      const prod = state.products.find((p) => p.id === b.productId);
      const ps = prod ? getPackSize(prod) : 1;
      return acc + b.quantityProduced / ps;
    }, 0);

    const pendingCredits = (state.credits || []).filter((c) => c.status === 'pendiente');

    const ledgerEntries = state.ledgerEntries || [];
    const balanceSaldo = ledgerEntries.reduce(
      (acc, e) => (e.type === 'debe' ? acc + e.amountUsd : acc - e.amountUsd),
      0
    );

    const last7Days = Array.from({ length: 7 }, (_, i) => {
      const dateStr = getDateDaysAgoISO(6 - i);
      const daySales = state.sales.filter(
        (s) => s.date === dateStr && s.status === 'completada'
      );
      let packsSold = 0;
      let unitsSold = 0;
      for (const s of daySales) {
        for (const item of s.items) {
          packsSold += item.quantity;
          const prod = state.products.find((p) => p.id === item.productId);
          const ps = prod ? getPackSize(prod) : 1;
          unitsSold += item.quantity * ps;
        }
      }
      return {
        date: dateStr,
        label: i === 6 ? 'Hoy' : formatShortDateES(dateStr),
        packsSold,
        unitsSold,
      };
    });

    const todayProductCounts = new Map<
      string,
      { productId: string; name: string; packs: number; units: number; revenue: number }
    >();
    let totalPacksToday = 0;
    for (const s of todaySales) {
      for (const item of s.items) {
        const prod = state.products.find((p) => p.id === item.productId);
        const ps = prod ? getPackSize(prod) : 1;
        totalPacksToday += item.quantity;
        const cur = todayProductCounts.get(item.productId) || {
          productId: item.productId,
          name: item.productName,
          packs: 0,
          units: 0,
          revenue: 0,
        };
        cur.packs += item.quantity;
        cur.units += item.quantity * ps;
        cur.revenue += item.subtotal;
        todayProductCounts.set(item.productId, cur);
      }
    }
    const soldByTypeToday = Array.from(todayProductCounts.values()).sort(
      (a, b) => b.packs - a.packs
    );

    return {
      todaySalesCount: todaySales.length,
      totalSales,
      totalPacksToday,
      cashSales,
      mobileSales,
      fiadoSales,
      posSales,
      totalProduced,
      totalProducedPacks,
      pendingCredits,
      balanceSaldo,
      last7Days,
      soldByTypeToday,
    };
  }, [
    getPackSize,
    state.batches,
    state.credits,
    state.ledgerEntries,
    state.products,
    state.sales,
    today,
  ]);

  const dualSales = formatDualMoney(metrics.totalSales);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <p className="text-xs text-stone-500">{formatDateES(today)}</p>
          <h2 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-stone-900 mt-0.5">
            Resumen del día
          </h2>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => onNavigate('production')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-stone-800 bg-white border border-[#E6E4DF] rounded-lg hover:bg-stone-50"
          >
            <Flame className="h-3.5 w-3.5 text-amber-700" />
            Registrar lote
          </button>
          <button
            type="button"
            onClick={() => onNavigate('pos')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-stone-900 rounded-lg hover:bg-stone-800"
          >
            <ShoppingBag className="h-3.5 w-3.5" />
            Ir a caja
          </button>
        </div>
      </div>

      {/* KPI Strip (3 cards: Ventas de hoy, Producción hoy, Saldo en balance) */}
      <section className="bg-white border border-[#E6E4DF] rounded-xl grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-[#E6E4DF]">
        <div className="p-4 sm:p-5">
          <p className="text-xs text-stone-500">Ventas de hoy</p>
          <p className="font-display text-2xl sm:text-3xl font-semibold text-stone-900 tabular-nums mt-1.5">
            {metrics.totalPacksToday}{' '}
            <span className="text-base font-normal text-stone-500">paq.</span>
          </p>
          <p className="text-xs font-mono text-stone-600 mt-1 tabular-nums">
            {dualSales.primary} · {metrics.todaySalesCount}{' '}
            {metrics.todaySalesCount === 1 ? 'venta' : 'ventas'}
          </p>
        </div>
        <div className="p-4 sm:p-5">
          <p className="text-xs text-stone-500">Producción hoy</p>
          <p className="font-display text-2xl sm:text-3xl font-semibold text-stone-900 tabular-nums mt-1.5">
            {Number.isInteger(metrics.totalProducedPacks)
              ? metrics.totalProducedPacks
              : metrics.totalProducedPacks.toFixed(1)}{' '}
            <span className="text-base font-normal text-stone-500">paq.</span>
          </p>
          <p className="text-xs text-stone-500 mt-1 tabular-nums">
            {metrics.totalProduced} und. producidas
          </p>
        </div>
        <div className="p-4 sm:p-5">
          <p className="text-xs text-stone-500">Saldo en balance</p>
          <p
            className={`font-display text-2xl sm:text-3xl font-semibold tabular-nums mt-1.5 ${
              metrics.balanceSaldo >= 0 ? 'text-emerald-700' : 'text-red-700'
            }`}
          >
            {formatDualMoney(metrics.balanceSaldo).primary}
          </p>
          <p className="text-xs text-stone-500 mt-1 tabular-nums">
            Fiados pendientes: {metrics.pendingCredits.length}
          </p>
        </div>
      </section>

      {/* Ventas de hoy: Paquetes por tipo + Dinero por método */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        <section className="lg:col-span-6 bg-white border border-[#E6E4DF] rounded-xl p-5 flex flex-col">
          <div className="flex items-center justify-between gap-2 mb-3">
            <h3 className="font-display text-base font-semibold text-stone-900">
              Paquetes vendidos hoy por tipo
            </h3>
            <span className="text-xs font-mono font-semibold text-stone-700 tabular-nums">
              {metrics.totalPacksToday} paq. total
            </span>
          </div>
          {metrics.soldByTypeToday.length === 0 ? (
            <div className="flex-1 flex items-center justify-center py-6 text-center">
              <p className="text-xs text-stone-500">
                Aún no se han vendido paquetes hoy.
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-[#F0EEE9]">
              {metrics.soldByTypeToday.map((item) => (
                <li
                  key={item.productId}
                  className="py-2.5 flex items-center justify-between gap-3 text-sm"
                >
                  <span className="font-medium text-stone-900 truncate">
                    {item.name}
                  </span>
                  <div className="text-right shrink-0 tabular-nums">
                    <span className="font-mono font-semibold text-stone-900">
                      {item.packs} paq.
                    </span>
                    {item.units !== item.packs && (
                      <span className="ml-1.5 text-xs text-stone-500">
                        ({item.units} panes)
                      </span>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="lg:col-span-6 bg-white border border-[#E6E4DF] rounded-xl p-5 flex flex-col">
          <div className="flex items-center justify-between gap-2 mb-3">
            <h3 className="font-display text-base font-semibold text-stone-900">
              Dinero de hoy por método
            </h3>
            <span className="text-xs font-mono font-semibold text-stone-700 tabular-nums">
              {dualSales.primary}
            </span>
          </div>
          <div className="grid grid-cols-2 gap-3 flex-1">
            <div className="rounded-lg bg-stone-50 border border-[#ECEAE4] p-3">
              <p className="text-xs text-stone-500">Efectivo</p>
              <p className="font-mono text-base font-semibold text-stone-900 tabular-nums mt-1">
                {formatDualMoney(metrics.cashSales).primary}
              </p>
              {formatDualMoney(metrics.cashSales).secondary && (
                <p className="font-mono text-[11px] text-stone-500 tabular-nums">
                  {formatDualMoney(metrics.cashSales).secondary}
                </p>
              )}
            </div>
            <div className="rounded-lg bg-stone-50 border border-[#ECEAE4] p-3">
              <p className="text-xs text-stone-500">Pago móvil</p>
              <p className="font-mono text-base font-semibold text-stone-900 tabular-nums mt-1">
                {formatDualMoney(metrics.mobileSales).primary}
              </p>
              {formatDualMoney(metrics.mobileSales).secondary && (
                <p className="font-mono text-[11px] text-stone-500 tabular-nums">
                  {formatDualMoney(metrics.mobileSales).secondary}
                </p>
              )}
            </div>
            <div className="rounded-lg bg-amber-50/70 border border-amber-200/80 p-3">
              <p className="text-xs text-amber-900">Fiado</p>
              <p className="font-mono text-base font-semibold text-amber-900 tabular-nums mt-1">
                {formatDualMoney(metrics.fiadoSales).primary}
              </p>
              {formatDualMoney(metrics.fiadoSales).secondary && (
                <p className="font-mono text-[11px] text-amber-700 tabular-nums">
                  {formatDualMoney(metrics.fiadoSales).secondary}
                </p>
              )}
            </div>
            <div className="rounded-lg bg-stone-50 border border-[#ECEAE4] p-3">
              <p className="text-xs text-stone-500">Punto</p>
              <p className="font-mono text-base font-semibold text-stone-900 tabular-nums mt-1">
                {formatDualMoney(metrics.posSales).primary}
              </p>
              {formatDualMoney(metrics.posSales).secondary && (
                <p className="font-mono text-[11px] text-stone-500 tabular-nums">
                  {formatDualMoney(metrics.posSales).secondary}
                </p>
              )}
            </div>
          </div>
        </section>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        <section className="lg:col-span-8 bg-white border border-[#E6E4DF] rounded-xl p-5 flex flex-col">
          <div className="flex items-center justify-between gap-2 mb-4">
            <h3 className="font-display text-base font-semibold text-stone-900">
              Panes vendidos en los últimos 7 días
            </h3>
            <span className="text-xs text-stone-500">Cantidad (paq.)</span>
          </div>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={metrics.last7Days} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#ECEAE4" vertical={false} />
                <XAxis dataKey="label" axisLine={false} tickLine={false} tick={{ fill: '#78716C', fontSize: 12 }} />
                <YAxis
                  allowDecimals={false}
                  axisLine={false}
                  tickLine={false}
                  tick={{ fill: '#78716C', fontSize: 11 }}
                  tickFormatter={(v) => `${Math.round(v)}`}
                />
                <Tooltip
                  formatter={(value: unknown, _name: unknown, props: { payload?: { unitsSold?: number } }) => {
                    const packs = Number(value) || 0;
                    const units = props?.payload?.unitsSold ?? packs;
                    const label =
                      units !== packs
                        ? `${packs} paq. (${units} panes)`
                        : `${packs} ${packs === 1 ? 'pan' : 'panes'}`;
                    return [label, 'Vendidos'];
                  }}
                />
                <Bar dataKey="packsSold" fill="#B45309" radius={[6, 6, 0, 0]} maxBarSize={44} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section className="lg:col-span-4 bg-white border border-[#E6E4DF] rounded-xl p-5 flex flex-col">
          <div className="flex items-center justify-between gap-2 mb-3">
            <h3 className="font-display text-base font-semibold text-stone-900">
              Pan fiado pendiente
            </h3>
            <button
              type="button"
              onClick={() => onNavigate('balance')}
              className="inline-flex items-center gap-1 text-xs font-medium text-amber-800 hover:text-amber-900"
            >
              <Scale className="h-3.5 w-3.5" />
              Ir a Balance
            </button>
          </div>

          {metrics.pendingCredits.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center text-center py-8">
              <p className="text-sm font-medium text-stone-800">Sin fiados pendientes</p>
              <p className="text-xs text-stone-500 mt-1">
                Todos los clientes están al día.
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-[#ECEAE4] flex-1">
              {metrics.pendingCredits.slice(0, 6).map((credit) => {
                const dualCredit = formatDualMoney(credit.amountUsd);
                const itemLines =
                  credit.items && credit.items.length > 0
                    ? credit.items.map(
                        (it) =>
                          `${it.quantity > 0 ? `${it.quantity}× ` : ''}${it.name}: ${
                            formatDualMoney(it.amountUsd).primary
                          }`
                      )
                    : undefined;
                return (
                <li key={credit.id} className="py-3 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <p className="text-sm font-medium text-stone-900 truncate">
                        {credit.customerName}
                      </p>
                      {(() => {
                        const waUrl = getWhatsAppUrl(credit.customerPhone);
                        const chargeUrl = getWhatsAppUrl(
                          credit.customerPhone,
                          buildFiadoReminderMessage({
                            customerName: credit.customerName,
                            breadSummary: credit.breadSummary,
                            itemLines,
                            amountPrimary: dualCredit.primary,
                            amountSecondary: dualCredit.secondary,
                          })
                        );
                        return waUrl && credit.customerPhone ? (
                          <span className="inline-flex items-center gap-1.5 flex-wrap">
                            <a
                              href={waUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 font-mono text-[11px] text-emerald-700 hover:text-emerald-900 underline decoration-emerald-400/70 underline-offset-2"
                              title="Abrir WhatsApp"
                            >
                              <MessageCircle className="h-3 w-3 shrink-0" />
                              {credit.customerPhone}
                            </a>
                            {chargeUrl && (
                              <a
                                href={chargeUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-[10px] font-semibold text-emerald-800 hover:bg-emerald-100"
                                title="Enviar cobro automático por WhatsApp"
                              >
                                <Send className="h-2.5 w-2.5 shrink-0" />
                                Cobrar
                              </a>
                            )}
                          </span>
                        ) : null;
                      })()}
                    </div>
                    <p className="text-xs font-mono font-semibold text-amber-800 mt-0.5 tabular-nums">
                      Total: {dualCredit.primary}
                    </p>
                    {itemLines ? (
                      <p className="text-[11px] text-stone-600 mt-0.5 tabular-nums">
                        {itemLines.join(' · ')}
                      </p>
                    ) : (
                      <p className="text-[11px] text-stone-600 mt-0.5 truncate">
                        {credit.breadSummary}
                      </p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => markCreditPaid(credit.id, 'efectivo')}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 rounded-md whitespace-nowrap"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Pagado
                  </button>
                </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
};
