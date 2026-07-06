import type { Offer } from "../types";
import {
  formatDateRange,
  getOfferStatus,
  statusClasses,
  statusLabel,
} from "../lib/offers";
import { categoryColor, categoryLabel } from "../types";

type OfferCardProps = {
  offer: Offer;
  onSelect: (offer: Offer) => void;
};

export default function OfferCard({ offer, onSelect }: OfferCardProps) {
  const status = getOfferStatus(offer);

  return (
    <button
      type="button"
      onClick={() => onSelect(offer)}
      className="flex h-full flex-col rounded-2xl border border-slate-200 bg-white p-4 text-left shadow-sm transition hover:-translate-y-0.5 hover:border-sky-200 hover:shadow-md"
    >
      <div className="mb-3 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold text-slate-900">
            {offer.merchant}
          </p>
          <p className="mt-1 line-clamp-2 text-sm text-slate-600">
            {offer.offer_title}
          </p>
        </div>
        {offer.calendar_recommended && (
          <span
            title="Calendar recommended"
            className="shrink-0 text-lg leading-none text-amber-500"
          >
            ★
          </span>
        )}
      </div>

      <div className="mb-3 flex flex-wrap items-center gap-2">
        {offer.discount_value ? (
          <span className="rounded-full bg-emerald-100 px-2.5 py-1 text-xs font-semibold text-emerald-800">
            {offer.discount_value}
          </span>
        ) : null}
        <span
          className={`rounded-full px-2.5 py-1 text-xs font-medium capitalize text-white ${categoryColor(offer.category)}`}
        >
          {categoryLabel(offer.category)}
        </span>
        <span
          className={`rounded-full px-2.5 py-1 text-xs font-medium ring-1 ${statusClasses(status)}`}
        >
          {statusLabel(status)}
        </span>
      </div>

      <p className="mb-4 line-clamp-2 flex-1 text-sm text-slate-500">
        {offer.description ?? "No description available."}
      </p>

      <div className="space-y-2">
        <p className="text-xs text-slate-500">
          {formatDateRange(offer.valid_from, offer.valid_until)}
        </p>
        <div className="flex items-center gap-2">
          <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-100">
            <div
              className="h-full rounded-full bg-sky-500"
              style={{ width: `${Math.round(offer.confidence * 100)}%` }}
            />
          </div>
          <span className="text-xs tabular-nums text-slate-500">
            {Math.round(offer.confidence * 100)}%
          </span>
        </div>
      </div>
    </button>
  );
}
