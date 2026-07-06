import { useMemo, useState } from "react";
import type { Offer } from "../types";
import {
  getMonthGrid,
  isExpirationDate,
  isOfferActiveOnDate,
  toDateKey,
} from "../lib/offers";
import { categoryColor, categoryLabel } from "../types";

type CalendarViewProps = {
  offers: Offer[];
  onSelectOffer: (offer: Offer) => void;
};

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export default function CalendarView({ offers, onSelectOffer }: CalendarViewProps) {
  const [month, setMonth] = useState(() => {
    const today = new Date();
    return new Date(today.getFullYear(), today.getMonth(), 1);
  });
  const [selectedDayKey, setSelectedDayKey] = useState<string | null>(null);

  const days = useMemo(() => getMonthGrid(month), [month]);

  const offersByDay = useMemo(() => {
    const map = new Map<string, Offer[]>();
    for (const day of days) {
      const key = toDateKey(day);
      map.set(
        key,
        offers.filter((offer) => isOfferActiveOnDate(offer, day)),
      );
    }
    return map;
  }, [days, offers]);

  const selectedOffers = selectedDayKey ? (offersByDay.get(selectedDayKey) ?? []) : [];

  function previousMonth() {
    setMonth((current) => new Date(current.getFullYear(), current.getMonth() - 1, 1));
    setSelectedDayKey(null);
  }

  function nextMonth() {
    setMonth((current) => new Date(current.getFullYear(), current.getMonth() + 1, 1));
    setSelectedDayKey(null);
  }

  const monthLabel = month.toLocaleDateString(undefined, {
    month: "long",
    year: "numeric",
  });

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">Calendar</h2>
          <p className="text-sm text-slate-500">
            Offers active each day; red dot marks expiration
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={previousMonth}
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm hover:bg-slate-50"
          >
            ←
          </button>
          <span className="min-w-40 text-center text-sm font-medium text-slate-800">
            {monthLabel}
          </span>
          <button
            type="button"
            onClick={nextMonth}
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm hover:bg-slate-50"
          >
            →
          </button>
        </div>
      </div>

      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="grid grid-cols-7 border-b border-slate-200 bg-slate-50">
          {WEEKDAYS.map((weekday) => (
            <div
              key={weekday}
              className="px-2 py-3 text-center text-xs font-semibold uppercase tracking-wide text-slate-500"
            >
              {weekday}
            </div>
          ))}
        </div>

        <div className="grid grid-cols-7">
          {days.map((day) => {
            const dayKey = toDateKey(day);
            const dayOffers = offersByDay.get(dayKey) ?? [];
            const inCurrentMonth = day.getMonth() === month.getMonth();
            const isSelected = selectedDayKey === dayKey;
            const isToday = dayKey === toDateKey(new Date());

            return (
              <button
                key={dayKey}
                type="button"
                onClick={() => setSelectedDayKey(dayKey)}
                className={`min-h-28 border-b border-r border-slate-100 p-2 text-left transition hover:bg-slate-50 ${
                  isSelected ? "bg-sky-50 ring-2 ring-inset ring-sky-300" : ""
                } ${inCurrentMonth ? "" : "bg-slate-50/70"}`}
              >
                <div className="mb-2 flex items-center justify-between">
                  <span
                    className={`inline-flex h-7 w-7 items-center justify-center rounded-full text-xs font-medium ${
                      isToday
                        ? "bg-sky-600 text-white"
                        : inCurrentMonth
                          ? "text-slate-700"
                          : "text-slate-400"
                    }`}
                  >
                    {day.getDate()}
                  </span>
                  {dayOffers.length > 0 ? (
                    <span className="text-[10px] font-medium text-slate-400">
                      {dayOffers.length}
                    </span>
                  ) : null}
                </div>

                <div className="space-y-1">
                  {dayOffers.slice(0, 3).map((offer) => (
                    <div
                      key={offer.id}
                      className="flex items-center gap-1 truncate rounded px-1 py-0.5 text-[11px] text-slate-700"
                    >
                      <span
                        className={`h-2 w-2 shrink-0 rounded-full ${categoryColor(offer.category)}`}
                      />
                      <span className="truncate">{offer.merchant}</span>
                      {isExpirationDate(offer, day) ? (
                        <span
                          title="Expires today"
                          className="ml-auto h-2 w-2 shrink-0 rounded-full bg-rose-500"
                        />
                      ) : null}
                    </div>
                  ))}
                  {dayOffers.length > 3 ? (
                    <p className="px-1 text-[10px] text-slate-400">
                      +{dayOffers.length - 3} more
                    </p>
                  ) : null}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="mb-3 flex items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              {selectedDayKey
                ? new Date(`${selectedDayKey}T12:00:00`).toLocaleDateString(undefined, {
                    weekday: "long",
                    month: "long",
                    day: "numeric",
                    year: "numeric",
                  })
                : "Select a day"}
            </h3>
            <p className="text-xs text-slate-500">
              {selectedDayKey
                ? `${selectedOffers.length} active offer${selectedOffers.length === 1 ? "" : "s"}`
                : "Click a calendar day to inspect offers"}
            </p>
          </div>
        </div>

        {selectedDayKey && selectedOffers.length === 0 ? (
          <p className="text-sm text-slate-500">No active offers on this day.</p>
        ) : null}

        {selectedOffers.length > 0 ? (
          <div className="space-y-2">
            {selectedOffers.map((offer) => (
              <button
                key={offer.id}
                type="button"
                onClick={() => onSelectOffer(offer)}
                className="flex w-full items-start gap-3 rounded-xl border border-slate-200 px-3 py-3 text-left transition hover:border-sky-200 hover:bg-sky-50/40"
              >
                <span
                  className={`mt-1 h-3 w-3 shrink-0 rounded-full ${categoryColor(offer.category)}`}
                />
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-medium text-slate-900">
                    {offer.merchant}
                  </span>
                  <span className="mt-0.5 block text-sm text-slate-600">
                    {offer.offer_title}
                  </span>
                  <span className="mt-1 block text-xs capitalize text-slate-400">
                    {categoryLabel(offer.category)}
                    {offer.discount_value ? ` · ${offer.discount_value}` : ""}
                  </span>
                </span>
              </button>
            ))}
          </div>
        ) : null}
      </div>
    </section>
  );
}
