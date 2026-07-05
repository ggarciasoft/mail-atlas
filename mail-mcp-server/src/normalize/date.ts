/**
 * Normalize any received-date representation to a YYYY-MM-DD string, matching the
 * `received_date` contract expected by downstream mail-atlas agents.
 */
export function toReceivedDate(input: Date | string | number | null | undefined): string {
  if (input == null) return "";
  const d = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(d.getTime())) return "";
  // Use UTC to keep the date stable regardless of the host timezone.
  const year = d.getUTCFullYear();
  const month = String(d.getUTCMonth() + 1).padStart(2, "0");
  const day = String(d.getUTCDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}
