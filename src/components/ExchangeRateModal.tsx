import React, { useEffect, useMemo, useState } from 'react';
import { ArrowLeftRight, Percent } from 'lucide-react';
import { useBakery } from '../context/BakeryContext';
import {
  formatInputUsd,
  formatMoney,
  formatRateMoney,
  formatTimeES,
} from '../utils/format';
import { Modal } from './ConfirmModal';

interface ExchangeRateModalProps {
  open: boolean;
  onClose: () => void;
}

interface DraftPriceRow {
  id: string;
  name: string;
  packSize: number;
  usd: string;
  bs: string;
  retailEdited?: 'bs' | 'usd';
  wholesaleUsd: string;
  wholesaleBs: string;
  wholesaleEdited?: 'bs' | 'usd';
  packCostUsd: number;
}

function toFixedInput(val: number, decimals = 2): string {
  if (!Number.isFinite(val)) return '0.00';
  return val.toFixed(decimals);
}

export const ExchangeRateModal: React.FC<ExchangeRateModalProps> = ({
  open,
  onClose,
}) => {
  const { state, getPackSize, getBasePriceUsd, bulkUpdatePricesAndRate } = useBakery();
  const sym = state.settings.currencySymbol || '$';
  const bsSym = state.settings.secondarySymbol || 'Bs.';

  const [rateInput, setRateInput] = useState(String(state.settings.exchangeRate || 60));
  const [percentInput, setPercentInput] = useState('');
  const [priceTab, setPriceTab] = useState<'detal' | 'mayor'>('detal');
  const [rows, setRows] = useState<DraftPriceRow[]>([]);

  useEffect(() => {
    if (!open) return;
    const rate = Math.max(0.01, state.settings.exchangeRate || 60);
    setRateInput(String(rate));
    setPercentInput('');
    setPriceTab('detal');
    setRows(
      state.products.map((p) => {
        const hasWholesale = typeof p.wholesalePrice === 'number' && p.wholesalePrice > 0;
        return {
          id: p.id,
          name: p.name,
          packSize: getPackSize(p),
          usd: formatInputUsd(p.price, 2, 6),
          bs: toFixedInput(p.price * rate, 2),
          wholesaleUsd: hasWholesale ? formatInputUsd(p.wholesalePrice!, 2, 6) : '',
          wholesaleBs: hasWholesale ? toFixedInput(p.wholesalePrice! * rate, 2) : '',
          packCostUsd: getBasePriceUsd(p),
        };
      })
    );
  }, [open, state.products, state.settings.exchangeRate, getBasePriceUsd, getPackSize]);

  const parsedRate = useMemo(() => {
    const n = parseFloat(rateInput.replace(',', '.'));
    return Number.isFinite(n) && n > 0 ? n : state.settings.exchangeRate || 60;
  }, [rateInput, state.settings.exchangeRate]);

  function handleRateChange(nextRateStr: string) {
    setRateInput(nextRateStr);
    const r = parseFloat(nextRateStr.replace(',', '.'));
    if (!Number.isFinite(r) || r <= 0) return;
    setRows((prev) =>
      prev.map((row) => {
        const usdNum = parseFloat(row.usd.replace(',', '.')) || 0;
        const wUsdNum = parseFloat(row.wholesaleUsd.replace(',', '.'));
        return {
          ...row,
          bs: toFixedInput(usdNum * r, 2),
          wholesaleBs:
            row.wholesaleUsd.trim() !== '' && Number.isFinite(wUsdNum) && wUsdNum > 0
              ? toFixedInput(wUsdNum * r, 2)
              : row.wholesaleBs,
        };
      })
    );
  }

  function handleUsdChange(id: string, nextUsdStr: string) {
    const usdNum = parseFloat(nextUsdStr.replace(',', '.'));
    setRows((prev) =>
      prev.map((row) => {
        if (row.id !== id) return row;
        if (priceTab === 'mayor') {
          if (nextUsdStr.trim() === '') {
            return { ...row, wholesaleUsd: '', wholesaleBs: '', wholesaleEdited: 'usd' };
          }
          return {
            ...row,
            wholesaleUsd: nextUsdStr,
            wholesaleEdited: 'usd',
            wholesaleBs:
              Number.isFinite(usdNum) && usdNum >= 0
                ? toFixedInput(usdNum * parsedRate, 2)
                : row.wholesaleBs,
          };
        }
        return {
          ...row,
          usd: nextUsdStr,
          retailEdited: 'usd',
          bs:
            Number.isFinite(usdNum) && usdNum >= 0
              ? toFixedInput(usdNum * parsedRate, 2)
              : row.bs,
        };
      })
    );
  }

  function handleBsChange(id: string, nextBsStr: string) {
    const bsNum = parseFloat(nextBsStr.replace(',', '.'));
    setRows((prev) =>
      prev.map((row) => {
        if (row.id !== id) return row;
        if (priceTab === 'mayor') {
          if (nextBsStr.trim() === '') {
            return { ...row, wholesaleBs: '', wholesaleUsd: '', wholesaleEdited: 'bs' };
          }
          return {
            ...row,
            wholesaleBs: nextBsStr,
            wholesaleEdited: 'bs',
            wholesaleUsd:
              Number.isFinite(bsNum) && bsNum >= 0 && parsedRate > 0
                ? formatInputUsd(bsNum / parsedRate, 2, 6)
                : row.wholesaleUsd,
          };
        }
        return {
          ...row,
          bs: nextBsStr,
          retailEdited: 'bs',
          usd:
            Number.isFinite(bsNum) && bsNum >= 0 && parsedRate > 0
              ? formatInputUsd(bsNum / parsedRate, 2, 6)
              : row.usd,
        };
      })
    );
  }

  function applyPercent(pctValue: number) {
    if (!Number.isFinite(pctValue)) return;
    const factor = 1 + pctValue / 100;
    if (factor <= 0) return;
    setRows((prev) =>
      prev.map((row) => {
        if (priceTab === 'mayor') {
          if (row.wholesaleUsd.trim() === '') return row;
          const currentW = parseFloat(row.wholesaleUsd.replace(',', '.')) || 0;
          if (currentW <= 0) return row;
          const nextW = Math.max(0, Math.round(currentW * factor * 1_000_000) / 1_000_000);
          return {
            ...row,
            wholesaleUsd: formatInputUsd(nextW, 2, 6),
            wholesaleBs: toFixedInput(nextW * parsedRate, 2),
            wholesaleEdited: 'usd',
          };
        }
        const currentUsd = parseFloat(row.usd.replace(',', '.')) || 0;
        const nextUsd = Math.max(0, Math.round(currentUsd * factor * 1_000_000) / 1_000_000);
        return {
          ...row,
          usd: formatInputUsd(nextUsd, 2, 6),
          bs: toFixedInput(nextUsd * parsedRate, 2),
          retailEdited: 'usd',
        };
      })
    );
    setPercentInput('');
  }

  function handleSave(e: React.FormEvent) {
    e.preventDefault();
    const rateNum = parseFloat(rateInput.replace(',', '.'));
    if (!Number.isFinite(rateNum) || rateNum <= 0) return;

    const updates = rows.map((row) => {
      const usdVal = parseFloat(row.usd.replace(',', '.'));
      const bsVal = parseFloat(row.bs.replace(',', '.'));
      const finalRetailUsd =
        row.retailEdited === 'bs' && Number.isFinite(bsVal) && bsVal >= 0
          ? bsVal / rateNum
          : Number.isFinite(usdVal) && usdVal >= 0
          ? usdVal
          : 0;

      const wUsdVal = parseFloat(row.wholesaleUsd.replace(',', '.'));
      const wBsVal = parseFloat(row.wholesaleBs.replace(',', '.'));
      const finalWholesaleUsd =
        row.wholesaleUsd.trim() === '' && row.wholesaleBs.trim() === ''
          ? null
          : row.wholesaleEdited === 'bs' && Number.isFinite(wBsVal) && wBsVal > 0
          ? wBsVal / rateNum
          : Number.isFinite(wUsdVal) && wUsdVal > 0
          ? wUsdVal
          : null;

      return {
        id: row.id,
        price: finalRetailUsd,
        wholesalePrice: finalWholesaleUsd,
      };
    });

    bulkUpdatePricesAndRate(rateNum, updates);
    onClose();
  }

  return (
    <Modal
      open={open}
      title="Tasa del día y precios ($ / Bs.)"
      subtitle={
        state.settings.rateUpdatedAt
          ? `Última actualización: ${formatTimeES(state.settings.rateUpdatedAt)} · Edita en dólares o bolívares y el otro se calcula solo.`
          : 'Edita la tasa del día y los precios en dólares o bolívares; el cambio aplica en toda la panadería.'
      }
      onClose={onClose}
      maxWidthClass="max-w-2xl"
    >
      <form onSubmit={handleSave} className="space-y-5">
        {/* Daily Rate box */}
        <div className="rounded-xl bg-stone-50 border border-[#E6E4DF] p-4 grid grid-cols-1 sm:grid-cols-12 gap-4 items-end">
          <div className="sm:col-span-5">
            <label className="block text-xs font-medium text-stone-700 mb-1">
              Tasa del día ({bsSym} por 1 {sym}) *
            </label>
            <div className="relative">
              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-mono text-stone-500">
                {bsSym}
              </span>
              <input
                type="number"
                min="0.01"
                step="any"
                required
                value={rateInput}
                onChange={(e) => handleRateChange(e.target.value)}
                className="w-full pl-11 pr-3 py-2.5 text-lg font-mono font-semibold tabular-nums bg-white border border-[#D6D3CD] rounded-lg focus:border-amber-700 outline-none"
              />
            </div>
          </div>

          <div className="sm:col-span-7 space-y-1.5">
            <label className="block text-xs font-medium text-stone-600">
              Ajuste masivo en {sym} ({priceTab === 'mayor' ? 'mayor' : 'detal'}, opcional)
            </label>
            <div className="flex flex-wrap items-center gap-1.5">
              {[-5, 5, 10, 15].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => applyPercent(preset)}
                  className="px-2.5 py-2 text-xs font-medium font-mono text-stone-800 bg-white border border-[#E6E4DF] hover:bg-stone-100 rounded-lg tabular-nums"
                >
                  {preset > 0 ? `+${preset}%` : `${preset}%`}
                </button>
              ))}
              <div className="flex items-center gap-1 flex-1 min-w-[120px]">
                <div className="relative flex-1">
                  <input
                    type="number"
                    step="0.5"
                    value={percentInput}
                    onChange={(e) => setPercentInput(e.target.value)}
                    placeholder="%"
                    className="w-full pl-2.5 pr-6 py-2 text-xs font-mono bg-white border border-[#E6E4DF] rounded-lg focus:border-amber-700 outline-none tabular-nums"
                  />
                  <Percent className="h-3 w-3 text-stone-400 absolute right-2 top-1/2 -translate-y-1/2" />
                </div>
                <button
                  type="button"
                  onClick={() => applyPercent(parseFloat(percentInput))}
                  className="px-2.5 py-2 text-xs font-medium text-stone-900 bg-stone-200 hover:bg-stone-300 rounded-lg whitespace-nowrap"
                >
                  Aplicar
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Editable dual-currency product prices table */}
        <div>
          <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
            <div className="flex items-center gap-2.5">
              <div className="inline-flex items-center gap-1 p-0.5 bg-stone-200/70 rounded-lg">
                <button
                  type="button"
                  onClick={() => setPriceTab('detal')}
                  className={`px-3 py-1 text-xs font-medium rounded-md transition-colors ${
                    priceTab === 'detal'
                      ? 'bg-white text-amber-900 shadow-sm'
                      : 'text-stone-600 hover:text-stone-900'
                  }`}
                >
                  Al detal
                </button>
                <button
                  type="button"
                  onClick={() => setPriceTab('mayor')}
                  className={`px-3 py-1 text-xs font-medium rounded-md transition-colors ${
                    priceTab === 'mayor'
                      ? 'bg-white text-stone-900 shadow-sm'
                      : 'text-stone-600 hover:text-stone-900'
                  }`}
                >
                  Al mayor
                </button>
              </div>
              <h3 className="hidden sm:flex text-xs font-medium text-stone-500 items-center gap-1">
                <ArrowLeftRight className="h-3 w-3 text-amber-700" />
                {priceTab === 'mayor' ? 'Precios al mayor' : 'Precios al público'}
              </h3>
            </div>
            <span className="text-[11px] text-stone-500 font-mono tabular-nums">
              1 {sym} = {formatRateMoney(parsedRate, bsSym)}
            </span>
          </div>

          <div className="border border-[#E6E4DF] rounded-xl overflow-hidden">
            <div className="grid grid-cols-12 gap-2 px-3 py-2 bg-stone-50 border-b border-[#E6E4DF] text-[11px] font-medium text-stone-500">
              <span className="col-span-5">Producto</span>
              <span className="col-span-4 text-right">
                {priceTab === 'mayor' ? `Mayor (${bsSym})` : `Precio (${bsSym})`}
              </span>
              <span className="col-span-3 text-right">Ref. ({sym})</span>
            </div>

            <div className="divide-y divide-[#F0EEE9] max-h-[300px] overflow-y-auto">
              {rows.map((row) => {
                const activeUsdStr = priceTab === 'mayor' ? row.wholesaleUsd : row.usd;
                const activeBsStr = priceTab === 'mayor' ? row.wholesaleBs : row.bs;
                const usdNum = parseFloat(activeUsdStr.replace(',', '.'));
                const hasPrice = Number.isFinite(usdNum) && usdNum > 0;
                const costBs = row.packCostUsd * parsedRate;
                const marginPct = hasPrice
                  ? ((usdNum - row.packCostUsd) / usdNum) * 100
                  : 0;
                return (
                  <div
                    key={row.id}
                    className="grid grid-cols-12 gap-2 px-3 py-2.5 items-center"
                  >
                    <div className="col-span-5 min-w-0">
                      <p className="text-sm font-medium text-stone-900 truncate">
                        {row.name}
                        {row.packSize > 1 && (
                          <span className="ml-1.5 text-[11px] font-normal text-stone-500">
                            (paq. {row.packSize})
                          </span>
                        )}
                      </p>
                      <p
                        className={`text-[11px] tabular-nums ${
                          !hasPrice && priceTab === 'mayor'
                            ? 'text-stone-400'
                            : marginPct >= 45
                            ? 'text-emerald-700'
                            : marginPct >= 25
                            ? 'text-amber-800'
                            : 'text-red-700'
                        }`}
                      >
                        Costo {formatMoney(costBs, bsSym)} ({formatMoney(row.packCostUsd, sym)})
                        {hasPrice ? ` · ${marginPct.toFixed(0)}%` : priceTab === 'mayor' ? ' · Sin definir' : ''}
                      </p>
                    </div>

                    <div className="col-span-4">
                      <div className="relative">
                        <span className="absolute left-2 top-1/2 -translate-y-1/2 text-[11px] font-mono text-stone-400">
                          {bsSym}
                        </span>
                        <input
                          type="number"
                          min="0"
                          step="any"
                          value={activeBsStr}
                          placeholder={priceTab === 'mayor' ? 'Sin definir' : undefined}
                          onChange={(e) => handleBsChange(row.id, e.target.value)}
                          className={`w-full pl-8 pr-2 py-1.5 text-right text-sm font-mono font-semibold tabular-nums border rounded-lg outline-none placeholder:font-sans placeholder:font-normal placeholder:text-[11px] placeholder:text-stone-400 ${
                            priceTab === 'mayor'
                              ? 'text-stone-900 border-[#D6D3CD] bg-stone-50/70 focus:border-stone-700 focus:bg-white'
                              : 'text-amber-900 border-[#E6E4DF] bg-amber-50/30 focus:border-amber-700 focus:bg-white'
                          }`}
                        />
                      </div>
                    </div>

                    <div className="col-span-3">
                      <div className="relative">
                        <span className="absolute left-2 top-1/2 -translate-y-1/2 text-xs font-mono text-stone-400">
                          {sym}
                        </span>
                        <input
                          type="number"
                          min="0"
                          step="any"
                          value={activeUsdStr}
                          placeholder={priceTab === 'mayor' ? '0.00' : undefined}
                          onChange={(e) => handleUsdChange(row.id, e.target.value)}
                          className="w-full pl-5 pr-2 py-1.5 text-right text-xs font-mono text-stone-600 tabular-nums border border-[#E6E4DF] rounded-lg focus:border-amber-700 focus:text-stone-900 outline-none placeholder:text-stone-300"
                        />
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#ECEAE4]">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-sm font-medium text-stone-700 hover:bg-stone-100 rounded-lg"
          >
            Cancelar
          </button>
          <button
            type="submit"
            className="px-5 py-2 text-sm font-semibold text-white bg-amber-700 hover:bg-amber-800 rounded-lg transition-colors"
          >
            Guardar tasa y precios
          </button>
        </div>
      </form>
    </Modal>
  );
};
