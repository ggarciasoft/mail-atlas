import type { Offer, OfferMeta } from "./types";

async function fetchJson<T>(url: string): Promise<T> {
  const response = await fetch(url);
  if (!response.ok) {
    const body = await response.text();
    throw new Error(`Request failed (${response.status}): ${body}`);
  }
  return response.json() as Promise<T>;
}

export function fetchOffers(): Promise<Offer[]> {
  return fetchJson<Offer[]>("/api/offers");
}

export function fetchMeta(): Promise<OfferMeta> {
  return fetchJson<OfferMeta>("/api/meta");
}
