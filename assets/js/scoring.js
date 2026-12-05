/**
 * The scoring engine.
 *
 * This module is pure: no DOM, no storage, no network. It implements the
 * method's unit-weighted category means, reverse correction, absolute
 * intensity (A_L), and relative budget share (R_L) exactly.
 */

import {
  CHANNEL_KEYS,
  LANGUAGES,
  SCALE,
} from "./config.js";

export class ScoringError extends Error {
  constructor(message, issues = []) {
    super(message);
    this.name = "ScoringError";
    this.issues = issues;
  }
}

function asAnswerMap(answers) {
  if (answers instanceof Map) {
    return new Map(answers);
  }
  if (answers && typeof answers === "object" && !Array.isArray(answers)) {
    return new Map(Object.entries(answers));
  }
  throw new ScoringError("Answers must be provided as an object or Map.");
}

function normalizeValue(value) {
  if (typeof value === "string" && value.trim() !== "") {
    value = Number(value);
  }
  if (
    !Number.isInteger(value) ||
    value < SCALE.min ||
    value > SCALE.max
  ) {
    return null;
  }
  return value;
}

/**
 * Validate a complete answer set against a survey.
 *
 * @param {object} survey
 * @param {object|Map} answers
 * @returns {Map<string, number>} normalized answers
 * @throws {ScoringError}
 */
export function validateAnswers(survey, answers) {
  if (!survey || !Array.isArray(survey.items) || !survey.byId) {
    throw new ScoringError("A valid survey is required to score answers.");
  }

  const source = asAnswerMap(answers);
  const issues = [];
  const normalized = new Map();

  for (const key of source.keys()) {
    if (!survey.byId.has(String(key))) {
      issues.push(`Unknown question ID "${String(key)}".`);
    }
  }

  for (const item of survey.items) {
    if (!source.has(item.id)) {
      issues.push(`Missing answer for "${item.id}".`);
      continue;
    }
    const value = normalizeValue(source.get(item.id));
    if (value === null) {
      issues.push(
        `Answer for "${item.id}" must be an integer from ${SCALE.min} to ${SCALE.max}.`,
      );
      continue;
    }
    normalized.set(item.id, value);
  }

  if (issues.length > 0) {
    throw new ScoringError(
      `The answer set is not scoreable (${issues.length} problem${issues.length === 1 ? "" : "s"}).`,
      issues,
    );
  }

  return normalized;
}

/**
 * Apply reverse keying: x_corrected = 7 - x_raw.
 *
 * @param {number} raw
 * @param {boolean} reverse
 * @returns {number}
 */
export function correctResponse(raw, reverse) {
  const value = normalizeValue(raw);
  if (value === null) {
    throw new ScoringError(
      `Response must be an integer from ${SCALE.min} to ${SCALE.max}.`,
    );
  }
  return reverse ? SCALE.reverseOffset - value : value;
}

/**
 * Score a complete answer set.
 *
 * @param {object} survey
 * @param {object|Map} answers
 * @returns {object}
 */
export function scoreSurvey(survey, answers) {
  const normalized = validateAnswers(survey, answers);
  const profiles = {};

  for (const channelKey of CHANNEL_KEYS) {
    const channelItems = survey.items.filter(
      (item) => item.channel === channelKey,
    );

    if (channelItems.length === 0) {
      throw new ScoringError(
        `No items are defined for the ${channelKey} channel.`,
      );
    }

    const means = new Map();
    const counts = new Map();

    for (const language of LANGUAGES) {
      const items = channelItems.filter(
        (item) => item.language === language.name,
      );
      if (items.length === 0) {
        throw new ScoringError(
          `No ${language.name} items are defined for the ${channelKey} channel.`,
        );
      }

      let sum = 0;
      for (const item of items) {
        sum += correctResponse(normalized.get(item.id), item.reverse);
      }
      means.set(language.name, sum / items.length);
      counts.set(language.name, items.length);
    }

    const meanSum = [...means.values()].reduce((total, value) => total + value, 0);
    const rows = LANGUAGES.map((language) => {
      const mean = means.get(language.name);
      const absolute = ((mean - SCALE.min) / (SCALE.max - SCALE.min)) * 100;
      const relative = (mean / meanSum) * 100;
      return {
        language: language.name,
        facetCount: counts.get(language.name),
        meanCorrected: mean,
        absolute,
        relative,
        rank: 0,
      };
    });

    rows.sort((a, b) => {
      if (Math.abs(b.relative - a.relative) > 1e-9) {
        return b.relative - a.relative;
      }
      return (
        LANGUAGES.findIndex((l) => l.name === a.language) -
        LANGUAGES.findIndex((l) => l.name === b.language)
      );
    });

    let previousShare = null;
    let previousRank = 0;
    rows.forEach((row, index) => {
      if (previousShare === null || Math.abs(row.relative - previousShare) > 1e-9) {
        previousRank = index + 1;
        previousShare = row.relative;
      }
      row.rank = previousRank;
    });

    const overallAbsolute =
      rows.reduce((total, row) => total + row.absolute, 0) / rows.length;
    const overallMeanCorrected =
      rows.reduce((total, row) => total + row.meanCorrected, 0) / rows.length;

    profiles[channelKey] = {
      channel: channelKey,
      rows,
      overallAbsolute,
      overallMeanCorrected,
      relativeTotal: rows.reduce((total, row) => total + row.relative, 0),
      top: rows.filter((row) => row.rank === 1).map((row) => row.language),
      itemCount: channelItems.length,
    };
  }

  const attentionItems = survey.items.filter(
    (item) => item.type === "attention",
  );
  const attentionFailed = attentionItems
    .filter((item) => normalized.get(item.id) !== item.expected)
    .map((item) => item.id);

  return {
    surveyId: survey.id,
    form: survey.form ?? null,
    itemCount: survey.items.length,
    scoredItemCount:
      survey.scoredItemCount ??
      survey.items.filter((item) => item.type !== "attention").length,
    answeredCount: normalized.size,
    attention: {
      total: attentionItems.length,
      passed: attentionItems.length - attentionFailed.length,
      failed: attentionFailed,
    },
    profiles,
  };
}

/**
 * Corrected responses plus item metadata, used for exports.
 *
 * @param {object} survey
 * @param {object|Map} answers
 * @returns {object[]}
 */
export function getCorrectedAnswers(survey, answers) {
  const normalized = validateAnswers(survey, answers);
  return survey.items.map((item) => {
    const response = normalized.get(item.id);
    const attention = item.type === "attention";
    return {
      id: item.id,
      channel: item.channel,
      language: item.language,
      facet: item.facet,
      text: item.text,
      type: attention ? "attention" : "scored",
      reverseScored: Boolean(item.reverse),
      response,
      correctedResponse: attention
        ? response
        : correctResponse(response, item.reverse),
      ...(attention
        ? { expected: item.expected, attentionPassed: response === item.expected }
        : {}),
    };
  });
}
