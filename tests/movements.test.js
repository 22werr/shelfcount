import assert from "node:assert/strict";
import { test } from "node:test";
import { addMovements, movements } from "../public/js/movements.js";

test("stock going down was sold, going up was received", () => {
  assert.deepEqual(movements([8, 20, 15], 10), [{ sold: 2, received: 0 }, { sold: 0, received: 12 }, { sold: 5, received: 0 }]);
});

test("days without a record are skipped, not counted as zero", () => {
  assert.deepEqual(movements([null, 6], 10), [{ sold: null, received: null }, { sold: 4, received: 0 }]);
  assert.equal(movements([6], null)[0].sold, null);
});

test("a delivery in one category does not hide the sales of another", () => {
  const drinks = movements([110], 10);
  const bakery = movements([5], 40);
  assert.deepEqual(addMovements([drinks, bakery]), [{ sold: 35, received: 100 }]);
});
