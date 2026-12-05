/**
 * Pure comparison model.
 *
 * Takes two presentation view models (the same shape used by the results page)
 * and returns per-language deltas plus the summary data the comparison page
 * renders. No DOM, no storage.
 */

import { CHANNEL_KEYS, LANGUAGES } from "./config.js";

function roundOne(value) {
  return Math.round(value * 10) / 10;
}

function byLanguage(profile) {
  return new Map(profile.rows.map((row) => [row.language, row]));
}

function winner(delta) {
  if (delta === 0) return "tie";
  return delta > 0 ? "b" : "a";
}

function matchWinner(delta) {
  if (delta === 0) return "tie";
  return delta > 0 ? "right" : "left";
}

function matchRow(left, right, language, index) {
  const relativeDelta = roundOne(right.relative - left.relative);
  const absoluteDelta = roundOne(right.absolute - left.absolute);
  return {
    language: language.name,
    short: language.short,
    segment: index % 5,
    left: {
      relative: left.relative,
      absolute: left.absolute,
      rank: left.rank,
    },
    right: {
      relative: right.relative,
      absolute: right.absolute,
      rank: right.rank,
    },
    relativeDelta,
    absoluteDelta,
    relativeLeader: matchWinner(relativeDelta),
    absoluteLeader: matchWinner(absoluteDelta),
  };
}

function topSummary(profile) {
  return {
    form: profile.form,
    scoredItemCount: profile.scoredItemCount,
    inputTop: profile.profiles.input.top,
    outputTop: profile.profiles.output.top,
    inputOverall: profile.profiles.input.overallBand,
    outputOverall: profile.profiles.output.overallBand,
  };
}

export function buildComparison(viewA, viewB) {
  const channels = {};
  let maxRelative = 0;
  let maxAbsolute = 0;

  for (const channelKey of CHANNEL_KEYS) {
    const aByLanguage = byLanguage(viewA.profiles[channelKey]);
    const bByLanguage = byLanguage(viewB.profiles[channelKey]);

    const rows = LANGUAGES.map((language, index) => {
      const a = aByLanguage.get(language.name);
      const b = bByLanguage.get(language.name);
      const relativeDelta = roundOne(b.relative - a.relative);
      const absoluteDelta = roundOne(b.absolute - a.absolute);

      maxRelative = Math.max(maxRelative, Math.abs(relativeDelta));
      maxAbsolute = Math.max(maxAbsolute, Math.abs(absoluteDelta));

      return {
        language: language.name,
        short: language.short,
        segment: index % 5,
        a: {
          relative: a.relative,
          absolute: a.absolute,
          rank: a.rank,
        },
        b: {
          relative: b.relative,
          absolute: b.absolute,
          rank: b.rank,
        },
        relativeDelta,
        absoluteDelta,
        relativeLeader: winner(relativeDelta),
        absoluteLeader: winner(absoluteDelta),
      };
    });

    channels[channelKey] = { rows };
  }

  const aInput = byLanguage(viewA.profiles.input);
  const bInput = byLanguage(viewB.profiles.input);
  const aOutput = byLanguage(viewA.profiles.output);
  const bOutput = byLanguage(viewB.profiles.output);
  const aNeedsB = LANGUAGES.map((language, index) =>
    matchRow(
      aInput.get(language.name),
      bOutput.get(language.name),
      language,
      index,
    ),
  );
  const bNeedsA = LANGUAGES.map((language, index) =>
    matchRow(
      bInput.get(language.name),
      aOutput.get(language.name),
      language,
      index,
    ),
  );

  let maxMatchRelative = 0;
  let maxMatchAbsolute = 0;
  for (const row of [...aNeedsB, ...bNeedsA]) {
    maxMatchRelative = Math.max(
      maxMatchRelative,
      Math.abs(row.relativeDelta),
    );
    maxMatchAbsolute = Math.max(
      maxMatchAbsolute,
      Math.abs(row.absoluteDelta),
    );
  }

  return {
    channels,
    maxRelative: Math.max(1, maxRelative),
    maxAbsolute: Math.max(1, maxAbsolute),
    match: {
      aNeedsB: { rows: aNeedsB },
      bNeedsA: { rows: bNeedsA },
    },
    maxMatchRelative: Math.max(1, maxMatchRelative),
    maxMatchAbsolute: Math.max(1, maxMatchAbsolute),
    summary: {
      a: topSummary(viewA),
      b: topSummary(viewB),
    },
  };
}

/**
 * Largest per-channel differences for the selected metric.
 *
 * @param {ReturnType<typeof buildComparison>} comparison
 * @param {"relative"|"absolute"} metric
 * @param {number} limit
 */
export function buildHighlights(comparison, metric = "relative", limit = 3) {
  const deltaKey = metric === "absolute" ? "absoluteDelta" : "relativeDelta";
  const leaderKey =
    metric === "absolute" ? "absoluteLeader" : "relativeLeader";
  const items = [];

  for (const channelKey of CHANNEL_KEYS) {
    for (const row of comparison.channels[channelKey].rows) {
      if (row[leaderKey] === "tie") continue;
      items.push({
        channel: channelKey,
        language: row.language,
        leader: row[leaderKey],
        delta: Math.abs(row[deltaKey]),
      });
    }
  }

  return items
    .sort((left, right) => right.delta - left.delta)
    .slice(0, limit);
}
