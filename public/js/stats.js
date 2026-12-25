// Figures calculated from the stock, the daily sales and the history.
import { dayKey } from "./shared/stock.js";
import { app, countOf, dailySalesOf, daysLeft, totalStock } from "./store.js";

const MEASURED_DAYS = 7;

// Daily sales and how many days the stock covers, in total and per category.
export function salesSummary() {
  const byCategory = Object.fromEntries(app.state.categories.map(({ id }) => [id, { rate: 0, stock: 0 }]));
  let productsSet = 0;
  app.state.products.forEach(({ id, category }) => {
    const rate = dailySalesOf(id);
    if (rate === null) return;
    productsSet += 1;
    if (rate === 0) return;
    byCategory[category].rate += rate;
    byCategory[category].stock += countOf(id);
  });
  const groups = Object.values(byCategory);
  const rate = groups.reduce((sum, group) => sum + group.rate, 0);
  const stock = groups.reduce((sum, group) => sum + group.stock, 0);
  return { rate, productsSet, byCategory, daysOfCover: rate > 0 ? stock / rate : null };
}

export function productsByDaysLeft() {
  return app.state.products
    .map(({ id, name }) => ({ id, name, days: daysLeft(id) }))
    .filter((product) => product.days !== null)
    .sort((a, b) => a.days - b.days);
}

// One total per recorded day, ending with the live total.
export function dailyTotals() {
  const today = dayKey(Date.now());
  const totals = app.state.dailyHistory.filter((point) => point.day < today).map(({ day, total }) => ({ day, total }));
  if (app.loaded) totals.push({ day: today, total: totalStock() });
  return totals;
}

// Average sales over the last full days, from how much each product really went down.
// Days when a product was delivered are left out, because a delivery hides what was sold.
export function measuredDailySales() {
  const today = dayKey(Date.now());
  const days = app.state.dailyHistory.filter((point) => point.day < today && Object.keys(point.products).length).slice(-MEASURED_DAYS - 1);
  let total = 0;
  let measured = false;
  app.state.products.forEach(({ id }) => {
    const drops = [];
    for (let index = 1; index < days.length; index++) {
      const drop = days[index - 1].products[id] - days[index].products[id];
      if (drop >= 0) drops.push(drop);
    }
    if (!drops.length) return;
    measured = true;
    total += drops.reduce((sum, drop) => sum + drop, 0) / drops.length;
  });
  return measured ? total : null;
}
