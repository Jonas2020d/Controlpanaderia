import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  MessageCircle,
  Phone,
  Plus,
  Search,
  Send,
  Trash2,
  UserCheck,
} from 'lucide-react';
import { useBakery } from '../../context/BakeryContext';
import { CreditRecord } from '../../types';
import {
  buildFiadoReminderMessage,
  formatDateES,
  formatInputUsd,
  formatMoney,
  formatRateMoney,
  formatTimeES,
  getTodayISO,
  getWhatsAppUrl,
  paymentMethodLabel,
} from '../../utils/format';
import { ConfirmDialog, Modal } from '../ConfirmModal';

type CreditFilter = 'pendiente' | 'pagado' | 'todos';

export const BalanceView: React.FC = () => {
  const {
    state,
    formatDualMoney,
    addLedgerEntry,
    deleteLedgerEntry,
    addCreditRecord,
    markCreditPaid,
    deleteCreditRecord,
  } = useBakery();

  const sym = state.settings.currencySymbol || '$';
  const bsSym = state.settings.secondarySymbol || 'Bs.';
  const rate = Math.max(0.01, state.settings.exchangeRate || 940.77);
  const today = getTodayISO();

  // Ledger state & modal
  const [ledgerModalOpen, setLedgerModalOpen] = useState(false);
  const [entryType, setEntryType] = useState<'debe' | 'haber'>('haber');
  const [entryConcept, setEntryConcept] = useState('');
  const [entryDate, setEntryDate] = useState(today);
  const [entryBs, setEntryBs] = useState('');
  const [entryUsd, setEntryUsd] = useState('');
  const [entryLastEdited, setEntryLastEdited] = useState<'bs' | 'usd'>('bs');
  const [entryNotes, setEntryNotes] = useState('');
  const [ledgerSearch, setLedgerSearch] = useState('');
  const [deleteLedgerId, setDeleteLedgerId] = useState<string | null>(null);

  // Credits (Fiado) state & modals
  const [creditFilter, setCreditFilter] = useState<CreditFilter>('pendiente');
  const [creditSearch, setCreditSearch] = useState('');
  const [creditModalOpen, setCreditModalOpen] = useState(false);
  const [creditName, setCreditName] = useState('');
  const [creditPhone, setCreditPhone] = useState('');
  const [creditBread, setCreditBread] = useState('');
  const [creditBs, setCreditBs] = useState('');
  const [creditUsd, setCreditUsd] = useState('');
  const [creditLastEdited, setCreditLastEdited] = useState<'bs' | 'usd'>('bs');
  const [creditDate, setCreditDate] = useState(today);
  const [payTarget, setPayTarget] = useState<CreditRecord | null>(null);
  const [payMethod, setPayMethod] = useState<'efectivo' | 'pago_movil' | 'punto'>('efectivo');
  const [deleteCreditTarget, setDeleteCreditTarget] = useState<CreditRecord | null>(null);

  const ledgerEntries = useMemo(() => state.ledgerEntries || [], [state.ledgerEntries]);
  const credits = useMemo(() => state.credits || [], [state.credits]);

  // Compute running balance chronologically (oldest -> newest), then reverse for display (newest first)
  const ledgerWithBalance = useMemo(() => {
    const chrono = [...ledgerEntries].sort((a, b) => {
      const cmpDate = a.date.localeCompare(b.date);
      if (cmpDate !== 0) return cmpDate;
      return a.createdAt.localeCompare(b.createdAt);
    });
    let runningUsd = 0;
    let totalDebeUsd = 0;
    let totalHaberUsd = 0;
    const rows = chrono.map((entry) => {
      if (entry.type === 'debe') {
        runningUsd += entry.amountUsd;
        totalDebeUsd += entry.amountUsd;
      } else {
        runningUsd -= entry.amountUsd;
        totalHaberUsd += entry.amountUsd;
      }
      return {
        ...entry,
        runningSaldoUsd: runningUsd,
      };
    });
    return {
      rows: rows.reverse(),
      totalDebeUsd,
      totalHaberUsd,
      finalSaldoUsd: runningUsd,
    };
  }, [ledgerEntries]);

  const filteredLedgerRows = useMemo(() => {
    const q = ledgerSearch.trim().toLowerCase();
    if (!q) return ledgerWithBalance.rows;
    return ledgerWithBalance.rows.filter(
      (r) =>
        r.concept.toLowerCase().includes(q) ||
        r.date.includes(q) ||
        (r.notes || '').toLowerCase().includes(q)
    );
  }, [ledgerSearch, ledgerWithBalance.rows]);

  const creditStats = useMemo(() => {
    const pending = credits.filter((c) => c.status === 'pendiente');
    const paid = credits.filter((c) => c.status === 'pagado');
    const pendingTotalUsd = pending.reduce((acc, c) => acc + c.amountUsd, 0);
    return {
      pendingCount: pending.length,
      paidCount: paid.length,
      pendingTotalUsd,
    };
  }, [credits]);

  const filteredCredits = useMemo(() => {
    const q = creditSearch.trim().toLowerCase();
    return [...credits]
      .sort((a, b) => {
        if (a.status !== b.status) return a.status === 'pendiente' ? -1 : 1;
        return b.createdAt.localeCompare(a.createdAt);
      })
      .filter((c) => {
        if (creditFilter !== 'todos' && c.status !== creditFilter) return false;
        if (!q) return true;
        return (
          c.customerName.toLowerCase().includes(q) ||
          c.customerPhone.toLowerCase().includes(q) ||
          c.breadSummary.toLowerCase().includes(q)
        );
      });
  }, [creditFilter, creditSearch, credits]);

  // Linked Bs / USD handlers for Ledger Modal
  function handleEntryBsChange(val: string) {
    setEntryBs(val);
    setEntryLastEdited('bs');
    const num = parseFloat(val.replace(',', '.'));
    if (val.trim() === '') setEntryUsd('');
    else if (Number.isFinite(num) && num >= 0) setEntryUsd(formatInputUsd(num / rate, 2, 6));
  }
  function handleEntryUsdChange(val: string) {
    setEntryUsd(val);
    setEntryLastEdited('usd');
    const num = parseFloat(val.replace(',', '.'));
    if (val.trim() === '') setEntryBs('');
    else if (Number.isFinite(num) && num >= 0) setEntryBs((num * rate).toFixed(2));
  }

  function openLedgerModal(defaultType: 'debe' | 'haber') {
    setEntryType(defaultType);
    setEntryConcept('');
    setEntryDate(today);
    setEntryBs('');
    setEntryUsd('');
    setEntryLastEdited('bs');
    setEntryNotes('');
    setLedgerModalOpen(true);
  }

  function handleCreateLedgerEntry(e: React.FormEvent) {
    e.preventDefault();
    const bsNum = parseFloat(entryBs.replace(',', '.'));
    const usdNum = parseFloat(entryUsd.replace(',', '.'));
    const finalUsd =
      entryLastEdited === 'usd' && Number.isFinite(usdNum) && usdNum > 0
        ? usdNum
        : Number.isFinite(bsNum) && bsNum > 0
        ? bsNum / rate
        : Number.isFinite(usdNum) && usdNum > 0
        ? usdNum
        : 0;
    if (!entryConcept.trim() || finalUsd <= 0) return;
    addLedgerEntry({
      date: entryDate || today,
      concept: entryConcept,
      type: entryType,
      amountUsd: finalUsd,
      notes: entryNotes,
    });
    setLedgerModalOpen(false);
  }

  // Linked Bs / USD handlers for Credit Modal
  function handleCreditBsChange(val: string) {
    setCreditBs(val);
    setCreditLastEdited('bs');
    const num = parseFloat(val.replace(',', '.'));
    if (val.trim() === '') setCreditUsd('');
    else if (Number.isFinite(num) && num >= 0) setCreditUsd(formatInputUsd(num / rate, 2, 6));
  }
  function handleCreditUsdChange(val: string) {
    setCreditUsd(val);
    setCreditLastEdited('usd');
    const num = parseFloat(val.replace(',', '.'));
    if (val.trim() === '') setCreditBs('');
    else if (Number.isFinite(num) && num >= 0) setCreditBs((num * rate).toFixed(2));
  }

  function openCreditModal() {
    setCreditName('');
    setCreditPhone('');
    setCreditBread('');
    setCreditBs('');
    setCreditUsd('');
    setCreditLastEdited('bs');
    setCreditDate(today);
    setCreditModalOpen(true);
  }

  function handleCreateCredit(e: React.FormEvent) {
    e.preventDefault();
    const bsNum = parseFloat(creditBs.replace(',', '.'));
    const usdNum = parseFloat(creditUsd.replace(',', '.'));
    const finalUsd =
      creditLastEdited === 'usd' && Number.isFinite(usdNum) && usdNum > 0
        ? usdNum
        : Number.isFinite(bsNum) && bsNum > 0
        ? bsNum / rate
        : Number.isFinite(usdNum) && usdNum > 0
        ? usdNum
        : 0;
    if (!creditName.trim() || !creditBread.trim() || finalUsd <= 0) return;
    addCreditRecord({
      customerName: creditName,
      customerPhone: creditPhone,
      breadSummary: creditBread,
      amountUsd: finalUsd,
      date: creditDate || today,
    });
    setCreditModalOpen(false);
  }

  function handleConfirmPayCredit() {
    if (!payTarget) return;
    markCreditPaid(payTarget.id, payMethod);
    setPayTarget(null);
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <p className="text-xs text-stone-500">
            Libro de contabilidad (Debe, Haber, Saldo) y control de pan fiado por cobrar
          </p>
          <h2 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-stone-900 mt-0.5">
            Balance y fiados
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={openCreditModal}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-stone-800 bg-white border border-[#E6E4DF] hover:bg-stone-50 rounded-lg whitespace-nowrap"
          >
            <UserCheck className="h-3.5 w-3.5 text-amber-700" />
            Agregar fiado
          </button>
          <button
            type="button"
            onClick={() => openLedgerModal('haber')}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-stone-900 hover:bg-stone-800 rounded-lg transition-colors whitespace-nowrap"
          >
            <Plus className="h-4 w-4" />
            Nuevo movimiento
          </button>
        </div>
      </div>

      {/* KPI Summary Strip */}
      <section className="bg-white border border-[#E6E4DF] rounded-xl grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-[#E6E4DF]">
        <div className="p-4 border-r lg:border-r-0 border-[#E6E4DF]">
          <p className="text-xs text-stone-500">Debe (Entradas / Ingresos)</p>
          <p className="font-display text-xl sm:text-2xl font-semibold text-emerald-700 tabular-nums mt-1">
            {formatDualMoney(ledgerWithBalance.totalDebeUsd).primary}
          </p>
          <p className="font-mono text-xs text-stone-500 tabular-nums mt-0.5">
            {formatDualMoney(ledgerWithBalance.totalDebeUsd).secondary}
          </p>
        </div>
        <div className="p-4">
          <p className="text-xs text-stone-500">Haber (Salidas / Gastos)</p>
          <p className="font-display text-xl sm:text-2xl font-semibold text-red-700 tabular-nums mt-1">
            {formatDualMoney(ledgerWithBalance.totalHaberUsd).primary}
          </p>
          <p className="font-mono text-xs text-stone-500 tabular-nums mt-0.5">
            {formatDualMoney(ledgerWithBalance.totalHaberUsd).secondary}
          </p>
        </div>
        <div className="p-4 border-r lg:border-r-0 border-[#E6E4DF]">
          <p className="text-xs text-stone-500">Saldo (Debe − Haber)</p>
          <p
            className={`font-display text-xl sm:text-2xl font-semibold tabular-nums mt-1 ${
              ledgerWithBalance.finalSaldoUsd >= 0 ? 'text-stone-900' : 'text-red-700'
            }`}
          >
            {formatDualMoney(ledgerWithBalance.finalSaldoUsd).primary}
          </p>
          <p className="font-mono text-xs text-stone-500 tabular-nums mt-0.5">
            {formatDualMoney(ledgerWithBalance.finalSaldoUsd).secondary}
          </p>
        </div>
        <div className="p-4">
          <p className="text-xs text-stone-500">Pan fiado por cobrar</p>
          <p
            className={`font-display text-xl sm:text-2xl font-semibold tabular-nums mt-1 ${
              creditStats.pendingCount > 0 ? 'text-amber-800' : 'text-stone-900'
            }`}
          >
            {formatDualMoney(creditStats.pendingTotalUsd).primary}
          </p>
          <p className="text-xs text-stone-500 tabular-nums mt-0.5">
            {creditStats.pendingCount}{' '}
            {creditStats.pendingCount === 1 ? 'cliente pendiente' : 'clientes pendientes'}
          </p>
        </div>
      </section>

      {/* Section 1: Lista de Pan Fiado */}
      <section className="bg-white border border-[#E6E4DF] rounded-xl overflow-hidden">
        <div className="p-4 border-b border-[#E6E4DF] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="font-display text-base font-semibold text-stone-900">
              Clientes con pan fiado ({creditStats.pendingCount} pendientes)
            </h3>
            <p className="text-xs text-stone-500 mt-0.5">
              Nombre, teléfono, pan llevado, monto y botón para marcar como pagado
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 sm:flex-none sm:w-52">
              <Search className="h-3.5 w-3.5 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={creditSearch}
                onChange={(e) => setCreditSearch(e.target.value)}
                placeholder="Buscar cliente, telf, pan..."
                className="w-full pl-8 pr-3 py-1.5 text-xs border border-[#E6E4DF] rounded-lg focus:border-amber-700 outline-none"
              />
            </div>

            <div className="inline-flex items-center gap-1 p-1 bg-stone-200/60 rounded-lg">
              {([
                ['pendiente', `Pendientes (${creditStats.pendingCount})`],
                ['pagado', `Pagados (${creditStats.paidCount})`],
                ['todos', 'Todos'],
              ] as const).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setCreditFilter(key)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md whitespace-nowrap ${
                    creditFilter === key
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

        {filteredCredits.length === 0 ? (
          <div className="py-10 px-4 text-center">
            <p className="text-sm font-medium text-stone-800">
              {creditFilter === 'pendiente'
                ? 'No hay clientes con pan fiado pendiente'
                : 'No hay registros de fiado para mostrar'}
            </p>
            <p className="text-xs text-stone-500 mt-1">
              Cuando vendas como Fiado en Caja o agregues uno aquí, aparecerá en esta lista.
            </p>
          </div>
        ) : (
          <>
            {/* Mobile Cards for Fiados */}
            <ul className="md:hidden divide-y divide-[#ECEAE4]">
              {filteredCredits.map((c) => {
                const dual = formatDualMoney(c.amountUsd);
                const itemLines =
                  c.items && c.items.length > 0
                    ? c.items.map(
                        (it) =>
                          `${it.quantity > 0 ? `${it.quantity}× ` : ''}${it.name}: ${
                            formatDualMoney(it.amountUsd).primary
                          }`
                      )
                    : undefined;
                return (
                  <li key={c.id} className="p-4 space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-semibold text-sm text-stone-900 truncate">
                          {c.customerName}
                        </p>
                        <div className="flex items-center gap-2 text-xs text-stone-500 mt-0.5 flex-wrap">
                          {(() => {
                            const waUrl = getWhatsAppUrl(c.customerPhone);
                            const chargeUrl =
                              c.status === 'pendiente'
                                ? getWhatsAppUrl(
                                    c.customerPhone,
                                    buildFiadoReminderMessage({
                                      customerName: c.customerName,
                                      breadSummary: c.breadSummary,
                                      itemLines,
                                      amountPrimary: dual.primary,
                                      amountSecondary: dual.secondary,
                                    })
                                  )
                                : null;
                            if (waUrl && c.customerPhone) {
                              return (
                                <span className="inline-flex items-center gap-1.5 flex-wrap">
                                  <a
                                    href={waUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1 font-mono text-emerald-700 hover:text-emerald-900 underline decoration-emerald-400/70 underline-offset-2 tabular-nums"
                                    title="Abrir WhatsApp"
                                  >
                                    <MessageCircle className="h-3 w-3 shrink-0" />
                                    {c.customerPhone}
                                  </a>
                                  {chargeUrl && (
                                    <a
                                      href={chargeUrl}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-[11px] font-semibold text-emerald-800 hover:bg-emerald-100"
                                      title="Enviar cobro automático por WhatsApp"
                                    >
                                      <Send className="h-2.5 w-2.5 shrink-0" />
                                      Cobrar
                                    </a>
                                  )}
                                </span>
                              );
                            }
                            return (
                              <span className="inline-flex items-center gap-1 tabular-nums">
                                <Phone className="h-3 w-3 text-stone-400" />
                                {c.customerPhone || 'Sin teléfono'}
                              </span>
                            );
                          })()}
                          <span>·</span>
                          <span className="tabular-nums">{formatDateES(c.date)}</span>
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <p className="font-mono text-sm font-bold text-stone-900 tabular-nums">
                          {dual.primary}
                        </p>
                        <p className="font-mono text-[11px] text-stone-500 tabular-nums">
                          {dual.secondary}
                        </p>
                      </div>
                    </div>

                    <div className="rounded-lg bg-stone-50 border border-[#ECEAE4] px-3 py-2 text-xs text-stone-700">
                      {c.items && c.items.length > 0 ? (
                        <ul className="space-y-1">
                          {c.items.map((item, idx) => (
                            <li
                              key={`${item.productId || item.name}-${idx}`}
                              className="flex items-center justify-between gap-2"
                            >
                              <span className="font-medium text-stone-900 truncate">
                                {item.quantity > 0
                                  ? `${item.quantity}× ${item.name}`
                                  : item.name}
                              </span>
                              <span className="font-mono text-stone-700 tabular-nums shrink-0">
                                {formatDualMoney(item.amountUsd).primary}
                              </span>
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <>
                          <span className="text-stone-500">Pan:</span>{' '}
                          <span className="font-medium text-stone-900">{c.breadSummary}</span>
                        </>
                      )}
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-0.5">
                      {c.status === 'pendiente' ? (
                        <button
                          type="button"
                          onClick={() => {
                            setPayTarget(c);
                            setPayMethod('efectivo');
                          }}
                          className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Pagado
                        </button>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-700">
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Pagado
                          {c.paidMethod ? ` (${paymentMethodLabel(c.paidMethod)})` : ''}
                        </span>
                      )}

                      <button
                        type="button"
                        onClick={() => setDeleteCreditTarget(c)}
                        className="h-8 w-8 rounded-lg flex items-center justify-center text-stone-400 hover:bg-red-50 hover:text-red-700 shrink-0"
                        aria-label="Eliminar fiado"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>

            {/* Desktop Table for Fiados */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-xs text-stone-500 bg-stone-50/70 border-b border-[#E6E4DF]">
                    <th className="py-3 px-4 font-medium">Fecha</th>
                    <th className="py-3 px-3 font-medium">Cliente</th>
                    <th className="py-3 px-3 font-medium">Teléfono</th>
                    <th className="py-3 px-3 font-medium">Pan</th>
                    <th className="py-3 px-3 font-medium text-right">Monto</th>
                    <th className="py-3 px-3 font-medium">Estado</th>
                    <th className="py-3 px-4 font-medium text-right">Acción</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F0EEE9]">
                  {filteredCredits.map((c) => {
                    const dual = formatDualMoney(c.amountUsd);
                    const itemLines =
                      c.items && c.items.length > 0
                        ? c.items.map(
                            (it) =>
                              `${it.quantity > 0 ? `${it.quantity}× ` : ''}${it.name}: ${
                                formatDualMoney(it.amountUsd).primary
                              }`
                          )
                        : undefined;
                    return (
                      <tr key={c.id} className="hover:bg-stone-50/60">
                        <td className="py-3 px-4 text-xs text-stone-500 tabular-nums whitespace-nowrap">
                          {formatDateES(c.date)} · {formatTimeES(c.createdAt)}
                        </td>
                        <td className="py-3 px-3 font-medium text-stone-900">
                          {c.customerName}
                        </td>
                        <td className="py-3 px-3 font-mono text-xs text-stone-600 tabular-nums whitespace-nowrap">
                          {(() => {
                            const waUrl = getWhatsAppUrl(c.customerPhone);
                            const chargeUrl =
                              c.status === 'pendiente'
                                ? getWhatsAppUrl(
                                    c.customerPhone,
                                    buildFiadoReminderMessage({
                                      customerName: c.customerName,
                                      breadSummary: c.breadSummary,
                                      itemLines,
                                      amountPrimary: dual.primary,
                                      amountSecondary: dual.secondary,
                                    })
                                  )
                                : null;
                            if (waUrl && c.customerPhone) {
                              return (
                                <div className="inline-flex items-center gap-1.5">
                                  <a
                                    href={waUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1 text-emerald-700 hover:text-emerald-900 underline decoration-emerald-400/70 underline-offset-2"
                                    title="Abrir WhatsApp"
                                  >
                                    <MessageCircle className="h-3.5 w-3.5 shrink-0" />
                                    {c.customerPhone}
                                  </a>
                                  {chargeUrl && (
                                    <a
                                      href={chargeUrl}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-50 border border-emerald-200 font-sans text-[11px] font-semibold text-emerald-800 hover:bg-emerald-100"
                                      title="Enviar cobro automático por WhatsApp"
                                    >
                                      <Send className="h-2.5 w-2.5 shrink-0" />
                                      Cobrar
                                    </a>
                                  )}
                                </div>
                              );
                            }
                            return c.customerPhone || '—';
                          })()}
                        </td>
                        <td className="py-3 px-3 text-xs text-stone-700 max-w-xs">
                          {c.items && c.items.length > 0 ? (
                            <ul className="space-y-0.5">
                              {c.items.map((item, idx) => (
                                <li
                                  key={`${item.productId || item.name}-${idx}`}
                                  className="flex items-center justify-between gap-3"
                                >
                                  <span className="truncate">
                                    {item.quantity > 0
                                      ? `${item.quantity}× ${item.name}`
                                      : item.name}
                                  </span>
                                  <span className="font-mono text-[11px] font-medium text-stone-900 tabular-nums shrink-0">
                                    {formatDualMoney(item.amountUsd).primary}
                                  </span>
                                </li>
                              ))}
                            </ul>
                          ) : (
                            c.breadSummary
                          )}
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                          <div className="font-semibold text-stone-900">{dual.primary}</div>
                          <div className="text-[11px] text-stone-500">{dual.secondary}</div>
                        </td>
                        <td className="py-3 px-3 text-xs whitespace-nowrap">
                          {c.status === 'pendiente' ? (
                            <span className="font-semibold text-amber-800">Pendiente</span>
                          ) : (
                            <span className="font-semibold text-emerald-700">
                              Pagado
                              {c.paidMethod ? ` · ${paymentMethodLabel(c.paidMethod)}` : ''}
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-4">
                          <div className="flex items-center justify-end gap-1.5">
                            {c.status === 'pendiente' && (
                              <button
                                type="button"
                                onClick={() => {
                                  setPayTarget(c);
                                  setPayMethod('efectivo');
                                }}
                                className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-md whitespace-nowrap"
                              >
                                <CheckCircle2 className="h-3.5 w-3.5" />
                                Pagado
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => setDeleteCreditTarget(c)}
                              className="h-8 w-8 rounded-md flex items-center justify-center text-stone-400 hover:bg-red-50 hover:text-red-700"
                              aria-label="Eliminar fiado"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>

      {/* Section 2: Cuadro de contabilidad (Debe, Haber, Saldo) */}
      <section className="bg-white border border-[#E6E4DF] rounded-xl overflow-hidden">
        <div className="p-4 border-b border-[#E6E4DF] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="font-display text-base font-semibold text-stone-900">
              Cuadro de contabilidad · Debe, Haber y Saldo
            </h3>
            <p className="text-xs text-stone-500 mt-0.5">
              Registra tus entradas (Debe) y salidas o gastos (Haber) para llevar el saldo al día
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 sm:flex-none sm:w-52">
              <Search className="h-3.5 w-3.5 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={ledgerSearch}
                onChange={(e) => setLedgerSearch(e.target.value)}
                placeholder="Buscar concepto..."
                className="w-full pl-8 pr-3 py-1.5 text-xs border border-[#E6E4DF] rounded-lg focus:border-amber-700 outline-none"
              />
            </div>
            <button
              type="button"
              onClick={() => openLedgerModal('debe')}
              className="px-3 py-1.5 text-xs font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 rounded-lg whitespace-nowrap"
            >
              + Debe (Entrada)
            </button>
            <button
              type="button"
              onClick={() => openLedgerModal('haber')}
              className="px-3 py-1.5 text-xs font-semibold text-red-800 bg-red-50 border border-red-200 hover:bg-red-100 rounded-lg whitespace-nowrap"
            >
              + Haber (Salida)
            </button>
          </div>
        </div>

        {filteredLedgerRows.length === 0 ? (
          <div className="py-10 px-4 text-center">
            <p className="text-sm font-medium text-stone-800">
              Aún no hay movimientos en el libro de contabilidad
            </p>
            <p className="text-xs text-stone-500 mt-1">
              Las ventas en Caja, pagos de fiado y gastos manuales aparecerán aquí con Debe, Haber y Saldo.
            </p>
          </div>
        ) : (
          <>
            {/* Mobile Cards for Ledger */}
            <ul className="md:hidden divide-y divide-[#ECEAE4]">
              {filteredLedgerRows.map((r) => {
                const amountDual = formatDualMoney(r.amountUsd);
                const saldoDual = formatDualMoney(r.runningSaldoUsd);
                return (
                  <li key={r.id} className="p-4 space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-stone-900">{r.concept}</p>
                        <p className="text-xs text-stone-500 mt-0.5 tabular-nums">
                          {formatDateES(r.date)} · {formatTimeES(r.createdAt)}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setDeleteLedgerId(r.id)}
                        className="h-7 w-7 rounded-md flex items-center justify-center text-stone-400 hover:bg-red-50 hover:text-red-700 shrink-0"
                        aria-label="Eliminar movimiento"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>

                    <div className="grid grid-cols-3 gap-2 text-xs bg-stone-50 border border-[#ECEAE4] rounded-lg p-2.5">
                      <div>
                        <p className="text-stone-500">Debe</p>
                        <p className="font-mono font-semibold text-emerald-700 tabular-nums mt-0.5">
                          {r.type === 'debe' ? amountDual.primary : '—'}
                        </p>
                      </div>
                      <div>
                        <p className="text-stone-500">Haber</p>
                        <p className="font-mono font-semibold text-red-700 tabular-nums mt-0.5">
                          {r.type === 'haber' ? amountDual.primary : '—'}
                        </p>
                      </div>
                      <div>
                        <p className="text-stone-500">Saldo</p>
                        <p
                          className={`font-mono font-bold tabular-nums mt-0.5 ${
                            r.runningSaldoUsd >= 0 ? 'text-stone-900' : 'text-red-700'
                          }`}
                        >
                          {saldoDual.primary}
                        </p>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>

            {/* Desktop Table for Ledger */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-xs text-stone-500 bg-stone-50/70 border-b border-[#E6E4DF]">
                    <th className="py-3 px-4 font-medium">Fecha</th>
                    <th className="py-3 px-3 font-medium">Concepto</th>
                    <th className="py-3 px-3 font-medium text-right">Debe (Entrada)</th>
                    <th className="py-3 px-3 font-medium text-right">Haber (Salida)</th>
                    <th className="py-3 px-3 font-medium text-right">Saldo</th>
                    <th className="py-3 px-4 font-medium text-right">Acción</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F0EEE9]">
                  {filteredLedgerRows.map((r) => {
                    const amountDual = formatDualMoney(r.amountUsd);
                    const saldoDual = formatDualMoney(r.runningSaldoUsd);
                    return (
                      <tr key={r.id} className="hover:bg-stone-50/60">
                        <td className="py-3 px-4 text-xs text-stone-500 tabular-nums whitespace-nowrap">
                          {formatDateES(r.date)} · {formatTimeES(r.createdAt)}
                        </td>
                        <td className="py-3 px-3">
                          <p className="text-sm font-medium text-stone-900">{r.concept}</p>
                          {r.notes && (
                            <p className="text-xs text-stone-500">{r.notes}</p>
                          )}
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                          {r.type === 'debe' ? (
                            <>
                              <div className="font-semibold text-emerald-700">
                                {amountDual.primary}
                              </div>
                              <div className="text-[11px] text-stone-400">
                                {amountDual.secondary}
                              </div>
                            </>
                          ) : (
                            <span className="text-stone-300">—</span>
                          )}
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                          {r.type === 'haber' ? (
                            <>
                              <div className="font-semibold text-red-700">
                                {amountDual.primary}
                              </div>
                              <div className="text-[11px] text-stone-400">
                                {amountDual.secondary}
                              </div>
                            </>
                          ) : (
                            <span className="text-stone-300">—</span>
                          )}
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                          <div
                            className={`font-bold ${
                              r.runningSaldoUsd >= 0 ? 'text-stone-900' : 'text-red-700'
                            }`}
                          >
                            {saldoDual.primary}
                          </div>
                          <div className="text-[11px] text-stone-500">
                            {saldoDual.secondary}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-right">
                          <button
                            type="button"
                            onClick={() => setDeleteLedgerId(r.id)}
                            className="h-8 w-8 rounded-md inline-flex items-center justify-center text-stone-400 hover:bg-red-50 hover:text-red-700"
                            aria-label="Eliminar movimiento"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot>
                  <tr className="bg-stone-50 border-t border-[#E6E4DF] font-mono text-xs font-semibold">
                    <td colSpan={2} className="py-3 px-4 font-sans text-stone-700">
                      Totales del balance
                    </td>
                    <td className="py-3 px-3 text-right text-emerald-700 tabular-nums">
                      {formatDualMoney(ledgerWithBalance.totalDebeUsd).primary}
                    </td>
                    <td className="py-3 px-3 text-right text-red-700 tabular-nums">
                      {formatDualMoney(ledgerWithBalance.totalHaberUsd).primary}
                    </td>
                    <td
                      className={`py-3 px-3 text-right tabular-nums ${
                        ledgerWithBalance.finalSaldoUsd >= 0
                          ? 'text-stone-900'
                          : 'text-red-700'
                      }`}
                    >
                      {formatDualMoney(ledgerWithBalance.finalSaldoUsd).primary}
                    </td>
                    <td />
                  </tr>
                </tfoot>
              </table>
            </div>
          </>
        )}
      </section>

      {/* Modal: Nuevo movimiento (Debe / Haber) */}
      <Modal
        open={ledgerModalOpen}
        title="Registrar movimiento en Balance"
        subtitle={`Tasa actual: ${formatRateMoney(rate, bsSym)} / ${sym}`}
        onClose={() => setLedgerModalOpen(false)}
        maxWidthClass="max-w-md"
      >
        <form onSubmit={handleCreateLedgerEntry} className="space-y-4">
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setEntryType('debe')}
              className={`py-2.5 px-3 rounded-lg border text-xs font-semibold transition-colors ${
                entryType === 'debe'
                  ? 'bg-emerald-700 text-white border-emerald-700'
                  : 'bg-white text-stone-700 border-[#E6E4DF] hover:bg-stone-50'
              }`}
            >
              Debe (Entrada / Ingreso)
            </button>
            <button
              type="button"
              onClick={() => setEntryType('haber')}
              className={`py-2.5 px-3 rounded-lg border text-xs font-semibold transition-colors ${
                entryType === 'haber'
                  ? 'bg-red-700 text-white border-red-700'
                  : 'bg-white text-stone-700 border-[#E6E4DF] hover:bg-stone-50'
              }`}
            >
              Haber (Salida / Gasto)
            </button>
          </div>

          <div>
            <label className="block text-xs font-medium text-stone-700 mb-1">
              Concepto o descripción *
            </label>
            <input
              type="text"
              required
              value={entryConcept}
              onChange={(e) => setEntryConcept(e.target.value)}
              placeholder={
                entryType === 'haber'
                  ? 'Ej. Saco de harina, gas, mantequilla...'
                  : 'Ej. Ingreso de caja, abono...'
              }
              className="w-full px-3 py-2 text-sm border border-[#E6E4DF] rounded-lg focus:border-amber-700 outline-none"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-stone-700 mb-1">
                Monto en {bsSym} *
              </label>
              <input
                type="number"
                min="0"
                step="any"
                required
                value={entryBs}
                onChange={(e) => handleEntryBsChange(e.target.value)}
                placeholder="0.00"
                className="w-full px-3 py-2 text-sm font-mono font-semibold tabular-nums border border-[#E6E4DF] rounded-lg focus:border-amber-700 outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-stone-700 mb-1">
                Equivalente en {sym}
              </label>
              <input
                type="number"
                min="0"
                step="any"
                value={entryUsd}
                onChange={(e) => handleEntryUsdChange(e.target.value)}
                placeholder="0.00"
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-[#E6E4DF] rounded-lg focus:border-amber-700 outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-stone-700 mb-1">Fecha</label>
              <input
                type="date"
                value={entryDate}
                onChange={(e) => setEntryDate(e.target.value || today)}
                className="w-full px-3 py-2 text-sm border border-[#E6E4DF] rounded-lg tabular-nums focus:border-amber-700 outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-stone-700 mb-1">
                Nota (opcional)
              </label>
              <input
                type="text"
                value={entryNotes}
                onChange={(e) => setEntryNotes(e.target.value)}
                placeholder="Opcional"
                className="w-full px-3 py-2 text-sm border border-[#E6E4DF] rounded-lg focus:border-amber-700 outline-none"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t border-[#ECEAE4]">
            <button
              type="button"
              onClick={() => setLedgerModalOpen(false)}
              className="px-4 py-2 text-xs font-medium text-stone-700 hover:bg-stone-100 rounded-lg"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-xs font-semibold text-white bg-stone-900 hover:bg-stone-800 rounded-lg"
            >
              Guardar movimiento
            </button>
          </div>
        </form>
      </Modal>

      {/* Modal: Agregar Fiado manual */}
      <Modal
        open={creditModalOpen}
        title="Registrar pan fiado"
        subtitle="Guarda los datos del cliente y el monto pendiente por cobrar."
        onClose={() => setCreditModalOpen(false)}
        maxWidthClass="max-w-md"
      >
        <form onSubmit={handleCreateCredit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-stone-700 mb-1">
                Nombre del cliente *
              </label>
              <input
                type="text"
                required
                value={creditName}
                onChange={(e) => setCreditName(e.target.value)}
                placeholder="Ej. Carlos Pérez"
                className="w-full px-3 py-2 text-sm border border-[#E6E4DF] rounded-lg focus:border-amber-700 outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-stone-700 mb-1">
                Número de teléfono
              </label>
              <input
                type="tel"
                value={creditPhone}
                onChange={(e) => setCreditPhone(e.target.value)}
                placeholder="Ej. 0414-1234567"
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-[#E6E4DF] rounded-lg focus:border-amber-700 outline-none"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-stone-700 mb-1">
              Pan llevado *
            </label>
            <input
              type="text"
              required
              value={creditBread}
              onChange={(e) => setCreditBread(e.target.value)}
              placeholder="Ej. 2× Pan canilla, 1× Piñita"
              className="w-full px-3 py-2 text-sm border border-[#E6E4DF] rounded-lg focus:border-amber-700 outline-none"
            />
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-stone-700 mb-1">
                Monto ({bsSym}) *
              </label>
              <input
                type="number"
                min="0"
                step="any"
                required
                value={creditBs}
                onChange={(e) => handleCreditBsChange(e.target.value)}
                placeholder="0.00"
                className="w-full px-3 py-2 text-sm font-mono font-semibold tabular-nums border border-[#E6E4DF] rounded-lg focus:border-amber-700 outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-stone-700 mb-1">
                Monto ({sym})
              </label>
              <input
                type="number"
                min="0"
                step="any"
                value={creditUsd}
                onChange={(e) => handleCreditUsdChange(e.target.value)}
                placeholder="0.00"
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-[#E6E4DF] rounded-lg focus:border-amber-700 outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-stone-700 mb-1">Fecha</label>
              <input
                type="date"
                value={creditDate}
                onChange={(e) => setCreditDate(e.target.value || today)}
                className="w-full px-2.5 py-2 text-xs border border-[#E6E4DF] rounded-lg tabular-nums focus:border-amber-700 outline-none"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t border-[#ECEAE4]">
            <button
              type="button"
              onClick={() => setCreditModalOpen(false)}
              className="px-4 py-2 text-xs font-medium text-stone-700 hover:bg-stone-100 rounded-lg"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-xs font-semibold text-white bg-amber-700 hover:bg-amber-800 rounded-lg"
            >
              Guardar fiado
            </button>
          </div>
        </form>
      </Modal>

      {/* Modal: Marcar Fiado como Pagado */}
      <Modal
        open={Boolean(payTarget)}
        title="Confirmar pago de fiado"
        subtitle={
          payTarget
            ? `${payTarget.customerName} · ${formatDualMoney(payTarget.amountUsd).primary} (${formatDualMoney(payTarget.amountUsd).secondary})`
            : undefined
        }
        onClose={() => setPayTarget(null)}
        maxWidthClass="max-w-sm"
      >
        {payTarget && (
          <div className="space-y-4">
            <div className="rounded-lg bg-stone-50 border border-[#ECEAE4] p-3 text-xs space-y-1">
              <p className="text-stone-700">
                <span className="text-stone-500">Pan:</span> {payTarget.breadSummary}
              </p>
              {payTarget.customerPhone && (
                <p className="text-stone-700">
                  <span className="text-stone-500">Teléfono:</span> {payTarget.customerPhone}
                </p>
              )}
            </div>

            <div>
              <p className="text-xs font-medium text-stone-700 mb-1.5">
                ¿Cómo pagó el cliente?
              </p>
              <div className="grid grid-cols-3 gap-2">
                {([
                  ['efectivo', 'Efectivo'],
                  ['pago_movil', 'Pago móvil'],
                  ['punto', 'Punto'],
                ] as const).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setPayMethod(key)}
                    className={`py-2 px-2 rounded-lg border text-xs font-medium transition-colors ${
                      payMethod === key
                        ? 'bg-stone-900 text-white border-stone-900'
                        : 'bg-white text-stone-700 border-[#E6E4DF] hover:bg-stone-50'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-[#ECEAE4]">
              <button
                type="button"
                onClick={() => setPayTarget(null)}
                className="px-4 py-2 text-xs font-medium text-stone-700 hover:bg-stone-100 rounded-lg"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleConfirmPayCredit}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg"
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                Confirmar pagado
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* Confirm delete ledger entry */}
      <ConfirmDialog
        open={Boolean(deleteLedgerId)}
        title="Eliminar movimiento"
        description="¿Deseas eliminar este movimiento del cuadro de contabilidad? El saldo se recalculará automáticamente."
        confirmLabel="Eliminar"
        onConfirm={() => {
          if (deleteLedgerId) deleteLedgerEntry(deleteLedgerId);
        }}
        onClose={() => setDeleteLedgerId(null)}
      />

      {/* Confirm delete credit record */}
      <ConfirmDialog
        open={Boolean(deleteCreditTarget)}
        title="Eliminar registro de fiado"
        description={
          deleteCreditTarget
            ? `¿Seguro que deseas eliminar el fiado de ${deleteCreditTarget.customerName}?`
            : ''
        }
        confirmLabel="Eliminar"
        onConfirm={() => {
          if (deleteCreditTarget) deleteCreditRecord(deleteCreditTarget.id);
        }}
        onClose={() => setDeleteCreditTarget(null)}
      />
    </div>
  );
};
