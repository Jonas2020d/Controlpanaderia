import React, { useMemo, useState } from 'react';
import {
  ArrowLeftRight,
  Banknote,
  CheckCircle2,
  ChevronDown,
  CreditCard,
  MessageCircle,
  Minus,
  Plus,
  Search,
  Send,
  ShoppingCart,
  Smartphone,
  UserCheck,
  Users,
} from 'lucide-react';
import { useBakery } from '../../context/BakeryContext';
import { CreditItemDetail, PaymentMethod, ProductCategory, Sale } from '../../types';
import {
  buildFiadoReminderMessage,
  formatDateES,
  formatRateMoney,
  formatTimeES,
  getTodayISO,
  getWhatsAppUrl,
  paymentMethodLabel,
  roundUsd6,
} from '../../utils/format';
import { Modal } from '../ConfirmModal';
import { ProductVisual } from '../ProductVisual';

type PosTab = 'venta' | 'caja';

interface CartLine {
  productId: string;
  quantity: number;
  useWholesale?: boolean;
}

interface PosViewProps {
  onOpenRateModal?: () => void;
}

export const PosView: React.FC<PosViewProps> = ({ onOpenRateModal }) => {
  const {
    state,
    getPackSize,
    getAvailableStockToday,
    registerSale,
    registerCashClosing,
    formatDualMoney,
    pushToast,
  } = useBakery();
  const sym = state.settings.currencySymbol;
  const bsSym = state.settings.secondarySymbol || 'Bs.';
  const today = getTodayISO();

  const [tab, setTab] = useState<PosTab>('venta');
  const [catFilter, setCatFilter] = useState<'Todos' | ProductCategory>('Todos');

  // Cart & Checkout
  const [saleMode, setSaleMode] = useState<'detal' | 'mayor'>('detal');
  const [cart, setCart] = useState<CartLine[]>([]);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('efectivo');
  const [amountReceived, setAmountReceived] = useState('');
  const [reference, setReference] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [savedClientsOpen, setSavedClientsOpen] = useState(false);
  const [clientSearch, setClientSearch] = useState('');
  const [mobileCartOpen, setMobileCartOpen] = useState(false);
  const [lastReceipt, setLastReceipt] = useState<Sale | null>(null);

  // Cash Closing state
  const [closingDate, setClosingDate] = useState(today);
  const [openingCash, setOpeningCash] = useState(
    String(state.settings.defaultOpeningCash ?? 40)
  );
  const [countedCash, setCountedCash] = useState('');
  const [responsible, setResponsible] = useState('');
  const [closingNotes, setClosingNotes] = useState('');

  const activeProducts = useMemo(
    () =>
      state.products.filter(
        (p) => p.active && (catFilter === 'Todos' || p.category === catFilter)
      ),
    [catFilter, state.products]
  );

  const cartDetails = useMemo(() => {
    const lines = cart
      .map((line) => {
        const p = state.products.find((item) => item.id === line.productId);
        if (!p) return null;
        const hasWholesale = typeof p.wholesalePrice === 'number' && p.wholesalePrice > 0;
        const appliedWholesale = Boolean(line.useWholesale && hasWholesale);
        const unitPrice = appliedWholesale ? p.wholesalePrice! : p.price;
        return {
          product: p,
          quantity: line.quantity,
          hasWholesale,
          appliedWholesale,
          unitPrice,
          subtotal: roundUsd6(unitPrice * line.quantity),
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);
    const total = roundUsd6(lines.reduce((s, l) => s + l.subtotal, 0));
    const itemCount = lines.reduce((s, l) => s + l.quantity, 0);
    return { lines, total, itemCount };
  }, [cart, state.products]);

  const rate = Math.max(0.01, state.settings.exchangeRate || 60);
  const receivedBsNum = parseFloat(amountReceived.replace(',', '.'));
  const receivedUsdEquiv = Number.isFinite(receivedBsNum) ? receivedBsNum / rate : NaN;
  const changeAmount =
    paymentMethod === 'efectivo' && Number.isFinite(receivedUsdEquiv)
      ? roundUsd6(receivedUsdEquiv - cartDetails.total)
      : 0;
  const dualTotal = formatDualMoney(cartDetails.total);

  const savedCreditCustomers = useMemo(() => {
    const map = new Map<
      string,
      {
        key: string;
        name: string;
        phone: string;
        pendingUsd: number;
        pendingBreads: string[];
        pendingItems: CreditItemDetail[];
        totalOrders: number;
        lastCreatedAt: string;
      }
    >();

    const mergePendingItems = (
      target: CreditItemDetail[],
      added: CreditItemDetail[]
    ) => {
      for (const item of added) {
        const key = item.productId
          ? `pid:${item.productId}`
          : `name:${item.name.trim().toLowerCase()}`;
        const found = target.find((t) =>
          (t.productId ? `pid:${t.productId}` : `name:${t.name.trim().toLowerCase()}`) ===
          key
        );
        if (found) {
          found.quantity = Math.round((found.quantity + item.quantity) * 1000) / 1000;
          found.amountUsd = Math.round((found.amountUsd + item.amountUsd) * 1_000_000) / 1_000_000;
        } else {
          target.push({ ...item });
        }
      }
    };

    const allCredits = [...(state.credits || [])].sort((a, b) =>
      b.createdAt.localeCompare(a.createdAt)
    );
    for (const c of allCredits) {
      const cleanName = c.customerName.trim();
      if (!cleanName) continue;
      const key = cleanName.toLowerCase();
      const existing = map.get(key);
      if (!existing) {
        const pItems: CreditItemDetail[] = [];
        if (c.status === 'pendiente' && c.items && c.items.length > 0) {
          mergePendingItems(pItems, c.items);
        }
        map.set(key, {
          key,
          name: cleanName,
          phone: c.customerPhone?.trim() || '',
          pendingUsd: c.status === 'pendiente' ? c.amountUsd : 0,
          pendingBreads:
            c.status === 'pendiente' && c.breadSummary ? [c.breadSummary] : [],
          pendingItems: pItems,
          totalOrders: 1,
          lastCreatedAt: c.createdAt,
        });
      } else {
        existing.totalOrders += 1;
        if (c.status === 'pendiente') {
          existing.pendingUsd += c.amountUsd;
          if (c.breadSummary) {
            existing.pendingBreads.push(c.breadSummary);
          }
          if (c.items && c.items.length > 0) {
            mergePendingItems(existing.pendingItems, c.items);
          }
        }
        if (!existing.phone && c.customerPhone?.trim()) {
          existing.phone = c.customerPhone.trim();
        }
      }
    }

    for (const s of state.sales) {
      if (s.paymentMethod !== 'fiado' || s.status === 'anulada') continue;
      const cleanName = (s.customerName || '').trim();
      if (!cleanName) continue;
      const key = cleanName.toLowerCase();
      const existing = map.get(key);
      if (!existing) {
        map.set(key, {
          key,
          name: cleanName,
          phone: s.customerPhone?.trim() || '',
          pendingUsd: 0,
          pendingBreads: [],
          pendingItems: [],
          totalOrders: 1,
          lastCreatedAt: s.createdAt,
        });
      } else if (!existing.phone && s.customerPhone?.trim()) {
        existing.phone = s.customerPhone.trim();
      }
    }

    return Array.from(map.values()).sort((a, b) =>
      a.name.localeCompare(b.name, 'es')
    );
  }, [state.credits, state.sales]);

  const filteredSavedCustomers = useMemo(() => {
    const q = clientSearch.trim().toLowerCase();
    if (!q) return savedCreditCustomers;
    return savedCreditCustomers.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.phone.toLowerCase().includes(q)
    );
  }, [clientSearch, savedCreditCustomers]);

  function switchSaleMode(nextMode: 'detal' | 'mayor') {
    setSaleMode(nextMode);
    setCart((prev) =>
      prev.map((l) => ({ ...l, useWholesale: nextMode === 'mayor' }))
    );
  }

  function addToCart(productId: string) {
    setCart((prev) => {
      const existing = prev.find((l) => l.productId === productId);
      if (existing) {
        return prev.map((l) =>
          l.productId === productId ? { ...l, quantity: l.quantity + 1 } : l
        );
      }
      return [
        ...prev,
        { productId, quantity: 1, useWholesale: saleMode === 'mayor' },
      ];
    });
  }

  function toggleLineWholesale(productId: string) {
    setCart((prev) =>
      prev.map((l) =>
        l.productId === productId ? { ...l, useWholesale: !l.useWholesale } : l
      )
    );
  }

  function updateCartQty(productId: string, delta: number) {
    setCart((prev) =>
      prev
        .map((l) =>
          l.productId === productId ? { ...l, quantity: l.quantity + delta } : l
        )
        .filter((l) => l.quantity > 0)
    );
  }

  function clearCart() {
    setCart([]);
    setAmountReceived('');
    setReference('');
    setCustomerName('');
    setCustomerPhone('');
    setSavedClientsOpen(false);
    setClientSearch('');
  }

  function handleCheckout() {
    if (cartDetails.lines.length === 0) return;
    if (paymentMethod === 'fiado' && !customerName.trim()) {
      pushToast('Escribe el nombre del cliente para registrar el pan fiado.', 'warning');
      return;
    }
    const sale = registerSale({
      items: cart,
      paymentMethod,
      amountReceived:
        paymentMethod === 'efectivo' && Number.isFinite(receivedUsdEquiv)
          ? roundUsd6(receivedUsdEquiv)
          : undefined,
      reference:
        paymentMethod === 'pago_movil' || paymentMethod === 'punto'
          ? reference
          : undefined,
      customerName: customerName || undefined,
      customerPhone: paymentMethod === 'fiado' ? customerPhone || undefined : undefined,
    });
    if (sale) {
      setLastReceipt(sale);
      clearCart();
      setMobileCartOpen(false);
    }
  }

  // Cash register calculations for closingDate
  const cashSummary = useMemo(() => {
    const daySales = state.sales.filter(
      (s) => s.date === closingDate && s.status === 'completada'
    );
    const salesCash = roundUsd6(
      daySales
        .filter((s) => s.paymentMethod === 'efectivo')
        .reduce((acc, s) => acc + s.total, 0)
    );
    const salesPagoMovil = roundUsd6(
      daySales
        .filter((s) => s.paymentMethod === 'pago_movil')
        .reduce((acc, s) => acc + s.total, 0)
    );
    const salesPunto = roundUsd6(
      daySales
        .filter((s) => s.paymentMethod === 'punto')
        .reduce((acc, s) => acc + s.total, 0)
    );
    const salesFiado = roundUsd6(
      daySales
        .filter((s) => s.paymentMethod === 'fiado')
        .reduce((acc, s) => acc + s.total, 0)
    );
    const totalSales = roundUsd6(salesCash + salesPagoMovil + salesPunto);
    const openVal = Math.max(0, parseFloat(openingCash.replace(',', '.')) || 0);
    const expectedCash = roundUsd6(openVal + salesCash);
    const countedVal =
      countedCash === ''
        ? expectedCash
        : Math.max(0, parseFloat(countedCash.replace(',', '.')) || 0);
    const difference = roundUsd6(countedVal - expectedCash);

    return {
      count: daySales.length,
      salesCash,
      salesPagoMovil,
      salesPunto,
      salesFiado,
      totalSales,
      openVal,
      expectedCash,
      countedVal,
      difference,
    };
  }, [closingDate, countedCash, openingCash, state.sales]);

  function handleSaveClosing(e: React.FormEvent) {
    e.preventDefault();
    registerCashClosing({
      date: closingDate,
      openingCash: cashSummary.openVal,
      countedCash: cashSummary.countedVal,
      responsible,
      notes: closingNotes,
    });
    setCountedCash('');
    setClosingNotes('');
  }

  const cartPanelContent = (
    <div className="flex flex-col h-full">
      <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#ECEAE4]">
        <div className="flex items-center gap-2 min-w-0">
          <h3 className="font-display text-base font-semibold text-stone-900 truncate">
            Orden ({cartDetails.itemCount})
          </h3>
          <div className="inline-flex items-center p-0.5 bg-stone-100 border border-[#E6E4DF] rounded-md shrink-0">
            <button
              type="button"
              onClick={() => switchSaleMode('detal')}
              className={`px-2 py-0.5 text-[11px] font-medium rounded transition-colors ${
                saleMode === 'detal'
                  ? 'bg-white text-amber-900 shadow-xs'
                  : 'text-stone-500 hover:text-stone-900'
              }`}
            >
              Detal
            </button>
            <button
              type="button"
              onClick={() => switchSaleMode('mayor')}
              className={`px-2 py-0.5 text-[11px] font-medium rounded transition-colors ${
                saleMode === 'mayor'
                  ? 'bg-stone-900 text-white shadow-xs'
                  : 'text-stone-500 hover:text-stone-900'
              }`}
            >
              Mayor
            </button>
          </div>
        </div>
        {cart.length > 0 && (
          <button
            type="button"
            onClick={clearCart}
            className="text-xs text-stone-500 hover:text-red-700 shrink-0"
          >
            Vaciar
          </button>
        )}
      </div>

      {cartDetails.lines.length === 0 ? (
        <div className="py-10 text-center text-sm text-stone-500 flex-1 flex flex-col items-center justify-center">
          <ShoppingCart className="h-6 w-6 text-stone-300 mb-2" />
          <p>Toca un producto para agregarlo a la venta.</p>
        </div>
      ) : (
        <ul className="divide-y divide-[#F0EEE9] my-2 max-h-60 lg:max-h-[300px] overflow-y-auto flex-1">
          {cartDetails.lines.map(
            ({ product, quantity, hasWholesale, appliedWholesale, unitPrice, subtotal }) => {
              const pack = getPackSize(product);
              return (
                <li key={product.id} className="py-2.5 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-stone-900 truncate">
                      {product.name}
                      {pack > 1 && (
                        <span className="ml-1 text-[11px] font-normal text-stone-500">
                          (paq. {pack})
                        </span>
                      )}
                    </p>
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <p className="text-xs text-stone-500 font-mono tabular-nums">
                        {formatDualMoney(unitPrice).primary}{' '}
                        <span className="text-[10px] text-stone-400">
                          ({formatDualMoney(unitPrice).secondary})
                        </span>
                      </p>
                      {hasWholesale && (
                        <button
                          type="button"
                          onClick={() => toggleLineWholesale(product.id)}
                          className={`text-[10px] font-medium px-1.5 py-0.5 rounded border transition-colors ${
                            appliedWholesale
                              ? 'bg-stone-900 text-white border-stone-900'
                              : 'bg-white text-stone-600 border-[#E6E4DF] hover:border-stone-400'
                          }`}
                          title="Cambiar entre precio al detal y al mayor"
                        >
                          {appliedWholesale ? 'Mayor' : 'Detal'}
                        </button>
                      )}
                    </div>
                  </div>
              <div className="flex items-center gap-2 shrink-0">
                <div className="inline-flex items-center border border-[#E6E4DF] rounded-lg">
                  <button
                    type="button"
                    onClick={() => updateCartQty(product.id, -1)}
                    className="h-7 w-7 flex items-center justify-center text-stone-600 hover:bg-stone-100 rounded-l-lg"
                    aria-label="Restar uno"
                  >
                    <Minus className="h-3 w-3" />
                  </button>
                  <span className="w-7 text-center text-xs font-mono font-semibold tabular-nums">
                    {quantity}
                  </span>
                  <button
                    type="button"
                    onClick={() => updateCartQty(product.id, 1)}
                    className="h-7 w-7 flex items-center justify-center text-stone-600 hover:bg-stone-100 rounded-r-lg"
                    aria-label="Sumar uno"
                  >
                    <Plus className="h-3 w-3" />
                  </button>
                </div>
                <span className="w-22 text-right font-mono text-xs font-semibold text-stone-900 tabular-nums">
                  {formatDualMoney(subtotal).primary}
                  <span className="block text-[10px] font-normal text-stone-400">
                    {formatDualMoney(subtotal).secondary}
                  </span>
                </span>
              </div>
            </li>
              );
            }
          )}
        </ul>
      )}

      {/* Payment method */}
      <div className="pt-3 border-t border-[#ECEAE4] space-y-3">
        <div>
          <p className="text-xs font-medium text-stone-600 mb-1.5">Método de pago</p>
          <div className="grid grid-cols-4 gap-1.5">
            {([
              ['efectivo', 'Efectivo', Banknote],
              ['pago_movil', 'Pago móvil', Smartphone],
              ['punto', 'Punto', CreditCard],
              ['fiado', 'Fiado', UserCheck],
            ] as const).map(([key, label, Icon]) => (
              <button
                key={key}
                type="button"
                onClick={() => setPaymentMethod(key)}
                className={`py-2 px-1 rounded-lg border text-[11px] font-medium flex flex-col items-center gap-1 transition-colors ${
                  paymentMethod === key
                    ? key === 'fiado'
                      ? 'bg-amber-800 text-white border-amber-800'
                      : 'bg-stone-900 text-white border-stone-900'
                    : 'bg-white text-stone-700 border-[#E6E4DF] hover:bg-stone-50'
                }`}
              >
                <Icon className="h-4 w-4" />
                <span className="whitespace-nowrap">{label}</span>
              </button>
            ))}
          </div>
        </div>

        {paymentMethod === 'efectivo' ? (
          <>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[11px] text-stone-500 mb-1">
                  Recibido ({bsSym})
                </label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={amountReceived}
                  onChange={(e) => setAmountReceived(e.target.value)}
                  placeholder={(cartDetails.total * rate).toFixed(2)}
                  className="w-full px-2.5 py-1.5 text-sm font-mono tabular-nums border border-[#E6E4DF] rounded-lg focus:border-amber-700 outline-none"
                />
              </div>
              <div>
                <p className="text-[11px] text-stone-500 mb-1">Vuelto</p>
                <div className="px-2.5 py-1.5 text-xs font-mono tabular-nums bg-stone-50 border border-[#E6E4DF] rounded-lg text-stone-900">
                  {formatDualMoney(Math.max(0, changeAmount)).primary}
                </div>
              </div>
            </div>
            <input
              type="text"
              value={customerName}
              onChange={(e) => setCustomerName(e.target.value)}
              placeholder="Cliente (opcional)"
              className="w-full px-2.5 py-1.5 text-xs border border-[#E6E4DF] rounded-lg focus:border-amber-700 outline-none"
            />
          </>
        ) : paymentMethod === 'fiado' ? (
          <div className="space-y-2 rounded-lg bg-amber-50/60 border border-amber-200/80 p-2.5">
            <div>
              <div className="flex items-center justify-between gap-2 mb-1">
                <label className="block text-[11px] font-medium text-amber-950">
                  Nombre del cliente *
                </label>
                <button
                  type="button"
                  onClick={() => setSavedClientsOpen((prev) => !prev)}
                  className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium text-amber-900 bg-white border border-amber-300 hover:bg-amber-100/70 rounded-md transition-colors"
                >
                  <Users className="h-3 w-3" />
                  Clientes ({savedCreditCustomers.length})
                  <ChevronDown
                    className={`h-3 w-3 transition-transform ${
                      savedClientsOpen ? 'rotate-180' : ''
                    }`}
                  />
                </button>
              </div>

              {savedClientsOpen && (
                <div className="mb-2 rounded-lg bg-white border border-amber-200 overflow-hidden shadow-xs">
                  {savedCreditCustomers.length === 0 ? (
                    <p className="p-2.5 text-[11px] text-stone-500 text-center">
                      Aún no hay clientes registrados. Al guardar este fiado quedará en tu lista.
                    </p>
                  ) : (
                    <>
                      {savedCreditCustomers.length > 4 && (
                        <div className="p-1.5 border-b border-[#ECEAE4] relative">
                          <Search className="h-3 w-3 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                          <input
                            type="text"
                            value={clientSearch}
                            onChange={(e) => setClientSearch(e.target.value)}
                            placeholder="Buscar cliente o teléfono..."
                            className="w-full pl-7 pr-2 py-1 text-[11px] bg-stone-50 border border-[#E6E4DF] rounded focus:border-amber-700 outline-none"
                          />
                        </div>
                      )}
                      <ul className="max-h-40 overflow-y-auto divide-y divide-[#F0EEE9]">
                        {filteredSavedCustomers.length === 0 ? (
                          <li className="p-2.5 text-[11px] text-stone-500 text-center">
                            Sin coincidencias
                          </li>
                        ) : (
                          filteredSavedCustomers.map((client) => {
                            const waUrl = getWhatsAppUrl(client.phone);
                            const pendingDual =
                              client.pendingUsd > 0
                                ? formatDualMoney(client.pendingUsd)
                                : null;
                            const clientItemLines =
                              client.pendingItems.length > 0
                                ? client.pendingItems.map(
                                    (it) =>
                                      `${it.quantity > 0 ? `${it.quantity}× ` : ''}${it.name}: ${
                                        formatDualMoney(it.amountUsd).primary
                                      }`
                                  )
                                : undefined;
                            const chargeUrl =
                              client.pendingUsd > 0 && pendingDual
                                ? getWhatsAppUrl(
                                    client.phone,
                                    buildFiadoReminderMessage({
                                      customerName: client.name,
                                      breadSummary:
                                        client.pendingBreads.join(' + ') || 'Pan fiado',
                                      itemLines: clientItemLines,
                                      amountPrimary: pendingDual.primary,
                                      amountSecondary: pendingDual.secondary,
                                    })
                                  )
                                : null;
                            return (
                              <li
                                key={client.key}
                                className="flex items-center justify-between gap-2 px-2.5 py-2 hover:bg-amber-50/70 transition-colors"
                              >
                                <button
                                  type="button"
                                  onClick={() => {
                                    setCustomerName(client.name);
                                    setCustomerPhone(client.phone);
                                    setSavedClientsOpen(false);
                                    setClientSearch('');
                                  }}
                                  className="min-w-0 flex-1 text-left"
                                >
                                  <p className="text-xs font-medium text-stone-900 truncate">
                                    {client.name}
                                  </p>
                                  <p className="text-[10px] text-stone-500 truncate">
                                    {pendingDual
                                      ? clientItemLines
                                        ? `Debe ${pendingDual.primary} (${clientItemLines.join(', ')})`
                                        : `Debe ${pendingDual.primary}`
                                      : `${client.totalOrders} ${
                                          client.totalOrders === 1 ? 'registro' : 'registros'
                                        }`}
                                  </p>
                                </button>
                                {client.phone &&
                                  (waUrl ? (
                                    <div className="inline-flex items-center gap-1 shrink-0">
                                      <a
                                        href={waUrl}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        onClick={(e) => e.stopPropagation()}
                                        className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-[10px] font-mono text-emerald-700 hover:bg-emerald-100 tabular-nums"
                                        title="Abrir chat en WhatsApp"
                                      >
                                        <MessageCircle className="h-3 w-3 shrink-0" />
                                        {client.phone}
                                      </a>
                                      {chargeUrl && (
                                        <a
                                          href={chargeUrl}
                                          target="_blank"
                                          rel="noopener noreferrer"
                                          onClick={(e) => e.stopPropagation()}
                                          className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-emerald-700 text-white text-[10px] font-semibold hover:bg-emerald-800"
                                          title="Enviar cobro automático por WhatsApp"
                                        >
                                          <Send className="h-2.5 w-2.5 shrink-0" />
                                          Cobrar
                                        </a>
                                      )}
                                    </div>
                                  ) : (
                                    <span className="text-[10px] font-mono text-stone-500 shrink-0 tabular-nums">
                                      {client.phone}
                                    </span>
                                  ))}
                              </li>
                            );
                          })
                        )}
                      </ul>
                    </>
                  )}
                </div>
              )}

              <input
                type="text"
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                placeholder="Ej. María Pérez o elige de la lista"
                className="w-full px-2.5 py-1.5 text-xs bg-white border border-[#E6E4DF] rounded-lg focus:border-amber-700 outline-none"
              />
            </div>
            <div>
              <div className="flex items-center justify-between gap-2 mb-1">
                <label className="block text-[11px] font-medium text-amber-950">
                  Número de teléfono
                </label>
                {(() => {
                  const waUrl = getWhatsAppUrl(customerPhone);
                  return waUrl ? (
                    <a
                      href={waUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700 hover:text-emerald-900 underline decoration-emerald-400/70 underline-offset-2"
                      title="Abrir WhatsApp"
                    >
                      <MessageCircle className="h-3 w-3" />
                      Ir a WhatsApp
                    </a>
                  ) : null;
                })()}
              </div>
              <input
                type="tel"
                value={customerPhone}
                onChange={(e) => setCustomerPhone(e.target.value)}
                placeholder="Ej. 0414-1234567"
                className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums bg-white border border-[#E6E4DF] rounded-lg focus:border-amber-700 outline-none"
              />
            </div>
          </div>
        ) : (
          <>
            <div>
              <label className="block text-[11px] text-stone-500 mb-1">
                Referencia / últimos dígitos (opcional)
              </label>
              <input
                type="text"
                value={reference}
                onChange={(e) => setReference(e.target.value)}
                placeholder={paymentMethod === 'pago_movil' ? 'Ej. 904521' : 'Ej. Lote 014'}
                className="w-full px-2.5 py-1.5 text-sm font-mono border border-[#E6E4DF] rounded-lg focus:border-amber-700 outline-none"
              />
            </div>
            <input
              type="text"
              value={customerName}
              onChange={(e) => setCustomerName(e.target.value)}
              placeholder="Cliente (opcional)"
              className="w-full px-2.5 py-1.5 text-xs border border-[#E6E4DF] rounded-lg focus:border-amber-700 outline-none"
            />
          </>
        )}

        {/* Total */}
        <div className="pt-2 border-t border-[#ECEAE4] flex items-baseline justify-between">
          <span className="text-sm font-medium text-stone-700">
            {paymentMethod === 'fiado' ? 'Monto fiado' : 'Total a cobrar'}
          </span>
          <div className="text-right">
            <p className="font-display text-2xl font-semibold text-stone-900 tabular-nums">
              {dualTotal.primary}
            </p>
            {dualTotal.secondary && (
              <p className="text-xs font-mono text-stone-500 tabular-nums">
                {dualTotal.secondary}
              </p>
            )}
          </div>
        </div>

        <button
          type="button"
          disabled={cartDetails.lines.length === 0}
          onClick={handleCheckout}
          className={`w-full py-3 rounded-lg text-sm font-semibold text-white disabled:bg-stone-200 disabled:text-stone-400 transition-colors ${
            paymentMethod === 'fiado'
              ? 'bg-amber-800 hover:bg-amber-900'
              : 'bg-amber-700 hover:bg-amber-800'
          }`}
        >
          {paymentMethod === 'fiado' ? 'Registrar venta fiada' : 'Registrar venta'}
        </button>
      </div>
    </div>
  );

  return (
    <div className="space-y-5">
      {/* Header + internal tab toggle */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-stone-500">
            <span>{formatDateES(today)}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums text-stone-700">
              Tasa {formatRateMoney(state.settings.exchangeRate, bsSym)}/{sym}
            </span>
            {onOpenRateModal && (
              <>
                <span aria-hidden="true">·</span>
                <button
                  type="button"
                  onClick={onOpenRateModal}
                  className="inline-flex items-center gap-1 font-medium text-amber-800 hover:text-amber-900"
                >
                  <ArrowLeftRight className="h-3 w-3" />
                  Cambiar tasa y precios
                </button>
              </>
            )}
          </div>
          <h2 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-stone-900 mt-0.5">
            Ventas y caja
          </h2>
        </div>

        <div className="flex items-center gap-2">
          <div className="inline-flex items-center gap-1 p-1 bg-stone-200/60 rounded-lg">
            <button
              type="button"
              onClick={() => setTab('venta')}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                tab === 'venta'
                  ? 'bg-white text-stone-900 shadow-sm'
                  : 'text-stone-600 hover:text-stone-900'
              }`}
            >
              Punto de venta
            </button>
            <button
              type="button"
              onClick={() => setTab('caja')}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                tab === 'caja'
                  ? 'bg-white text-stone-900 shadow-sm'
                  : 'text-stone-600 hover:text-stone-900'
              }`}
            >
              Cierre de caja
            </button>
          </div>

          {tab === 'venta' && (
            <button
              type="button"
              onClick={() => setMobileCartOpen(true)}
              className="lg:hidden inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-amber-700 rounded-lg whitespace-nowrap shrink-0 tabular-nums"
            >
              <ShoppingCart className="h-3.5 w-3.5" />
              {cartDetails.itemCount} · {dualTotal.primary}
            </button>
          )}
        </div>
      </div>

      {tab === 'venta' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Products catalog */}
          <div className="lg:col-span-8 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex items-center gap-1 p-1 bg-stone-200/60 rounded-lg overflow-x-auto no-scrollbar max-w-full">
                {(['Todos', 'Pan salado', 'Pan dulce', 'Pastelería', 'Especial'] as const).map(
                  (cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setCatFilter(cat)}
                      className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                        catFilter === cat
                          ? 'bg-white text-stone-900 shadow-sm'
                          : 'text-stone-600 hover:text-stone-900'
                      }`}
                    >
                      {cat}
                    </button>
                  )
                )}
              </div>

              <div className="inline-flex items-center gap-1 p-1 bg-stone-200/60 rounded-lg shrink-0">
                <button
                  type="button"
                  onClick={() => switchSaleMode('detal')}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    saleMode === 'detal'
                      ? 'bg-white text-amber-900 shadow-sm'
                      : 'text-stone-600 hover:text-stone-900'
                  }`}
                >
                  Al detal
                </button>
                <button
                  type="button"
                  onClick={() => switchSaleMode('mayor')}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    saleMode === 'mayor'
                      ? 'bg-stone-900 text-white shadow-sm'
                      : 'text-stone-600 hover:text-stone-900'
                  }`}
                >
                  Al mayor
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              {activeProducts.map((product) => {
                const pack = getPackSize(product);
                const stockInfo = getAvailableStockToday(product.id);
                const inCart =
                  cart.find((l) => l.productId === product.id)?.quantity || 0;
                const remainingPacks = Math.max(0, stockInfo.available - inCart);
                const isSoldOut = stockInfo.produced > 0 && remainingPacks === 0;
                const hasWholesale =
                  typeof product.wholesalePrice === 'number' && product.wholesalePrice > 0;
                const showMayorPrice = saleMode === 'mayor' && hasWholesale;
                const activePrice = showMayorPrice ? product.wholesalePrice! : product.price;
                const priceDual = formatDualMoney(activePrice);
                const altDual = hasWholesale
                  ? formatDualMoney(showMayorPrice ? product.price : product.wholesalePrice!)
                  : null;

                return (
                  <button
                    key={product.id}
                    type="button"
                    onClick={() => addToCart(product.id)}
                    className={`group text-left bg-white border rounded-xl overflow-hidden transition-all active:scale-[0.98] ${
                      inCart > 0
                        ? 'border-amber-700 ring-1 ring-amber-700/20'
                        : isSoldOut
                        ? 'border-red-300 bg-red-50/20'
                        : 'border-[#E6E4DF] hover:border-stone-400'
                    }`}
                  >
                    <div className="relative aspect-[4/3] w-full">
                      <ProductVisual
                        name={product.name}
                        category={product.category}
                        imageUrl={product.imageUrl}
                        className={`h-full w-full ${isSoldOut ? 'opacity-75' : ''}`}
                      />
                      {isSoldOut ? (
                        <span className="absolute bottom-2 left-2 px-2 py-0.5 rounded-md bg-red-600 text-white text-[11px] font-bold tracking-wide shadow-sm">
                          No hay
                        </span>
                      ) : stockInfo.produced > 0 ? (
                        <span className="absolute bottom-2 left-2 px-2 py-0.5 rounded-md bg-stone-900/80 text-white font-mono text-[11px] font-semibold tabular-nums backdrop-blur-[2px]">
                          Quedan {remainingPacks} paq.
                        </span>
                      ) : (
                        <span className="absolute bottom-2 left-2 px-2 py-0.5 rounded-md bg-stone-900/65 text-white/90 font-mono text-[11px] tabular-nums">
                          0 paq.
                        </span>
                      )}
                    </div>
                    <div className="p-3">
                      <p className="text-sm font-semibold text-stone-900 truncate">
                        {product.name}
                      </p>
                      {pack > 1 && (
                        <p className="text-[11px] text-stone-500 mt-0.5 truncate">
                          Paquete de {pack} panes
                        </p>
                      )}
                      <div className="mt-1 flex items-baseline justify-between gap-2">
                        <span
                          className={`font-mono text-sm font-semibold tabular-nums ${
                            showMayorPrice ? 'text-stone-900' : 'text-amber-800'
                          }`}
                        >
                          {priceDual.primary}
                        </span>
                        {isSoldOut ? (
                          <span className="text-[11px] font-bold text-red-700 tabular-nums whitespace-nowrap">
                            {inCart > 0 ? `${inCart} · No hay` : 'No hay'}
                          </span>
                        ) : (
                          <span className="text-[11px] text-stone-500 tabular-nums whitespace-nowrap">
                            {inCart > 0
                              ? `${inCart} en orden`
                              : stockInfo.produced > 0
                              ? `${remainingPacks} paq.`
                              : 'Sin lote hoy'}
                          </span>
                        )}
                      </div>
                      {priceDual.secondary && (
                        <p className="text-[11px] font-mono text-stone-400 tabular-nums mt-0.5">
                          {priceDual.secondary}
                          {showMayorPrice ? ' · Mayor' : ''}
                        </p>
                      )}
                      {altDual ? (
                        <p className="text-[10px] font-mono text-stone-500 tabular-nums mt-0.5 truncate">
                          {showMayorPrice ? 'Detal: ' : 'Mayor: '}
                          {altDual.primary}
                        </p>
                      ) : saleMode === 'mayor' ? (
                        <p className="text-[10px] text-stone-400 mt-0.5">
                          Sin precio mayor (cobra detal)
                        </p>
                      ) : null}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Desktop sticky cart panel */}
          <aside className="hidden lg:block lg:col-span-4 bg-white border border-[#E6E4DF] rounded-xl p-5 sticky top-6">
            {cartPanelContent}
          </aside>
        </div>
      ) : (
        /* Cierre de caja diario */
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <section className="lg:col-span-7 bg-white border border-[#E6E4DF] rounded-xl p-5">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
              <div>
                <h3 className="font-display text-lg font-semibold text-stone-900">
                  Arqueo y cierre de caja
                </h3>
                <p className="text-xs text-stone-500 mt-0.5 tabular-nums">
                  {cashSummary.count}{' '}
                  {cashSummary.count === 1 ? 'venta registrada' : 'ventas registradas'} el{' '}
                  {formatDateES(closingDate)}
                </p>
              </div>
              <input
                type="date"
                value={closingDate}
                onChange={(e) => setClosingDate(e.target.value || today)}
                className="px-3 py-1.5 text-sm border border-[#E6E4DF] rounded-lg tabular-nums focus:border-amber-700 outline-none"
              />
            </div>

            {/* Breakdown by method */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pb-5 border-b border-[#ECEAE4]">
              <div>
                <p className="text-xs text-stone-500">Efectivo</p>
                <p className="font-mono text-base font-semibold text-stone-900 tabular-nums mt-0.5">
                  {formatDualMoney(cashSummary.salesCash).primary}
                </p>
                {formatDualMoney(cashSummary.salesCash).secondary && (
                  <p className="font-mono text-[11px] text-stone-500 tabular-nums">
                    {formatDualMoney(cashSummary.salesCash).secondary}
                  </p>
                )}
              </div>
              <div>
                <p className="text-xs text-stone-500">Pago móvil</p>
                <p className="font-mono text-base font-semibold text-stone-900 tabular-nums mt-0.5">
                  {formatDualMoney(cashSummary.salesPagoMovil).primary}
                </p>
                {formatDualMoney(cashSummary.salesPagoMovil).secondary && (
                  <p className="font-mono text-[11px] text-stone-500 tabular-nums">
                    {formatDualMoney(cashSummary.salesPagoMovil).secondary}
                  </p>
                )}
              </div>
              <div>
                <p className="text-xs text-stone-500">Punto</p>
                <p className="font-mono text-base font-semibold text-stone-900 tabular-nums mt-0.5">
                  {formatDualMoney(cashSummary.salesPunto).primary}
                </p>
                {formatDualMoney(cashSummary.salesPunto).secondary && (
                  <p className="font-mono text-[11px] text-stone-500 tabular-nums">
                    {formatDualMoney(cashSummary.salesPunto).secondary}
                  </p>
                )}
              </div>
              <div>
                <p className="text-xs text-stone-500">Total cobrado</p>
                <p className="font-mono text-base font-semibold text-amber-800 tabular-nums mt-0.5">
                  {formatDualMoney(cashSummary.totalSales).primary}
                </p>
                {formatDualMoney(cashSummary.totalSales).secondary && (
                  <p className="font-mono text-[11px] text-stone-500 tabular-nums">
                    {formatDualMoney(cashSummary.totalSales).secondary}
                  </p>
                )}
                {cashSummary.salesFiado > 0 && (
                  <p className="font-mono text-[11px] text-amber-700 tabular-nums mt-0.5">
                    Fiado hoy: {formatDualMoney(cashSummary.salesFiado).primary}
                  </p>
                )}
              </div>
            </div>

            <form onSubmit={handleSaveClosing} className="mt-5 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-stone-700 mb-1">
                    Fondo inicial en caja ({sym})
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={openingCash}
                    onChange={(e) => setOpeningCash(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-[#E6E4DF] rounded-lg focus:border-amber-700 outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-stone-700 mb-1">
                    Efectivo contado físico ({sym})
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={countedCash}
                    onChange={(e) => setCountedCash(e.target.value)}
                    placeholder={cashSummary.expectedCash.toFixed(2)}
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-[#E6E4DF] rounded-lg focus:border-amber-700 outline-none"
                  />
                </div>
              </div>

              <div className="rounded-xl bg-stone-50 border border-[#E6E4DF] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-sm">
                <div>
                  <p className="text-xs text-stone-500">
                    Efectivo esperado (fondo + ventas en efectivo)
                  </p>
                  <p className="font-mono font-semibold text-stone-900 tabular-nums mt-0.5">
                    {formatDualMoney(cashSummary.expectedCash).primary}
                    <span className="text-xs font-normal text-stone-500 ml-1.5">
                      ({formatDualMoney(cashSummary.expectedCash).secondary})
                    </span>
                  </p>
                </div>
                <div className="sm:text-right">
                  <p className="text-xs text-stone-500">Diferencia</p>
                  <p
                    className={`font-mono font-semibold tabular-nums mt-0.5 ${
                      cashSummary.difference === 0
                        ? 'text-emerald-700'
                        : cashSummary.difference > 0
                        ? 'text-amber-800'
                        : 'text-red-700'
                    }`}
                  >
                    {cashSummary.difference === 0
                      ? 'Cuadrada (0,00)'
                      : `${cashSummary.difference > 0 ? '+' : ''}${
                          formatDualMoney(cashSummary.difference).primary
                        } ${cashSummary.difference > 0 ? '(sobrante)' : '(faltante)'}`}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-stone-700 mb-1">
                    Responsable (opcional)
                  </label>
                  <input
                    type="text"
                    value={responsible}
                    onChange={(e) => setResponsible(e.target.value)}
                    placeholder="Ej. María Gómez"
                    className="w-full px-3 py-2 text-sm border border-[#E6E4DF] rounded-lg focus:border-amber-700 outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-stone-700 mb-1">
                    Observaciones (opcional)
                  </label>
                  <input
                    type="text"
                    value={closingNotes}
                    onChange={(e) => setClosingNotes(e.target.value)}
                    placeholder="Ej. Sin novedades"
                    className="w-full px-3 py-2 text-sm border border-[#E6E4DF] rounded-lg focus:border-amber-700 outline-none"
                  />
                </div>
              </div>

              <button
                type="submit"
                className="w-full sm:w-auto px-5 py-2.5 text-sm font-semibold text-white bg-stone-900 hover:bg-stone-800 rounded-lg transition-colors"
              >
                Guardar cierre de caja
              </button>
            </form>
          </section>

          {/* Previous closings */}
          <section className="lg:col-span-5 bg-white border border-[#E6E4DF] rounded-xl p-5">
            <h3 className="font-display text-base font-semibold text-stone-900 mb-3">
              Cierres recientes
            </h3>
            {state.closings.length === 0 ? (
              <p className="text-sm text-stone-500 py-8 text-center">
                Aún no hay cierres registrados.
              </p>
            ) : (
              <ul className="divide-y divide-[#ECEAE4]">
                {state.closings.slice(0, 10).map((c) => (
                  <li key={c.id} className="py-3 first:pt-1 last:pb-1 space-y-1">
                    <div className="flex items-baseline justify-between gap-2">
                      <p className="text-sm font-medium text-stone-900">
                        {formatDateES(c.date)}
                      </p>
                      <span className="font-mono text-sm font-semibold text-stone-900 tabular-nums text-right">
                        {formatDualMoney(c.totalSales).primary}
                        <span className="block text-[10px] font-normal text-stone-500">
                          {formatDualMoney(c.totalSales).secondary}
                        </span>
                      </span>
                    </div>
                    <p className="text-xs text-stone-500 tabular-nums">
                      Ef. {formatDualMoney(c.salesCash).primary} · PM {formatDualMoney(c.salesPagoMovil).primary} · Punto{' '}
                      {formatDualMoney(c.salesPunto).primary}
                    </p>
                    <p className="text-xs tabular-nums">
                      <span
                        className={
                          c.difference === 0
                            ? 'text-emerald-700 font-medium'
                            : c.difference > 0
                            ? 'text-amber-800 font-medium'
                            : 'text-red-700 font-medium'
                        }
                      >
                        {c.difference === 0
                          ? 'Caja cuadrada'
                          : `Dif. ${c.difference > 0 ? '+' : ''}${formatDualMoney(c.difference).primary}`}
                      </span>
                      {c.responsible ? ` · ${c.responsible}` : ''}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      )}

      {/* Mobile cart modal */}
      <Modal
        open={mobileCartOpen}
        title="Resumen de venta"
        onClose={() => setMobileCartOpen(false)}
      >
        {cartPanelContent}
      </Modal>

      {/* Receipt confirmation modal */}
      <Modal
        open={Boolean(lastReceipt)}
        title="Venta registrada"
        onClose={() => setLastReceipt(null)}
        maxWidthClass="max-w-sm"
      >
        {lastReceipt && (
          <div className="space-y-4">
            <div className="flex items-center gap-2.5 text-emerald-700">
              <CheckCircle2 className="h-5 w-5 shrink-0" />
              <div>
                <p className="text-sm font-semibold text-stone-900">
                  Ticket {lastReceipt.ticketNumber} · {formatTimeES(lastReceipt.createdAt)}
                </p>
                <p className="text-xs text-stone-500">
                  {paymentMethodLabel(lastReceipt.paymentMethod)}
                  {lastReceipt.reference ? ` · Ref. ${lastReceipt.reference}` : ''}
                  {lastReceipt.customerName ? ` · ${lastReceipt.customerName}` : ''}
                </p>
                {lastReceipt.customerPhone &&
                  (() => {
                    const waUrl = getWhatsAppUrl(lastReceipt.customerPhone);
                    const receiptDual = formatDualMoney(lastReceipt.total);
                    const receiptBreads = lastReceipt.items
                      .map((i) => `${i.quantity} × ${i.productName}`)
                      .join(', ');
                    const receiptItemLines = lastReceipt.items.map(
                      (i) =>
                        `${i.quantity}× ${i.productName}: ${
                          formatDualMoney(i.subtotal).primary
                        }`
                    );
                    const chargeUrl =
                      lastReceipt.paymentMethod === 'fiado'
                        ? getWhatsAppUrl(
                            lastReceipt.customerPhone,
                            buildFiadoReminderMessage({
                              customerName: lastReceipt.customerName || 'cliente',
                              breadSummary: receiptBreads,
                              itemLines: receiptItemLines,
                              amountPrimary: receiptDual.primary,
                              amountSecondary: receiptDual.secondary,
                            })
                          )
                        : null;
                    return waUrl ? (
                      <div className="inline-flex items-center gap-2 mt-0.5 flex-wrap">
                        <a
                          href={waUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 font-mono text-[11px] text-emerald-700 hover:text-emerald-900 underline decoration-emerald-400/70 underline-offset-2"
                        >
                          <MessageCircle className="h-3 w-3 shrink-0" />
                          {lastReceipt.customerPhone}
                        </a>
                        {chargeUrl && (
                          <a
                            href={chargeUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-[11px] font-semibold text-emerald-800 hover:bg-emerald-100"
                          >
                            <Send className="h-2.5 w-2.5 shrink-0" />
                            Cobrar por WhatsApp
                          </a>
                        )}
                      </div>
                    ) : (
                      <p className="text-[11px] font-mono text-stone-500 mt-0.5">
                        {lastReceipt.customerPhone}
                      </p>
                    );
                  })()}
              </div>
            </div>

            <ul className="divide-y divide-[#F0EEE9] border-y border-[#ECEAE4] py-1">
              {lastReceipt.items.map((item) => (
                <li
                  key={item.productId}
                  className="py-1.5 flex items-baseline justify-between text-sm"
                >
                  <span className="text-stone-700">
                    {item.quantity} × {item.productName}
                    {item.isWholesale && (
                      <span className="ml-1.5 text-[10px] font-medium text-stone-600 bg-stone-100 border border-[#E6E4DF] px-1.5 py-0.5 rounded">
                        Mayor
                      </span>
                    )}
                  </span>
                  <span className="font-mono text-stone-900 tabular-nums text-right">
                    {formatDualMoney(item.subtotal).primary}
                    <span className="block text-[10px] text-stone-500">
                      {formatDualMoney(item.subtotal).secondary}
                    </span>
                  </span>
                </li>
              ))}
            </ul>

            <div className="space-y-1 text-sm">
              <div className="flex justify-between font-semibold text-stone-900">
                <span>Total</span>
                <span className="text-right font-mono tabular-nums">
                  {formatDualMoney(lastReceipt.total).primary}
                  {formatDualMoney(lastReceipt.total).secondary && (
                    <span className="block text-xs font-normal text-stone-500">
                      {formatDualMoney(lastReceipt.total).secondary}
                    </span>
                  )}
                </span>
              </div>
              {lastReceipt.amountReceived !== undefined && (
                <>
                  <div className="flex justify-between text-xs text-stone-500">
                    <span>Recibido</span>
                    <span className="font-mono tabular-nums">
                      {formatDualMoney(lastReceipt.amountReceived).primary}
                    </span>
                  </div>
                  <div className="flex justify-between text-xs text-stone-700 font-medium">
                    <span>Vuelto</span>
                    <span className="font-mono tabular-nums">
                      {formatDualMoney(lastReceipt.change || 0).primary}
                      {formatDualMoney(lastReceipt.change || 0).secondary
                        ? ` (${formatDualMoney(lastReceipt.change || 0).secondary})`
                        : ''}
                    </span>
                  </div>
                </>
              )}
            </div>

            <button
              type="button"
              onClick={() => setLastReceipt(null)}
              className="w-full py-2.5 text-sm font-medium text-white bg-stone-900 hover:bg-stone-800 rounded-lg"
            >
              Nueva venta
            </button>
          </div>
        )}
      </Modal>
    </div>
  );
};
