/**
 * Convert score output into display-ready objects. This keeps rounding and
 * labels out of the pure scoring engine and shared by results and exports.
 */

import { CHANNEL_KEYS, CHANNELS, LANGUAGES } from "./config.js";
import {
  absoluteBand,
  formatIntensity,
  formatPercent,
  formatRank,
  overallBand,
} from "./interpretation.js";

export function buildViewModel(score) {
  const profiles = {};

  for (const key of CHANNEL_KEYS) {
    const profile = score.profiles[key];
    const meta = CHANNELS[key];

    const rows = profile.rows.map((row) => ({
      ...row,
      rankLabel: formatRank(row.rank),
      relativeLabel: formatPercent(row.relative),
      absoluteLabel: formatIntensity(row.absolute),
      band: absoluteBand(row.absolute),
      isTop: row.rank === 1,
    }));

    const shareSummary = rows
      .map((row) => `${row.language} ${row.relativeLabel}`)
      .join(", ");
    const topSentence =
      profile.top.length === 1
        ? `Primary language: ${profile.top[0]}`
        : `Shared primary languages: ${profile.top.join(", ")}`;

    profiles[key] = {
      key,
      meta,
      rows,
      top: profile.top,
      topSentence,
      overallAbsolute: profile.overallAbsolute,
      overallLabel: formatIntensity(profile.overallAbsolute),
      overallBand: overallBand(profile.overallAbsolute),
      shareSummary,
      relativeTotal: profile.relativeTotal,
      itemCount: profile.itemCount,
      palette: Object.fromEntries(
        LANGUAGES.map((language, index) => [
          language.name,
          index % 5,
        ]),
      ),
    };
  }

  return {
    surveyId: score.surveyId,
    form: score.form,
    itemCount: score.itemCount,
    scoredItemCount: score.scoredItemCount,
    answeredCount: score.answeredCount,
    attention: score.attention,
    profiles,
  };
}
