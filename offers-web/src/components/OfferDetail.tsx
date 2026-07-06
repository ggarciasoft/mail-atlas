import type { Offer } from "../types";
import {
  formatDate,
  formatDateRange,
  getOfferStatus,
  statusClasses,
  statusLabel,
} from "../lib/offers";
import { categoryColor, categoryLabel } from "../types";

type OfferDetailProps = {
  offer: Offer | null;
  onClose: () => void;
};

export default function OfferDetail({ offer, onClose }: OfferDetailProps) {
  if (!offer) return null;

  const status = getOfferStatus(offer);

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/30 backdrop-blur-[1px]">
      <button
        type="button"
        aria-label="Close offer details"
        className="flex-1"
        onClick={onClose}
      />
      <aside className="flex h-full w-full max-w-lg flex-col overflow-hidden border-l border-slate-200 bg-white shadow-2xl">
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 px-5 py-4">
          <div className="min-w-0">
            <p className="text-sm font-medium text-slate-500">{offer.merchant}</p>
            <h2 className="mt-1 text-xl font-semibold text-slate-900">
              {offer.offer_title}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-200 px-3 py-1.5 text-sm text-slate-600 hover:bg-slate-50"
          >
            Close
          </button>
        </div>

        <div className="flex-1 space-y-6 overflow-y-auto px-5 py-5">
          <div className="flex flex-wrap gap-2">
            {offer.discount_value ? (
              <span className="rounded-full bg-emerald-100 px-3 py-1 text-sm font-semibold text-emerald-800">
                {offer.discount_value}
              </span>
            ) : null}
            <span
              className={`rounded-full px-3 py-1 text-sm font-medium capitalize text-white ${categoryColor(offer.category)}`}
            >
              {categoryLabel(offer.category)}
            </span>
            <span
              className={`rounded-full px-3 py-1 text-sm font-medium ring-1 ${statusClasses(status)}`}
            >
              {statusLabel(status)}
            </span>
            {offer.calendar_recommended ? (
              <span className="rounded-full bg-amber-100 px-3 py-1 text-sm font-medium text-amber-800">
                Calendar recommended
              </span>
            ) : null}
          </div>

          <section className="space-y-2">
            <h3 className="text-sm font-semibold text-slate-900">Description</h3>
            <p className="text-sm leading-6 text-slate-600">
              {offer.description ?? "No description available."}
            </p>
          </section>

          <section className="grid gap-3 sm:grid-cols-2">
            <DetailField label="Valid period" value={formatDateRange(offer.valid_from, offer.valid_until)} />
            <DetailField label="Confidence" value={`${Math.round(offer.confidence * 100)}%`} />
            <DetailField label="Discount type" value={offer.discount_type.replace(/_/g, " ")} />
            <DetailField label="Currency" value={offer.currency ?? "—"} />
            <DetailField label="Received" value={formatDate(offer.received_date)} />
            <DetailField label="Extraction" value={offer.extraction_method} />
          </section>

          {offer.conditions.length > 0 ? (
            <section className="space-y-2">
              <h3 className="text-sm font-semibold text-slate-900">Conditions</h3>
              <ul className="list-disc space-y-1 pl-5 text-sm text-slate-600">
                {offer.conditions.map((condition) => (
                  <li key={condition}>{condition}</li>
                ))}
              </ul>
            </section>
          ) : null}

          {offer.locations.length > 0 ? (
            <section className="space-y-2">
              <h3 className="text-sm font-semibold text-slate-900">Locations</h3>
              <ul className="list-disc space-y-1 pl-5 text-sm text-slate-600">
                {offer.locations.map((location) => (
                  <li key={location}>{location}</li>
                ))}
              </ul>
            </section>
          ) : null}

          {offer.tags.length > 0 ? (
            <section className="space-y-2">
              <h3 className="text-sm font-semibold text-slate-900">Tags</h3>
              <div className="flex flex-wrap gap-2">
                {offer.tags.map((tag) => (
                  <span
                    key={tag}
                    className="rounded-full bg-slate-100 px-2.5 py-1 text-xs text-slate-700"
                  >
                    {tag}
                  </span>
                ))}
              </div>
            </section>
          ) : null}

          {offer.url ? (
            <section className="space-y-2">
              <h3 className="text-sm font-semibold text-slate-900">Link</h3>
              <a
                href={offer.url}
                target="_blank"
                rel="noreferrer"
                className="break-all text-sm text-sky-700 underline underline-offset-2"
              >
                {offer.url}
              </a>
            </section>
          ) : null}

          {offer.calendar_reason ? (
            <section className="space-y-2">
              <h3 className="text-sm font-semibold text-slate-900">Calendar note</h3>
              <p className="text-sm text-slate-600">{offer.calendar_reason}</p>
            </section>
          ) : null}

          <section className="space-y-2 rounded-xl bg-slate-50 p-4">
            <h3 className="text-sm font-semibold text-slate-900">Source email</h3>
            <p className="text-sm text-slate-600">{offer.sender}</p>
            <p className="text-sm text-slate-500">{offer.subject}</p>
          </section>
        </div>
      </aside>
    </div>
  );
}

function DetailField({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-slate-200 px-3 py-2.5">
      <p className="text-xs uppercase tracking-wide text-slate-400">{label}</p>
      <p className="mt-1 text-sm font-medium capitalize text-slate-800">{value}</p>
    </div>
  );
}
