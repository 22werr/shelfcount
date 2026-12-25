// Builds about 13 months of fictional stock history, so every chart has something to show.
import { blankState, dailyPoint, totalOf } from "../shared/stock.js";

const DAY_MS = 24 * 60 * 60 * 1000;
const DAYS = 400;
const DELIVERY_EVERY_DAYS = 4;

// [units sold per day, days of stock left today]
const PROFILE = {
  "whole-milk-1-l": [64, 0.7], "natural-yogurt-400-g": [38, 2.1], "butter-200-g": [21, 5.5], "eggs-10-pack": [33, 1.6],
  "still-water-2-l": [72, 3.4], "orange-juice-1-l": [26, 4.8], "cola-1-5-l": [41, 6.2], "ground-coffee-250-g": [14, 9.6],
  "white-bread-500-g": [85, 0.5], croissant: [58, 0.9], "wholegrain-rolls-4-pack": [24, 1.3],
  "bananas-1-kg": [49, 1.9], "apples-1-kg": [36, 3.7], "tomatoes-500-g": [44, 2.3], "potatoes-2-kg": [28, 5.1],
  "dish-soap-500-ml": [9, 12], "paper-towels-2-rolls": [17, 8.3], "laundry-detergent-2-l": [6, 14.5], "bin-bags-35-l": [12, 10.2]
};

// Small seeded generator: the same day always produces the same demo.
function randomFrom(seed) {
  let value = seed >>> 0;
  return () => {
    value = (value + 0x6d2b79f5) >>> 0;
    let mixed = Math.imul(value ^ (value >>> 15), 1 | value);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}

export function createDemoState(now = Date.now()) {
  const random = randomFrom(20260101);
  const state = blankState();
  const { categories, products } = state;
  products.forEach(({ id }) => {
    const [rate, daysLeft] = PROFILE[id];
    state.counts[id] = Math.round(rate * daysLeft);
    state.dailySales[id] = rate;
  });

  // Walk back in time: add what was sold each day, and take away what a delivery had brought.
  const counts = { ...state.counts };
  const points = [dailyPoint(state, counts, now)];
  for (let day = 1; day < DAYS; day++) {
    const season = 1 + 0.12 * Math.sin((day / 365) * 2 * Math.PI);
    products.forEach(({ id, category }) => {
      // Every category has its own delivery day.
      const delivery = (day + categories.findIndex((item) => item.id === category)) % DELIVERY_EVERY_DAYS === 0;
      const [rate, daysLeft] = PROFILE[id];
      counts[id] += Math.round(rate * season * (0.8 + random() * 0.4));
      const beforeDelivery = Math.round(rate * (daysLeft * 0.6 + random() * 1.5));
      if (delivery) counts[id] = Math.min(counts[id], beforeDelivery);
    });
    points.push(dailyPoint(state, counts, now - day * DAY_MS));
  }
  state.dailyHistory = points.reverse();

  state.history = state.dailyHistory.slice(-6, -1).map(({ t, total }, index) => ({
    t: t - Math.round(random() * 5 * 60 * 60 * 1000), total, by: index % 2 ? "Sam Stock" : "Alex Admin"
  }));
  state.lastUpdatedAt = now - 12 * 60 * 1000;
  state.lastUpdatedBy = "Sam Stock";
  state.savedTotal = totalOf(state.counts, products);
  return state;
}
