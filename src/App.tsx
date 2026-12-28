import React, { useMemo, useState } from 'react';
import {
  ArrowLeftRight,
  BarChart3,
  BookOpen,
  Flame,
  LayoutDashboard,
  Scale,
  Settings,
  ShoppingBag,
  X,
} from 'lucide-react';
import { BakeryProvider, useBakery } from './context/BakeryContext';
import { NavSection } from './types';
import { DashboardView } from './components/views/DashboardView';
import { BalanceView } from './components/views/BalanceView';
import { ProductionView } from './components/views/ProductionView';
import { PosView } from './components/views/PosView';
import { RecipesView } from './components/views/RecipesView';
import { ReportsView } from './components/views/ReportsView';
import { SettingsModal } from './components/SettingsModal';
import { ExchangeRateModal } from './components/ExchangeRateModal';
import { formatRateMoney } from './utils/format';

const NAV_ITEMS: Array<{
  id: NavSection;
  label: string;
  mobileLabel: string;
  icon: React.FC<{ className?: string }>;
}> = [
  { id: 'dashboard', label: 'Panel principal', mobileLabel: 'Panel', icon: LayoutDashboard },
  { id: 'pos', label: 'Ventas y caja', mobileLabel: 'Caja', icon: ShoppingBag },
  { id: 'production', label: 'Producción del día', mobileLabel: 'Producción', icon: Flame },
  { id: 'balance', label: 'Balance', mobileLabel: 'Balance', icon: Scale },
  { id: 'recipes', label: 'Recetas y precios', mobileLabel: 'Recetas', icon: BookOpen },
  { id: 'reports', label: 'Reportes', mobileLabel: 'Reportes', icon: BarChart3 },
];

const BakeryShell: React.FC = () => {
  const { state, toasts, dismissToast } = useBakery();
  const [section, setSection] = useState<NavSection>('dashboard');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [rateModalOpen, setRateModalOpen] = useState(false);

  const bsSym = state.settings.secondarySymbol || 'Bs.';
  const rateLabel = formatRateMoney(state.settings.exchangeRate || 60, bsSym);

  const pendingCreditsCount = useMemo(
    () => (state.credits || []).filter((c) => c.status === 'pendiente').length,
    [state.credits]
  );

  function handleNavigate(target: NavSection) {
    setSection(target);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  return (
    <div className="min-h-screen bg-[#F8F8F7] text-[#1C1917] flex">
      {/* Desktop Sidebar (240px) */}
      <aside className="hidden lg:flex lg:flex-col lg:w-60 lg:shrink-0 bg-[#F2F1EE] border-r border-[#E6E4DF] sticky top-0 h-screen">
        <div className="px-5 h-16 flex items-center border-b border-[#E6E4DF]">
          <button
            type="button"
            onClick={() => handleNavigate('dashboard')}
            className="font-display text-xl font-bold tracking-tight text-stone-900 whitespace-nowrap shrink-0"
          >
            {state.settings.bakeryName}
          </button>
        </div>

        <nav className="flex-1 px-3 py-4 space-y-0.5 overflow-y-auto" aria-label="Principal">
          {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
            const active = section === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => handleNavigate(id)}
                className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-white text-stone-900 border border-[#E6E4DF] shadow-[0_1px_2px_rgba(0,0,0,0.03)]'
                    : 'text-stone-600 hover:bg-stone-200/50 hover:text-stone-900 border border-transparent'
                }`}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <Icon
                    className={`h-4 w-4 shrink-0 ${
                      active ? 'text-amber-700' : 'text-stone-500'
                    }`}
                  />
                  <span className="truncate">{label}</span>
                </span>
                {id === 'balance' && pendingCreditsCount > 0 && (
                  <span className="font-mono text-xs font-semibold text-amber-800 tabular-nums">
                    {pendingCreditsCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="px-3 py-3 border-t border-[#E6E4DF] space-y-2">
          <button
            type="button"
            onClick={() => setRateModalOpen(true)}
            className="w-full px-3 py-2.5 rounded-lg bg-white border border-[#E6E4DF] hover:border-amber-700/60 transition-colors text-left"
          >
            <span className="flex items-center justify-between gap-2 text-[11px] text-stone-500">
              <span>Tasa del día</span>
              <ArrowLeftRight className="h-3 w-3 text-amber-700 shrink-0" />
            </span>
            <span className="block font-mono text-sm font-semibold text-stone-900 tabular-nums mt-0.5">
              {rateLabel} / {state.settings.currencySymbol}
            </span>
            <span className="block text-[11px] font-medium text-amber-800 mt-0.5">
              Cambiar tasa y precios
            </span>
          </button>

          <button
            type="button"
            onClick={() => setSettingsOpen(true)}
            className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm font-medium text-stone-600 hover:bg-stone-200/50 hover:text-stone-900 transition-colors"
          >
            <Settings className="h-4 w-4 text-stone-500 shrink-0" />
            <span className="whitespace-nowrap">Ajustes y respaldo</span>
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Mobile Top Header */}
        <header className="lg:hidden flex items-center justify-between gap-3 px-4 h-13 bg-white border-b border-[#E6E4DF]">
          <button
            type="button"
            onClick={() => handleNavigate('dashboard')}
            className="font-display text-lg font-bold tracking-tight text-stone-900 whitespace-nowrap shrink-0"
          >
            {state.settings.bakeryName}
          </button>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setRateModalOpen(true)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#E6E4DF] bg-stone-50 text-[11px] font-mono font-semibold text-stone-900 tabular-nums whitespace-nowrap shrink-0"
            >
              <ArrowLeftRight className="h-3 w-3 text-amber-700" />
              {rateLabel}
            </button>
            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              className="h-9 w-9 rounded-lg flex items-center justify-center text-stone-600 hover:bg-stone-100 shrink-0"
              aria-label="Ajustes y respaldo"
            >
              <Settings className="h-4 w-4" />
            </button>
          </div>
        </header>

        <main className="flex-1 w-full max-w-[1260px] mx-auto px-4 sm:px-6 lg:px-8 py-5 lg:py-7 pb-24 lg:pb-10">
          {section === 'dashboard' && (
            <DashboardView
              onNavigate={handleNavigate}
              onOpenRateModal={() => setRateModalOpen(true)}
            />
          )}
          {section === 'pos' && <PosView onOpenRateModal={() => setRateModalOpen(true)} />}
          {section === 'production' && <ProductionView />}
          {section === 'balance' && <BalanceView />}
          {section === 'recipes' && (
            <RecipesView onOpenRateModal={() => setRateModalOpen(true)} />
          )}
          {section === 'reports' && <ReportsView />}
        </main>
      </div>

      {/* Mobile Bottom Navigation Bar */}
      <nav
        className="lg:hidden fixed bottom-0 inset-x-0 z-40 h-14 bg-white border-t border-[#E6E4DF] grid grid-cols-6"
        aria-label="Navegación móvil"
      >
        {NAV_ITEMS.map(({ id, mobileLabel, icon: Icon }) => {
          const active = section === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => handleNavigate(id)}
              className={`flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium transition-colors ${
                active ? 'text-amber-800' : 'text-stone-500 hover:text-stone-800'
              }`}
            >
              <span className="relative">
                <Icon className="h-4 w-4" />
                {id === 'balance' && pendingCreditsCount > 0 && (
                  <span className="absolute -top-1 -right-2 font-mono text-[9px] font-bold text-amber-800 leading-none">
                    {pendingCreditsCount}
                  </span>
                )}
              </span>
              <span className="truncate max-w-full px-0.5">{mobileLabel}</span>
            </button>
          );
        })}
      </nav>

      {/* Toast notifications */}
      {toasts.length > 0 && (
        <div
          className="fixed bottom-18 lg:bottom-5 right-4 left-4 sm:left-auto z-50 flex flex-col gap-2 sm:w-80 pointer-events-none"
          aria-live="polite"
        >
          {toasts.map((t) => (
            <div
              key={t.id}
              className={`pointer-events-auto flex items-start justify-between gap-2 px-3.5 py-2.5 rounded-lg border shadow-md text-xs font-medium ${
                t.tone === 'warning'
                  ? 'bg-amber-50 border-amber-300 text-amber-950'
                  : t.tone === 'error'
                  ? 'bg-red-50 border-red-300 text-red-950'
                  : t.tone === 'info'
                  ? 'bg-white border-[#E6E4DF] text-stone-800'
                  : 'bg-stone-900 border-stone-800 text-white'
              }`}
            >
              <span className="leading-snug">{t.text}</span>
              <button
                type="button"
                onClick={() => dismissToast(t.id)}
                className="opacity-70 hover:opacity-100 shrink-0"
                aria-label="Cerrar aviso"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}

      <SettingsModal open={settingsOpen} onClose={() => setSettingsOpen(false)} />
      <ExchangeRateModal open={rateModalOpen} onClose={() => setRateModalOpen(false)} />
    </div>
  );
};

export default function App() {
  return (
    <BakeryProvider>
      <BakeryShell />
    </BakeryProvider>
  );
}
