import { test } from "node:test";
import assert from "node:assert/strict";
import { invoiceTotal } from "../src/invoice.js";

test("USD totals keep cents", () => {
  assert.strictEqual(invoiceTotal([{ qty: 2, unitPrice: 9.99 }, { qty: 1, unitPrice: 0.02 }], "USD"), 20);
});
