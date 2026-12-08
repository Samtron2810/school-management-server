// Pure helpers for the automatic teacher's comment on report cards.

export const COMMENT_MAX_LENGTH = 500;

// Picks the comment whose range contains the student's average. Ranges are
// whole percentages and inclusive (60-69 covers 60.00 up to 69.99), so the
// average is floored before matching: 69.5% belongs to 60-69, not to a gap.
export const pickCommentBand = (bands, averagePercentage) => {
  if (!Array.isArray(bands) || bands.length === 0) return null;
  const average = Number(averagePercentage);
  if (!Number.isFinite(average)) return null;

  const whole = Math.min(100, Math.max(0, Math.floor(average)));
  return (
    bands.find(
      (band) =>
        band?.comment &&
        whole >= Number(band.minScore) &&
        whole <= Number(band.maxScore),
    ) || null
  );
};

// A card is complete when it has a row for every active subject of the class
// and every active score column is filled in every row. Shared by the class
// list's Complete/Incomplete badge and the automatic comment.
export const isCardComplete = (rows, expectedSubjects, activeKeys) =>
  rows.length > 0 &&
  rows.length >= expectedSubjects &&
  rows.every((row) =>
    activeKeys.every((key) => {
      const value = row.scores?.get ? row.scores.get(key) : row.scores?.[key];
      return typeof value === "number" && !Number.isNaN(value);
    }),
  );

// Validates a commentBands array from the settings form. Returns a message
// describing the first problem, or "" when the ranges are fine. Gaps between
// ranges are allowed (a student in a gap simply gets no automatic comment).
export const validateCommentBands = (bands) => {
  if (!Array.isArray(bands)) return "Comment ranges must be a list.";

  const clean = [];
  for (const band of bands) {
    const min = Number(band?.minScore);
    const max = Number(band?.maxScore);
    const comment = String(band?.comment ?? "").trim();

    if (!Number.isInteger(min) || !Number.isInteger(max)) {
      return "Comment ranges must use whole percentages.";
    }
    if (min < 0 || max > 100 || min > max) {
      return "Each comment range must go from a lower to a higher value between 0 and 100.";
    }
    if (!comment) return "Each comment range needs a comment.";
    if (comment.length > COMMENT_MAX_LENGTH) {
      return `A comment cannot be longer than ${COMMENT_MAX_LENGTH} characters.`;
    }
    clean.push({ min, max });
  }

  clean.sort((a, b) => a.min - b.min);
  for (let i = 1; i < clean.length; i++) {
    if (clean[i].min <= clean[i - 1].max) {
      return `Comment ranges overlap (${clean[i - 1].min}-${clean[i - 1].max} and ${clean[i].min}-${clean[i].max}).`;
    }
  }
  return "";
};
