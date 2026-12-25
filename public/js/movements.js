// Turns stock levels into what was sold and received. Pure, so it can be tested without a browser.

const UNKNOWN = { sold: null, received: null };

// values: one stock level per day, null when nothing was recorded. before: the level on the day before the first one.
// Stock that went down was sold, stock that went up was received.
export function movements(values, before) {
  let last = before;
  return values.map((value) => {
    const change = value === null || last === null ? null : value - last;
    if (value !== null) last = value;
    return change === null ? UNKNOWN : { sold: Math.max(0, -change), received: Math.max(0, change) };
  });
}

// Adds the movements of several categories, day by day. Counting them apart matters:
// in the total alone, a delivery of drinks would hide the bread sold on the same day.
export function addMovements(groups) {
  const [first = []] = groups;
  return first.map((_, day) => {
    const known = groups.map((group) => group[day]).filter((move) => move.sold !== null);
    if (!known.length) return UNKNOWN;
    return {
      sold: known.reduce((sum, move) => sum + move.sold, 0),
      received: known.reduce((sum, move) => sum + move.received, 0)
    };
  });
}
