import type { Offer, OfferFilters, OfferStatus, SortKey } from "../types";

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function parseDate(value: string | null | undefined): Date | null {
  if (!value || !DATE_RE.test(value)) return null;
  const [year, month, day] = value.split("-").map(Number);
  return new Date(year, month - 1, day);
}

export function formatDate(value: string | null | undefined): string {
  const date = parseDate(value);
  if (!date) return "—";
  return date.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

export function formatDateRange(
  validFrom: string | null,
  validUntil: string | null,
): string {
  if (!validFrom && !validUntil) return "No end date";
  if (validFrom && validUntil) {
    return `${formatDate(validFrom)} – ${formatDate(validUntil)}`;
  }
  if (validUntil) return `Until ${formatDate(validUntil)}`;
  return `From ${formatDate(validFrom)}`;
}

export function toDateKey(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function startOfDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

export function addDays(date: Date, days: number): Date {
  const next = new Date(date);
  next.setDate(next.getDate() + days);
  return next;
}

export function getOfferStatus(offer: Offer, today = startOfDay(new Date())): OfferStatus {
  const from = parseDate(offer.valid_from);
  const until = parseDate(offer.valid_until);

  if (from && from > today) return "upcoming";
  if (until && until < today) return "expired";
  if (from || until) return "active";
  return "unknown";
}

export function isOfferActiveOnDate(offer: Offer, date: Date): boolean {
  const day = startOfDay(date);
  const from = parseDate(offer.valid_from);
  const until = parseDate(offer.valid_until);

  if (from && from > day) return false;
  if (until && until < day) return false;
  if (!from && !until) return false;
  return true;
}

export function isExpirationDate(offer: Offer, date: Date): boolean {
  const until = parseDate(offer.valid_until);
  if (!until) return false;
  return toDateKey(until) === toDateKey(date);
}

export function daysUntilExpiration(offer: Offer, today = startOfDay(new Date())): number | null {
  const until = parseDate(offer.valid_until);
  if (!until) return null;
  const diffMs = until.getTime() - today.getTime();
  return Math.ceil(diffMs / (1000 * 60 * 60 * 24));
}

export function applyFilters(offers: Offer[], filters: OfferFilters): Offer[] {
  const search = filters.search.trim().toLowerCase();

  return offers.filter((offer) => {
    if (filters.calendarRecommendedOnly && !offer.calendar_recommended) {
      return false;
    }

    if (offer.confidence < filters.minConfidence) {
      return false;
    }

    if (filters.categories.length && !filters.categories.includes(offer.category)) {
      return false;
    }

    if (filters.merchants.length && !filters.merchants.includes(offer.merchant)) {
      return false;
    }

    if (
      filters.discountTypes.length &&
      !filters.discountTypes.includes(offer.discount_type)
    ) {
      return false;
    }

    if (
      filters.tags.length &&
      !filters.tags.some((tag) => offer.tags.includes(tag))
    ) {
      return false;
    }

    if (filters.statuses.length) {
      const status = getOfferStatus(offer);
      if (!filters.statuses.includes(status)) return false;
    }

    if (search) {
      const haystack = [
        offer.merchant,
        offer.offer_title,
        offer.description ?? "",
        offer.category,
        offer.discount_value ?? "",
        ...offer.tags,
        ...offer.locations,
      ]
        .join(" ")
        .toLowerCase();

      if (!haystack.includes(search)) return false;
    }

    return true;
  });
}

export function sortOffers(offers: Offer[], sortKey: SortKey): Offer[] {
  const sorted = [...offers];

  sorted.sort((a, b) => {
    if (sortKey === "merchant") {
      return a.merchant.localeCompare(b.merchant);
    }

    if (sortKey === "confidence") {
      return b.confidence - a.confidence;
    }

    const aUntil = parseDate(a.valid_until)?.getTime() ?? Number.MAX_SAFE_INTEGER;
    const bUntil = parseDate(b.valid_until)?.getTime() ?? Number.MAX_SAFE_INTEGER;
    return aUntil - bUntil;
  });

  return sorted;
}

export function countActiveFilters(filters: OfferFilters): number {
  let count = 0;
  if (filters.search.trim()) count += 1;
  if (filters.categories.length) count += 1;
  if (filters.merchants.length) count += 1;
  if (filters.discountTypes.length) count += 1;
  if (filters.tags.length) count += 1;
  if (filters.statuses.length) count += 1;
  if (filters.minConfidence > 0) count += 1;
  if (filters.calendarRecommendedOnly) count += 1;
  return count;
}

export function getMonthGrid(month: Date): Date[] {
  const first = new Date(month.getFullYear(), month.getMonth(), 1);
  const start = addDays(first, -first.getDay());
  return Array.from({ length: 42 }, (_, index) => addDays(start, index));
}

export function statusLabel(status: OfferStatus): string {
  switch (status) {
    case "active":
      return "Active";
    case "upcoming":
      return "Upcoming";
    case "expired":
      return "Expired";
    default:
      return "Unknown";
  }
}

export function statusClasses(status: OfferStatus): string {
  switch (status) {
    case "active":
      return "bg-emerald-100 text-emerald-800 ring-emerald-200";
    case "upcoming":
      return "bg-sky-100 text-sky-800 ring-sky-200";
    case "expired":
      return "bg-slate-100 text-slate-600 ring-slate-200";
    default:
      return "bg-amber-100 text-amber-800 ring-amber-200";
  }
}
