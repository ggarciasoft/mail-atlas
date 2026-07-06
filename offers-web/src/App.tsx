import { useEffect, useMemo, useState } from "react";
import { fetchMeta, fetchOffers } from "./api";
import CalendarView from "./components/CalendarView";
import FilterBar from "./components/FilterBar";
import OfferDetail from "./components/OfferDetail";
import OfferList from "./components/OfferList";
import {
  applyFilters,
  countActiveFilters,
  daysUntilExpiration,
  getOfferStatus,
  sortOffers,
} from "./lib/offers";
import {
  DEFAULT_FILTERS,
  type Offer,
  type OfferFilters,
  type OfferMeta,
  type SortKey,
} from "./types";

type ViewMode = "calendar" | "list";

export default function App() {
  const [offers, setOffers] = useState<Offer[]>([]);
  const [meta, setMeta] = useState<OfferMeta | null>(null);
  const [filters, setFilters] = useState<OfferFilters>(DEFAULT_FILTERS);
  const [sortKey, setSortKey] = useState<SortKey>("expiration");
  const [viewMode, setViewMode] = useState<ViewMode>("calendar");
  const [selectedOffer, setSelectedOffer] = useState<Offer | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      setLoading(true);
      setError(null);
      try {
        const [nextOffers, nextMeta] = await Promise.all([
          fetchOffers(),
          fetchMeta(),
        ]);
        if (!cancelled) {
          setOffers(nextOffers);
          setMeta(nextMeta);
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Failed to load offers");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    load();
    return () => {
      cancelled = true;
    };
  }, []);

  const filteredOffers = useMemo(
    () => sortOffers(applyFilters(offers, filters), sortKey),
    [offers, filters, sortKey],
  );

  const stats = useMemo(() => {
    const active = offers.filter((offer) => getOfferStatus(offer) === "active").length;
    const expiringSoon = offers.filter((offer) => {
      const days = daysUntilExpiration(offer);
      return days !== null && days >= 0 && days <= 7;
    }).length;

    return {
      total: offers.length,
      active,
      expiringSoon,
      filtered: filteredOffers.length,
    };
  }, [offers, filteredOffers.length]);

  const activeFilterCount = countActiveFilters(filters);

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-5 sm:px-6">
          <div>
            <p className="text-sm font-medium uppercase tracking-[0.2em] text-sky-600">
              Mail Atlas
            </p>
            <h1 className="mt-1 text-2xl font-semibold text-slate-900">Offers</h1>
            <p className="mt-1 text-sm text-slate-500">
              Live view of validated promotional offers from your inbox pipeline
            </p>
          </div>

          <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 p-1">
            <ViewToggle
              active={viewMode === "calendar"}
              label="Calendar"
              onClick={() => setViewMode("calendar")}
            />
            <ViewToggle
              active={viewMode === "list"}
              label="List"
              onClick={() => setViewMode("list")}
            />
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
        <section className="mb-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <StatCard label="Total offers" value={stats.total} />
          <StatCard label="Active now" value={stats.active} />
          <StatCard label="Expiring in 7 days" value={stats.expiringSoon} />
          <StatCard label="Matching filters" value={stats.filtered} />
        </section>

        {loading ? (
          <div className="rounded-2xl border border-slate-200 bg-white px-6 py-16 text-center text-sm text-slate-500">
            Loading offers…
          </div>
        ) : null}

        {error ? (
          <div className="rounded-2xl border border-rose-200 bg-rose-50 px-6 py-8 text-sm text-rose-700">
            <p className="font-medium">Could not load offers</p>
            <p className="mt-1">{error}</p>
            <p className="mt-3 text-rose-600">
              Make sure the API server is running (`npm run dev` or `npm run server`).
            </p>
          </div>
        ) : null}

        {!loading && !error ? (
          <div className="grid gap-6 lg:grid-cols-[280px_minmax(0,1fr)]">
            <FilterBar
              filters={filters}
              categories={meta?.categories ?? []}
              merchants={meta?.merchants ?? []}
              discountTypes={meta?.discountTypes ?? []}
              tags={meta?.tags ?? []}
              activeFilterCount={activeFilterCount}
              onChange={setFilters}
              onClear={() => setFilters(DEFAULT_FILTERS)}
            />

            {viewMode === "calendar" ? (
              <CalendarView
                offers={filteredOffers}
                onSelectOffer={setSelectedOffer}
              />
            ) : (
              <OfferList
                offers={filteredOffers}
                sortKey={sortKey}
                onSortChange={setSortKey}
                onSelect={setSelectedOffer}
              />
            )}
          </div>
        ) : null}
      </main>

      <OfferDetail offer={selectedOffer} onClose={() => setSelectedOffer(null)} />
    </div>
  );
}

function StatCard({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white px-4 py-4 shadow-sm">
      <p className="text-xs uppercase tracking-wide text-slate-400">{label}</p>
      <p className="mt-2 text-3xl font-semibold tabular-nums text-slate-900">{value}</p>
    </div>
  );
}

function ViewToggle({
  active,
  label,
  onClick,
}: {
  active: boolean;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`rounded-lg px-4 py-2 text-sm font-medium transition ${
        active
          ? "bg-white text-slate-900 shadow-sm"
          : "text-slate-500 hover:text-slate-700"
      }`}
    >
      {label}
    </button>
  );
}
