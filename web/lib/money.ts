// tUSD8 uses 6 decimals. Every amount stays a bigint of base units from input to UI.
export const DECIMALS = 6;
const SCALE = 10n ** BigInt(DECIMALS);
export const BPS = 10_000;

export class AmountError extends Error {}

/** "100" | "100.5" | "0.000001" -> base units. Rejects zero, negatives and >6 decimals. */
export function parseAmount(input: string): bigint {
  const s = input.trim().replace(/,/g, "");
  if (!/^\d+(\.\d+)?$/.test(s)) throw new AmountError("Enter a number like 100 or 12.5");
  const [whole, frac = ""] = s.split(".");
  if (frac.length > DECIMALS) throw new AmountError(`tUSD8 supports at most ${DECIMALS} decimals`);
  const units = BigInt(whole) * SCALE + BigInt(frac.padEnd(DECIMALS, "0"));
  if (units === 0n) throw new AmountError("Amount must be greater than zero");
  return units;
}

/** Base units -> "1,234.50". Keeps at least 2 decimals, never rounds away precision. */
export function formatAmount(units: bigint, { grouping = true } = {}): string {
  const neg = units < 0n;
  const abs = neg ? -units : units;
  const whole = (abs / SCALE).toString();
  let frac = (abs % SCALE).toString().padStart(DECIMALS, "0").replace(/0+$/, "");
  if (frac.length < 2) frac = frac.padEnd(2, "0");
  const w = grouping ? whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",") : whole;
  return `${neg ? "-" : ""}${w}.${frac}`;
}

/** Same math as the contract: reviewer = floor(total * bps / 10000), developer = rest. */
export function splitAmount(total: bigint, reviewerBps: number) {
  if (!Number.isInteger(reviewerBps) || reviewerBps <= 0 || reviewerBps >= BPS)
    throw new AmountError("Reviewer share must be between 0.01% and 99.99%");
  const reviewer = (total * BigInt(reviewerBps)) / BigInt(BPS);
  const developer = total - reviewer;
  if (reviewer === 0n || developer === 0n) throw new AmountError("Both shares must be above zero");
  return { reviewer, developer };
}

/** "20" | "12.5" percent -> basis points. */
export function parsePercent(input: string): number {
  const s = input.trim();
  if (!/^\d+(\.\d{1,2})?$/.test(s)) throw new AmountError("Use a percentage with up to 2 decimals");
  return Math.round(Number(s) * 100);
}
