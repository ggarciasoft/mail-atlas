export type OfferStatus = "active" | "upcoming" | "expired" | "unknown";

export type Offer = {
  id: number;
  source_email_id: string;
  sender: string;
  subject: string;
  received_date: string;
  merchant: string;
  offer_title: string;
  description: string | null;
  category: string;
  tags: string[];
  valid_from: string | null;
  valid_until: string | null;
  discount_type: string;
  discount_value: string | null;
  currency: string | null;
  conditions: string[];
  locations: string[];
  url: string | null;
  extraction_method: string;
  confidence: number;
  calendar_recommended: boolean;
  calendar_reason: string | null;
  calendar_event_id: string | null;
  duplicate_key: string;
  created_at: string;
};

export type OfferMeta = {
  categories: string[];
  merchants: string[];
  discountTypes: string[];
  tags: string[];
  minDate: string | null;
  maxDate: string | null;
  total: number;
};

export type OfferFilters = {
  search: string;
  categories: string[];
  merchants: string[];
  discountTypes: string[];
  tags: string[];
  statuses: OfferStatus[];
  minConfidence: number;
  calendarRecommendedOnly: boolean;
};

export type SortKey = "expiration" | "confidence" | "merchant";

export const DEFAULT_FILTERS: OfferFilters = {
  search: "",
  categories: [],
  merchants: [],
  discountTypes: [],
  tags: [],
  statuses: [],
  minConfidence: 0,
  calendarRecommendedOnly: false,
};

export const CATEGORY_COLORS: Record<string, string> = {
  bank: "bg-sky-500",
  credit_card: "bg-indigo-500",
  retail: "bg-emerald-500",
  restaurant: "bg-orange-500",
  travel: "bg-violet-500",
  airline: "bg-blue-500",
  hotel: "bg-teal-500",
  telecom: "bg-cyan-500",
  subscription: "bg-pink-500",
  event: "bg-amber-500",
  other: "bg-slate-500",
};

export function categoryColor(category: string): string {
  return CATEGORY_COLORS[category] ?? CATEGORY_COLORS.other;
}

export function categoryLabel(category: string): string {
  return category.replace(/_/g, " ");
}
