import type { Offer, SortKey } from "../types";
import OfferCard from "./OfferCard";

type OfferListProps = {
  offers: Offer[];
  sortKey: SortKey;
  onSortChange: (sortKey: SortKey) => void;
  onSelect: (offer: Offer) => void;
};

export default function OfferList({
  offers,
  sortKey,
  onSortChange,
  onSelect,
}: OfferListProps) {
  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">All offers</h2>
          <p className="text-sm text-slate-500">
            {offers.length} offer{offers.length === 1 ? "" : "s"} match your filters
          </p>
        </div>
        <label className="flex items-center gap-2 text-sm text-slate-600">
          <span>Sort by</span>
          <select
            value={sortKey}
            onChange={(event) => onSortChange(event.target.value as SortKey)}
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 outline-none ring-sky-500 focus:ring-2"
          >
            <option value="expiration">Expiration</option>
            <option value="confidence">Confidence</option>
            <option value="merchant">Merchant</option>
          </select>
        </label>
      </div>

      {offers.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-16 text-center">
          <p className="text-base font-medium text-slate-700">No offers found</p>
          <p className="mt-1 text-sm text-slate-500">
            Try clearing filters or broadening your search.
          </p>
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {offers.map((offer) => (
            <OfferCard key={offer.id} offer={offer} onSelect={onSelect} />
          ))}
        </div>
      )}
    </section>
  );
}
