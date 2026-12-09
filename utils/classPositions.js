// Pure helpers for report card positions.

// Lowest position allowed is a school setting (SchoolSetting.positionCap).
// Anyone ranked below it shows as the cap itself.
export const DEFAULT_POSITION_CAP = 12;
export const POSITION_HARD_MAX = 1000;

export const getPositionCap = (settings) => {
  const cap = Number(settings?.positionCap);
  return Number.isInteger(cap) && cap >= 1 ? cap : DEFAULT_POSITION_CAP;
};

export const capPosition = (value, cap = DEFAULT_POSITION_CAP) =>
  value == null ? value : Math.min(value, cap);

// Ranks entries [{ id, average }] from highest average to lowest. Students
// with the same average share a position and the next average gets the very
// next number (1, 1, 1, 2, 3), with no skipped positions. Anything past `cap`
// is shown as `cap`. Returns Map(id -> position).
export const rankByAverage = (entries, cap = DEFAULT_POSITION_CAP) => {
  const sorted = [...entries].sort((a, b) => b.average - a.average);
  const positions = new Map();
  let previousAverage = null;
  let rank = 0;

  sorted.forEach((entry) => {
    if (entry.average !== previousAverage) rank += 1;
    positions.set(String(entry.id), capPosition(rank, cap));
    previousAverage = entry.average;
  });

  return positions;
};

// Returns the whole number to store, null for "clear the override", or
// undefined when the value is not a valid position.
export const parsePosition = (value, cap = DEFAULT_POSITION_CAP) => {
  if (value === null || value === undefined || String(value).trim() === "") {
    return null;
  }
  const number = Number(value);
  if (!Number.isInteger(number) || number < 1 || number > cap) {
    return undefined;
  }
  return number;
};
