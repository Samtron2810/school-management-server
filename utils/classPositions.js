// Pure helpers for report card positions.

export const POSITION_MAX = 1000;

// Ranks entries [{ id, average }] from highest average to lowest. Students
// with the same average share a position and the next one skips ahead
// (1, 2, 2, 4), the usual school convention. Returns Map(id -> position).
export const rankByAverage = (entries) => {
  const sorted = [...entries].sort((a, b) => b.average - a.average);
  const positions = new Map();
  let previousAverage = null;
  let previousPosition = 0;

  sorted.forEach((entry, index) => {
    const position =
      entry.average === previousAverage ? previousPosition : index + 1;
    positions.set(String(entry.id), position);
    previousAverage = entry.average;
    previousPosition = position;
  });

  return positions;
};

// Returns the whole number to store, null for "clear the override", or
// undefined when the value is not a valid position.
export const parsePosition = (value) => {
  if (value === null || value === undefined || String(value).trim() === "") {
    return null;
  }
  const number = Number(value);
  if (!Number.isInteger(number) || number < 1 || number > POSITION_MAX) {
    return undefined;
  }
  return number;
};
