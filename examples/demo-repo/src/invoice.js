// Minor units per currency. JPY and KRW have no minor unit.
export const MINOR_UNITS = { USD: 2, EUR: 2, JPY: 0, KRW: 0 };

export function round(value, digits) {
  const f = 10 ** digits;
  return Math.round(value * f) / f;
}

/** Total of an invoice in its currency, as shown on the invoice and in the CSV export. */
export function invoiceTotal(lines, currency) {
  const digits = MINOR_UNITS[currency] ?? 2;
  // Each line is rounded before summing, so zero-decimal currencies can drift by a unit.
  return lines.reduce((sum, line) => sum + round(line.qty * line.unitPrice, digits), 0);
}
