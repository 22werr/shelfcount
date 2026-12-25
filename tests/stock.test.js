import assert from "node:assert/strict";
import { test } from "node:test";
import { createDemoState } from "../public/js/demo/seed.js";
import { applyWrite, blankState, changeCatalog, normalizeState, recordSavedStock, stateForClient } from "../public/js/shared/stock.js";

const NOW = Date.UTC(2026, 11, 25, 12);
const MINUTE = 60 * 1000;

const shop = () => blankState({
  categories: [{ id: "dairy", name: "Dairy", color: 1 }, { id: "bakery", name: "Bakery", color: 2 }],
  products: [
    { id: "milk", name: "Milk", category: "dairy" },
    { id: "butter", name: "Butter", category: "dairy" },
    { id: "bread", name: "Bread", category: "bakery" }
  ]
});

test("a write changes only the fields that were sent", () => {
  const start = applyWrite(shop(), { counts: { milk: 10, butter: 5 }, dailySales: { milk: 4 } }, NOW);
  const next = applyWrite(start, { counts: { butter: 7 } }, NOW + 1, "Sam");
  assert.deepEqual(next.counts, { milk: 10, butter: 7, bread: 0 });
  assert.deepEqual(next.dailySales, { milk: 4 });
  assert.equal(next.savedTotal, 17);
  assert.equal(next.lastUpdatedBy, "Sam");
});

test("invalid quantities and unknown products never reach the stock", () => {
  const next = applyWrite(shop(), { counts: { milk: -4, butter: "abc", bread: 2.9, ghost: 9 } }, NOW);
  assert.deepEqual(next.counts, { milk: 0, butter: 0, bread: 2 });
});

test("quick saves become one history entry after 50 quiet minutes", () => {
  let state = applyWrite(shop(), { counts: { milk: 1 } }, NOW);
  state = applyWrite(state, { counts: { milk: 2 } }, NOW + MINUTE);
  assert.equal(recordSavedStock(state, NOW + 20 * MINUTE), false);
  assert.equal(recordSavedStock(state, NOW + 60 * MINUTE), true);
  assert.equal(recordSavedStock(state, NOW + 90 * MINUTE), false);
  assert.deepEqual(state.history.map((point) => point.total), [2]);
});

test("each day keeps one snapshot, with a total per category", () => {
  let state = applyWrite(shop(), { counts: { milk: 5 } }, NOW);
  state = applyWrite(state, { counts: { bread: 3 } }, NOW + MINUTE);
  assert.equal(state.dailyHistory.length, 1);
  assert.equal(state.dailyHistory[0].total, 8);
  assert.deepEqual(state.dailyHistory[0].categories, { dairy: 5, bakery: 3 });
});

test("a reset clears the stock without counting as a stock check", () => {
  const start = applyWrite(shop(), { counts: { milk: 5 } }, NOW);
  const next = applyWrite(start, { counts: { milk: 0 }, reset: true }, NOW + MINUTE);
  assert.equal(next.counts.milk, 0);
  assert.equal(next.lastUpdatedAt, NOW);
});

test("products need a category and a new name, and get a readable id", () => {
  const state = shop();
  const add = (name, category = "dairy") => changeCatalog(state, { action: "add-product", name, category }, NOW);
  assert.equal(add("  ").status, 400);
  assert.equal(add("Cheese", "garden").status, 400);
  assert.equal(add("MILK").status, 409);
  assert.equal(add("Crème fraîche 200 g").state.products.at(-1).id, "creme-fraiche-200-g");
  assert.equal(add("Milk!").state.products.at(-1).id, "milk-2");
});

test("deleting a category removes its products, but one product always remains", () => {
  const { state } = changeCatalog(shop(), { action: "delete-category", id: "dairy" }, NOW);
  assert.deepEqual(Object.keys(state.counts), ["bread"]);
  assert.equal(changeCatalog(state, { action: "delete-product", id: "bread" }, NOW).status, 400);
  assert.equal(changeCatalog(state, { action: "delete-category", id: "bakery" }, NOW).status, 400);
});

test("damaged stored data still gives a usable state", () => {
  const state = normalizeState({ categories: "no", products: [{ id: "<b>", name: "x" }], history: [null, { t: "x" }], dailyHistory: {} });
  assert.ok(state.products.length > 0);
  assert.deepEqual([state.history, state.dailyHistory], [[], []]);
});

test("the demo is complete, and clients get details only for the newest days", () => {
  const state = createDemoState(NOW);
  assert.equal(state.dailyHistory.length, 400);
  assert.ok(state.products.every(({ id }) => state.dailySales[id] > 0 && state.counts[id] > 0));
  assert.ok(state.dailyHistory.every((point) => point.total > 0));
  const client = stateForClient(state);
  assert.equal(client.dailyHistory.filter((point) => Object.keys(point.products).length).length, 14);
});
