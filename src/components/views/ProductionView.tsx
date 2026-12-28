import React, { useMemo, useState } from 'react';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { useBakery } from '../../context/BakeryContext';
import { BatchStatus, ProductionBatch } from '../../types';
import {
  formatDateES,
  formatTimeES,
  getTodayISO,
} from '../../utils/format';
import { ConfirmDialog, Modal } from '../ConfirmModal';

export const ProductionView: React.FC = () => {
  const {
    state,
    getPackSize,
    getBasePriceUsd,
    registerBatch,
    updateBatch,
    deleteBatch,
    formatDualMoney,
  } = useBakery();
  const today = getTodayISO();

  const [selectedDate, setSelectedDate] = useState(today);
  const [createOpen, setCreateOpen] = useState(false);
  const [quickProductId, setQuickProductId] = useState(state.products[0]?.id || '');
  const [quickQtyInput, setQuickQtyInput] = useState('');

  const initialProduct = state.products[0];
  const initialPack = initialProduct ? getPackSize(initialProduct) : 1;
  const [productId, setProductId] = useState(initialProduct?.id || '');
  const [quantity, setQuantity] = useState(
    String(
      initialProduct
        ? Math.max(1, Math.round(initialProduct.yieldUnits / initialPack))
        : 1
    )
  );
  const [batchDate, setBatchDate] = useState(today);
  const [baker, setBaker] = useState('');
  const [notes, setNotes] = useState('');
  const [status, setStatus] = useState<BatchStatus>('en_venta');

  // Edit waste / leftover modal
  const [editingBatch, setEditingBatch] = useState<ProductionBatch | null>(null);
  const [editWaste, setEditWaste] = useState('0');
  const [editLeftover, setEditLeftover] = useState('0');
  const [editStatus, setEditStatus] = useState<BatchStatus>('en_venta');
  const [editNotes, setEditNotes] = useState('');

  // Delete confirm
  const [deleteTarget, setDeleteTarget] = useState<ProductionBatch | null>(null);

  const selectedProduct = useMemo(
    () => state.products.find((p) => p.id === productId),
    [productId, state.products]
  );

  const batchesForDate = useMemo(
    () =>
      state.batches
        .filter((b) => b.date === selectedDate)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    [selectedDate, state.batches]
  );

  const breadInventory = useMemo(() => {
    const daySales = state.sales.filter(
      (s) => s.date === selectedDate && s.status === 'completada'
    );

    return state.products.map((product) => {
      const packSize = getPackSize(product);
      let produced = 0;
      let waste = 0;
      let leftover = 0;
      let cost = 0;
      let batchCount = 0;

      for (const b of batchesForDate) {
        if (b.productId === product.id) {
          produced += b.quantityProduced;
          waste += b.waste;
          leftover += b.leftover;
          cost += getBasePriceUsd(product) * (b.quantityProduced / packSize);
          batchCount += 1;
        }
      }

      let soldPacks = 0;
      for (const s of daySales) {
        for (const item of s.items) {
          if (item.productId === product.id) {
            soldPacks += item.quantity;
          }
        }
      }
      const soldUnits = soldPacks * packSize;
      const availableUnits = Math.max(0, produced - soldUnits - waste - leftover);
      const availablePacks = Math.floor(availableUnits / packSize);
      const leftoverLooseUnits = availableUnits % packSize;

      return {
        product,
        packSize,
        produced,
        waste,
        leftover,
        cost,
        batchCount,
        soldPacks,
        soldUnits,
        availableUnits,
        availablePacks,
        leftoverLooseUnits,
      };
    });
  }, [batchesForDate, getBasePriceUsd, getPackSize, selectedDate, state.products, state.sales]);

  const fmtPack = (n: number) =>
    Number.isInteger(n) ? String(n) : n.toFixed(1);

  const summary = useMemo(() => {
    let produced = 0;
    let producedPacks = 0;
    let waste = 0;
    let wastePacks = 0;
    let leftover = 0;
    let leftoverPacks = 0;
    let soldUnits = 0;
    let soldPacks = 0;
    let availableUnits = 0;
    let availablePacks = 0;
    let cost = 0;
    for (const row of breadInventory) {
      produced += row.produced;
      producedPacks += row.produced / row.packSize;
      waste += row.waste;
      wastePacks += row.waste / row.packSize;
      leftover += row.leftover;
      leftoverPacks += row.leftover / row.packSize;
      soldUnits += row.soldUnits;
      soldPacks += row.soldPacks;
      availableUnits += row.availableUnits;
      availablePacks += row.availablePacks;
      cost += row.cost;
    }
    const netGood = Math.max(0, produced - waste);
    const wastePct = produced > 0 ? (waste / produced) * 100 : 0;
    return {
      produced,
      producedPacks,
      waste,
      wastePacks,
      leftover,
      leftoverPacks,
      soldUnits,
      soldPacks,
      availableUnits,
      availablePacks,
      cost,
      netGood,
      wastePct,
    };
  }, [breadInventory]);

  const selectedPackSize = selectedProduct ? getPackSize(selectedProduct) : 1;

  const modalBaseCalc = useMemo(() => {
    const qtyNum = parseFloat(quantity);
    const unitBaseUsd = selectedProduct ? getBasePriceUsd(selectedProduct) : 0;
    const validQty = Number.isFinite(qtyNum) && qtyNum > 0 ? qtyNum : 0;
    return {
      qtyPacks: validQty,
      unitBaseUsd,
      totalBaseUsd: unitBaseUsd * validQty,
    };
  }, [getBasePriceUsd, quantity, selectedProduct]);

  function openCreate() {
    const first = state.products.find((p) => p.active) || state.products[0];
    const ps = first ? getPackSize(first) : 1;
    setProductId(first?.id || '');
    setQuantity(String(first ? Math.max(1, Math.round(first.yieldUnits / ps)) : 1));
    setBatchDate(selectedDate);
    setBaker('');
    setNotes('');
    setStatus('en_venta');
    setCreateOpen(true);
  }

  function handleSelectProduct(newId: string) {
    setProductId(newId);
    const p = state.products.find((item) => item.id === newId);
    if (p) {
      const ps = getPackSize(p);
      setQuantity(String(Math.max(1, Math.round(p.yieldUnits / ps))));
    }
  }

  function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    const qtyPacks = parseFloat(quantity);
    if (!productId || !Number.isFinite(qtyPacks) || qtyPacks <= 0) return;
    const prod = state.products.find((p) => p.id === productId);
    const ps = prod ? getPackSize(prod) : 1;
    const res = registerBatch({
      productId,
      quantityProduced: qtyPacks * ps,
      date: batchDate,
      baker,
      notes,
      status,
    });
    if (res.ok) {
      setSelectedDate(batchDate);
      setCreateOpen(false);
    }
  }

  const activeQuickRow = useMemo(
    () =>
      breadInventory.find((r) => r.product.id === quickProductId) ||
      breadInventory[0] ||
      null,
    [breadInventory, quickProductId]
  );

  const latestBatchForSelected = useMemo(() => {
    if (!activeQuickRow) return null;
    return (
      batchesForDate.find((b) => b.productId === activeQuickRow.product.id) ||
      null
    );
  }, [activeQuickRow, batchesForDate]);

  const quickUndoBatch = latestBatchForSelected || batchesForDate[0] || null;
  const quickUndoPackSize = useMemo(() => {
    if (!quickUndoBatch) return 1;
    const prod = state.products.find((p) => p.id === quickUndoBatch.productId);
    return prod ? getPackSize(prod) : 1;
  }, [getPackSize, quickUndoBatch, state.products]);

  const deleteTargetPacks = useMemo(() => {
    if (!deleteTarget) return 0;
    const prod = state.products.find((p) => p.id === deleteTarget.productId);
    const ps = prod ? getPackSize(prod) : 1;
    return deleteTarget.quantityProduced / ps;
  }, [deleteTarget, getPackSize, state.products]);

  function handleQuickAdd(e: React.FormEvent) {
    e.preventDefault();
    if (!activeQuickRow) return;
    const { product, packSize } = activeQuickRow;
    const defaultPacks = Math.max(1, Math.round(product.yieldUnits / packSize));
    const raw = quickQtyInput.trim();
    const qtyPacks = raw === '' ? defaultPacks : parseFloat(raw);
    if (!Number.isFinite(qtyPacks) || qtyPacks <= 0) return;

    const res = registerBatch({
      productId: product.id,
      quantityProduced: qtyPacks * packSize,
      date: selectedDate,
      status: 'en_venta',
    });
    if (res.ok) {
      setQuickQtyInput('');
    }
  }

  function openEdit(b: ProductionBatch) {
    const prod = state.products.find((p) => p.id === b.productId);
    const ps = prod ? getPackSize(prod) : 1;
    setEditingBatch(b);
    setEditWaste(fmtPack(b.waste / ps));
    setEditLeftover(fmtPack(b.leftover / ps));
    setEditStatus(b.status);
    setEditNotes(b.notes || '');
  }

  function handleSaveEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editingBatch) return;
    const prod = state.products.find((p) => p.id === editingBatch.productId);
    const ps = prod ? getPackSize(prod) : 1;
    updateBatch(editingBatch.id, {
      waste: Math.round((parseFloat(editWaste) || 0) * ps),
      leftover: Math.round((parseFloat(editLeftover) || 0) * ps),
      status: editStatus,
      notes: editNotes.trim() || undefined,
    });
    setEditingBatch(null);
  }

  function batchStatusText(s: BatchStatus) {
    if (s === 'en_venta') return 'En venta';
    if (s === 'horneado') return 'Horneado';
    return 'Cerrado';
  }

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <p className="text-xs text-stone-500">
            {formatDateES(selectedDate)} · Control de lotes y producción por paquete
          </p>
          <h2 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-stone-900 mt-0.5">
            Producción del día
          </h2>
        </div>

        <div className="flex items-center gap-2">
          <input
            type="date"
            value={selectedDate}
            onChange={(e) => setSelectedDate(e.target.value || today)}
            className="px-3 py-2 text-sm bg-white border border-[#E6E4DF] rounded-lg focus:border-amber-700 outline-none tabular-nums"
          />
          {selectedDate !== today && (
            <button
              type="button"
              onClick={() => setSelectedDate(today)}
              className="px-3 py-2 text-xs font-medium text-stone-700 bg-white border border-[#E6E4DF] rounded-lg hover:bg-stone-50 whitespace-nowrap"
            >
              Hoy
            </button>
          )}
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-stone-900 rounded-lg hover:bg-stone-800 transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="h-4 w-4" />
            Nuevo lote
          </button>
        </div>
      </div>

      {/* Summary strip */}
      <section className="bg-white border border-[#E6E4DF] rounded-xl grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-[#E6E4DF]">
        <div className="p-4 border-r lg:border-r-0 border-[#E6E4DF]">
          <p className="text-xs text-stone-500">Paquetes producidos</p>
          <p className="font-display text-2xl font-semibold text-stone-900 tabular-nums mt-1">
            {fmtPack(summary.producedPacks)} paq.
          </p>
          <p className="text-xs text-stone-500 mt-0.5 tabular-nums">
            {batchesForDate.length}{' '}
            {batchesForDate.length === 1 ? 'registro hoy' : 'registros hoy'}
          </p>
        </div>
        <div className="p-4">
          <p className="text-xs text-stone-500">Paquetes vendidos</p>
          <p className="font-display text-2xl font-semibold text-stone-900 tabular-nums mt-1">
            {summary.soldPacks} paq.
          </p>
          <p className="text-xs text-stone-500 mt-0.5 tabular-nums">
            Descontados automáticamente de caja
          </p>
        </div>
        <div className="p-4 border-r lg:border-r-0 border-[#E6E4DF]">
          <p className="text-xs text-stone-500">Disponible en vitrina</p>
          <p
            className={`font-display text-2xl font-semibold tabular-nums mt-1 ${
              summary.availablePacks > 0 ? 'text-emerald-700' : 'text-stone-900'
            }`}
          >
            {summary.availablePacks} paq.
          </p>
          <p className="text-xs text-stone-500 mt-0.5 tabular-nums">
            Regalado: {fmtPack(summary.wastePacks)} paq.
          </p>
        </div>
        <div className="p-4">
          <p className="text-xs text-stone-500">Precio base total</p>
          <p className="font-display text-2xl font-semibold text-stone-900 tabular-nums mt-1">
            {formatDualMoney(summary.cost).primary}
          </p>
          <p className="text-xs text-stone-500 mt-0.5 tabular-nums">
            {formatDualMoney(summary.cost).secondary}
          </p>
        </div>
      </section>

      {/* Single bread selector card to add daily production */}
      <section className="bg-white border border-[#E6E4DF] rounded-xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
          <div>
            <h3 className="font-display text-base font-semibold text-stone-900">
              Agregar producción
            </h3>
            <p className="text-xs text-stone-500">
              Selecciona el pan y escribe cuántos paquetes hiciste.
            </p>
          </div>
          <span className="text-[11px] text-stone-500 whitespace-nowrap">
            Conteo por paquete
          </span>
        </div>

        {!activeQuickRow ? (
          <p className="text-sm text-stone-500 py-4 text-center">
            Aún no hay panes registrados. Crea una receta primero.
          </p>
        ) : (
          <>
            <form
              onSubmit={handleQuickAdd}
              className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end"
            >
              <div className="sm:col-span-6">
                <label
                  htmlFor="quick-bread-select"
                  className="block text-xs font-medium text-stone-700 mb-1"
                >
                  Pan
                </label>
                <select
                  id="quick-bread-select"
                  value={activeQuickRow.product.id}
                  onChange={(e) => {
                    setQuickProductId(e.target.value);
                    setQuickQtyInput('');
                  }}
                  className="w-full px-3 py-2.5 text-sm font-medium text-stone-900 bg-white border border-[#E6E4DF] rounded-lg focus:border-amber-700 outline-none"
                >
                  {breadInventory.map((row) => (
                    <option key={row.product.id} value={row.product.id}>
                      {row.product.name}
                      {row.packSize > 1
                        ? ` (paq. ${row.packSize} panes)`
                        : ' (1 pan)'}
                    </option>
                  ))}
                </select>
              </div>

              <div className="sm:col-span-3">
                <label
                  htmlFor="quick-bread-qty"
                  className="block text-xs font-medium text-stone-700 mb-1"
                >
                  Cantidad (paquetes)
                </label>
                <div className="relative">
                  <input
                    id="quick-bread-qty"
                    type="number"
                    min="1"
                    step="1"
                    value={quickQtyInput}
                    placeholder={String(
                      Math.max(
                        1,
                        Math.round(
                          activeQuickRow.product.yieldUnits / activeQuickRow.packSize
                        )
                      )
                    )}
                    onChange={(e) => setQuickQtyInput(e.target.value)}
                    className="w-full pl-3 pr-11 py-2.5 text-sm font-mono font-semibold tabular-nums bg-white border border-[#E6E4DF] rounded-lg focus:border-amber-700 outline-none"
                  />
                  <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-stone-400 pointer-events-none">
                    paq.
                  </span>
                </div>
              </div>

              <div className="sm:col-span-3">
                <button
                  type="submit"
                  className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-sm font-semibold text-white bg-amber-700 hover:bg-amber-800 rounded-lg transition-colors whitespace-nowrap"
                >
                  <Plus className="h-4 w-4" />
                  Agregar
                </button>
              </div>
            </form>

            {/* Live stats for the selected bread */}
            <div className="rounded-xl bg-stone-50 border border-[#ECEAE4] p-3.5 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div>
                <p className="text-stone-500">Producido hoy</p>
                <p className="font-mono text-sm font-semibold text-stone-900 tabular-nums mt-0.5">
                  {fmtPack(activeQuickRow.produced / activeQuickRow.packSize)} paq.
                </p>
              </div>
              <div>
                <p className="text-stone-500">Vendido hoy</p>
                <p className="font-mono text-sm font-semibold text-stone-900 tabular-nums mt-0.5">
                  {activeQuickRow.soldPacks} paq.
                </p>
              </div>
              <div>
                <p className="text-stone-500">Regalado / Sob.</p>
                <p className="font-mono text-sm font-medium text-stone-700 tabular-nums mt-0.5">
                  {activeQuickRow.waste + activeQuickRow.leftover > 0
                    ? `${fmtPack(activeQuickRow.waste / activeQuickRow.packSize)} / ${fmtPack(activeQuickRow.leftover / activeQuickRow.packSize)} paq.`
                    : '0 paq.'}
                </p>
              </div>
              <div>
                <p className="text-stone-500">Disponible</p>
                <p
                  className={`font-mono text-sm font-semibold tabular-nums mt-0.5 ${
                    activeQuickRow.produced === 0
                      ? 'text-stone-400'
                      : activeQuickRow.availablePacks === 0
                      ? 'text-red-700'
                      : 'text-emerald-700'
                  }`}
                >
                  {activeQuickRow.produced === 0
                    ? '0 paq.'
                    : activeQuickRow.availablePacks === 0
                    ? 'Agotado'
                    : `${activeQuickRow.availablePacks} paq.`}
                </p>
              </div>
            </div>

            {quickUndoBatch && (
              <div className="rounded-xl bg-red-50/60 border border-red-200/80 px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <div className="text-xs text-stone-700">
                  <span className="font-medium text-stone-900">
                    {latestBatchForSelected
                      ? `Último lote de ${quickUndoBatch.productName}:`
                      : `Último lote agregado hoy (${quickUndoBatch.productName}):`}
                  </span>{' '}
                  <span className="font-mono font-semibold tabular-nums text-stone-900">
                    {fmtPack(quickUndoBatch.quantityProduced / quickUndoPackSize)} paq.
                  </span>{' '}
                  <span className="text-stone-500">
                    · {formatTimeES(quickUndoBatch.createdAt)}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setDeleteTarget(quickUndoBatch)}
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-red-700 bg-white border border-red-200 hover:bg-red-100 rounded-lg transition-colors whitespace-nowrap shrink-0"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Borrar este lote
                </button>
              </div>
            )}
          </>
        )}
      </section>

      {/* Batches list (mobile cards + desktop table) */}
      <section className="bg-white border border-[#E6E4DF] rounded-xl overflow-hidden">
        <div className="px-4 py-3 border-b border-[#E6E4DF] flex items-center justify-between gap-2">
          <h3 className="font-display text-sm font-semibold text-stone-900">
            Registros y lotes del día ({batchesForDate.length})
          </h3>
          <span className="text-[11px] text-stone-500">Edita regalado o borra un lote</span>
        </div>
        {batchesForDate.length === 0 ? (
          <div className="py-10 px-4 text-center">
            <p className="text-sm font-medium text-stone-800">
              No hay lotes registrados para esta fecha
            </p>
            <p className="text-xs text-stone-500 mt-1">
              Usa el selector de arriba para agregar la producción de cada pan.
            </p>
          </div>
        ) : (
          <>
            {/* Mobile cards */}
            <ul className="md:hidden divide-y divide-[#ECEAE4]">
              {batchesForDate.map((b) => {
                const prod = state.products.find((p) => p.id === b.productId);
                const ps = prod ? getPackSize(prod) : 1;
                const packs = b.quantityProduced / ps;
                const wastePacks = b.waste / ps;
                const batchBaseTotal = prod ? getBasePriceUsd(prod) * packs : b.totalCost;
                return (
                  <li key={b.id} className="p-4 space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-medium text-sm text-stone-900 truncate">
                          {b.productName}
                        </p>
                        <p className="text-xs text-stone-500 mt-0.5 tabular-nums">
                          {formatTimeES(b.createdAt)}
                          {b.baker ? ` · ${b.baker}` : ''}
                        </p>
                      </div>
                      <span
                        className={`text-xs font-medium shrink-0 ${
                          b.status === 'en_venta'
                            ? 'text-emerald-700'
                            : 'text-amber-800'
                        }`}
                      >
                        {batchStatusText(b.status)}
                      </span>
                    </div>

                    <div className="grid grid-cols-3 gap-2 text-xs bg-stone-50 border border-[#ECEAE4] rounded-lg p-2.5">
                      <div>
                        <p className="text-stone-500">Producido</p>
                        <p className="font-mono font-semibold text-stone-900 tabular-nums mt-0.5">
                          {fmtPack(packs)} paq.
                        </p>
                      </div>
                      <div>
                        <p className="text-stone-500">Regalado</p>
                        <p
                          className={`font-mono font-medium tabular-nums mt-0.5 ${
                            b.waste > 0 ? 'text-amber-800' : 'text-stone-600'
                          }`}
                        >
                          {b.waste > 0 ? `${fmtPack(wastePacks)} paq.` : '0 paq.'}
                        </p>
                      </div>
                      <div>
                        <p className="text-stone-500">Precio base</p>
                        <p className="font-mono font-semibold text-stone-900 tabular-nums mt-0.5">
                          {formatDualMoney(batchBaseTotal).primary}
                        </p>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => openEdit(b)}
                        className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-stone-800 bg-stone-100 hover:bg-stone-200 rounded-lg"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                        Regalado / Estado
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(b)}
                        className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-red-700 bg-red-50 border border-red-200/80 hover:bg-red-100 rounded-lg"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Borrar lote
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>

            {/* Desktop table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-xs text-stone-500 bg-stone-50/70 border-b border-[#E6E4DF]">
                    <th className="py-3 px-4 font-medium">Hora</th>
                    <th className="py-3 px-3 font-medium">Tipo de pan</th>
                    <th className="py-3 px-3 font-medium">Responsable</th>
                    <th className="py-3 px-3 font-medium text-right">Producido</th>
                    <th className="py-3 px-3 font-medium text-right">Regalado</th>
                    <th className="py-3 px-3 font-medium text-right">Precio base</th>
                    <th className="py-3 px-3 font-medium">Estado</th>
                    <th className="py-3 px-4 font-medium text-right">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F0EEE9]">
                  {batchesForDate.map((b) => {
                    const prod = state.products.find((p) => p.id === b.productId);
                    const ps = prod ? getPackSize(prod) : 1;
                    const packs = b.quantityProduced / ps;
                    const wastePacks = b.waste / ps;
                    const batchBaseTotal = prod ? getBasePriceUsd(prod) * packs : b.totalCost;
                    return (
                      <tr key={b.id} className="hover:bg-stone-50/60">
                        <td className="py-3 px-4 text-xs text-stone-500 tabular-nums whitespace-nowrap">
                          {formatTimeES(b.createdAt)}
                        </td>
                        <td className="py-3 px-3">
                          <p className="font-medium text-stone-900">{b.productName}</p>
                        </td>
                        <td className="py-3 px-3 text-stone-600">{b.baker || '—'}</td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums font-medium text-stone-900">
                          {fmtPack(packs)} paq.
                        </td>
                        <td
                          className={`py-3 px-3 text-right font-mono tabular-nums ${
                            b.waste > 0 ? 'text-amber-800 font-medium' : 'text-stone-500'
                          }`}
                        >
                          {b.waste > 0 ? `${fmtPack(wastePacks)} paq.` : '0'}
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums text-stone-900">
                          <div>{formatDualMoney(batchBaseTotal).primary}</div>
                          {formatDualMoney(batchBaseTotal).secondary && (
                            <div className="text-[11px] text-stone-500">
                              {formatDualMoney(batchBaseTotal).secondary}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-3 text-xs">
                          <span
                            className={
                              b.status === 'en_venta'
                                ? 'text-emerald-700 font-medium'
                                : 'text-amber-800 font-medium'
                            }
                          >
                            {batchStatusText(b.status)}
                          </span>
                        </td>
                        <td className="py-3 px-4">
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => openEdit(b)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-stone-800 bg-stone-100 hover:bg-stone-200 rounded-md whitespace-nowrap"
                            >
                              <Pencil className="h-3 w-3" />
                              Regalado
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(b)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-red-700 bg-red-50 hover:bg-red-100 rounded-md whitespace-nowrap"
                            >
                              <Trash2 className="h-3 w-3" />
                              Borrar lote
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

      {/* Modal: Registrar nuevo lote */}
      <Modal
        open={createOpen}
        title="Registrar lote de producción"
        subtitle="Registra la cantidad producida para actualizar tu disponibilidad en caja."
        onClose={() => setCreateOpen(false)}
        maxWidthClass="max-w-xl"
      >
        <form onSubmit={handleCreate} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-stone-700 mb-1">
                Tipo de pan *
              </label>
              <select
                value={productId}
                onChange={(e) => handleSelectProduct(e.target.value)}
                required
                className="w-full px-3 py-2 text-sm border border-[#E6E4DF] rounded-lg bg-white focus:border-amber-700 outline-none"
              >
                {state.products.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-stone-700 mb-1">
                Cantidad (paquetes) *
              </label>
              <input
                type="number"
                min="1"
                step="1"
                required
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-[#E6E4DF] rounded-lg focus:border-amber-700 outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-stone-700 mb-1">Fecha</label>
              <input
                type="date"
                value={batchDate}
                onChange={(e) => setBatchDate(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-[#E6E4DF] rounded-lg focus:border-amber-700 outline-none tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-stone-700 mb-1">Panadero</label>
              <input
                type="text"
                value={baker}
                onChange={(e) => setBaker(e.target.value)}
                placeholder="Ej. Carlos"
                className="w-full px-3 py-2 text-sm border border-[#E6E4DF] rounded-lg focus:border-amber-700 outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-stone-700 mb-1">Estado</label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as BatchStatus)}
                className="w-full px-3 py-2 text-sm border border-[#E6E4DF] rounded-lg bg-white focus:border-amber-700 outline-none"
              >
                <option value="en_venta">En venta</option>
                <option value="horneado">Horneado</option>
              </select>
            </div>
          </div>

          {/* Base price calculation preview */}
          <div className="rounded-xl border border-[#E6E4DF] bg-stone-50 p-3.5 space-y-1.5 text-xs">
            <div className="flex items-center justify-between text-stone-600">
              <span>Precio base unitario ({selectedPackSize > 1 ? `paq. ${selectedPackSize}` : '1 pan'})</span>
              <span className="font-mono tabular-nums">
                {formatDualMoney(modalBaseCalc.unitBaseUsd).primary} (
                {formatDualMoney(modalBaseCalc.unitBaseUsd).secondary})
              </span>
            </div>
            <div className="flex items-center justify-between text-stone-600">
              <span>Cantidad producida</span>
              <span className="font-mono tabular-nums">{modalBaseCalc.qtyPacks} paq.</span>
            </div>
            <div className="pt-1.5 border-t border-[#E6E4DF] flex items-center justify-between font-semibold text-stone-900">
              <span>Precio base total</span>
              <span className="font-mono tabular-nums">
                {formatDualMoney(modalBaseCalc.totalBaseUsd).primary}{' '}
                <span className="font-normal text-stone-500">
                  ({formatDualMoney(modalBaseCalc.totalBaseUsd).secondary})
                </span>
              </span>
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#ECEAE4]">
            <button
              type="button"
              onClick={() => setCreateOpen(false)}
              className="px-4 py-2 text-sm font-medium text-stone-700 hover:bg-stone-100 rounded-lg"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-sm font-medium text-white bg-stone-900 hover:bg-stone-800 rounded-lg"
            >
              Registrar lote
            </button>
          </div>
        </form>
      </Modal>

      {/* Edit modal */}
      <Modal
        open={Boolean(editingBatch)}
        title="Actualizar lote"
        subtitle={editingBatch ? editingBatch.productName : undefined}
        onClose={() => setEditingBatch(null)}
        maxWidthClass="max-w-md"
      >
        {editingBatch && (
          <form onSubmit={handleSaveEdit} className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-stone-700 mb-1">
                  Regalado (paq.)
                </label>
                <input
                  type="number"
                  min="0"
                  step="0.5"
                  value={editWaste}
                  onChange={(e) => setEditWaste(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-[#E6E4DF] rounded-lg focus:border-amber-700 outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-stone-700 mb-1">
                  Sobrantes (paq.)
                </label>
                <input
                  type="number"
                  min="0"
                  step="0.5"
                  value={editLeftover}
                  onChange={(e) => setEditLeftover(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-[#E6E4DF] rounded-lg focus:border-amber-700 outline-none"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-stone-700 mb-1">
                Estado del lote
              </label>
              <select
                value={editStatus}
                onChange={(e) => setEditStatus(e.target.value as BatchStatus)}
                className="w-full px-3 py-2 text-sm border border-[#E6E4DF] rounded-lg bg-white focus:border-amber-700 outline-none"
              >
                <option value="en_venta">En venta</option>
                <option value="horneado">Horneado</option>
                <option value="cerrado">Cerrado</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-stone-700 mb-1">
                Notas (opcional)
              </label>
              <input
                type="text"
                value={editNotes}
                onChange={(e) => setEditNotes(e.target.value)}
                placeholder="Ej. Ajuste de horneado"
                className="w-full px-3 py-2 text-sm border border-[#E6E4DF] rounded-lg focus:border-amber-700 outline-none"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-[#ECEAE4]">
              <button
                type="button"
                onClick={() => setEditingBatch(null)}
                className="px-4 py-2 text-xs font-medium text-stone-700 hover:bg-stone-100 rounded-lg"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-xs font-semibold text-white bg-stone-900 hover:bg-stone-800 rounded-lg"
              >
                Guardar
              </button>
            </div>
          </form>
        )}
      </Modal>

      {/* Delete batch dialog */}
      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Borrar lote de producción"
        description={
          deleteTarget
            ? `¿Deseas borrar el lote de ${fmtPack(deleteTargetPacks)} paq. de ${deleteTarget.productName} (${formatTimeES(deleteTarget.createdAt)})?`
            : ''
        }
        confirmLabel="Borrar lote"
        onConfirm={() => {
          if (deleteTarget) deleteBatch(deleteTarget.id, false);
        }}
        onClose={() => setDeleteTarget(null)}
      />
    </div>
  );
};
