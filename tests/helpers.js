import { readFileSync } from "node:fs";
import { LANGUAGES } from "../assets/js/config.js";
import { parseQuestionsCsv } from "../assets/js/csv.js";
import { buildSurvey, buildSurveyFromItems } from "../assets/js/survey.js";

export const LANGUAGE_NAMES = LANGUAGES.map((language) => language.name);

export function readQuestionsCsv() {
  return readFileSync(new URL("../data/questions.csv", import.meta.url), "utf8");
}

export function readDeepCsv() {
  return readFileSync(
    new URL("../data/questions-deep.csv", import.meta.url),
    "utf8",
  );
}

export function realSurvey() {
  return buildSurvey(readQuestionsCsv());
}

export function deepSurvey() {
  const fast = parseQuestionsCsv(readQuestionsCsv());
  const extra = parseQuestionsCsv(readDeepCsv());
  return buildSurveyFromItems([...fast.items, ...extra.items], {
    form: "deep",
    warnings: [...fast.warnings, ...extra.warnings],
  });
}

export function csvEscape(value) {
  const text = String(value);
  if (/[",\r\n]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}

export function makeCsv(headers, rows) {
  return [
    headers.join(","),
    ...rows.map((row) => headers.map((header) => csvEscape(row[header] ?? "")).join(",")),
  ].join("\n");
}

/**
 * A minimal but complete 10-row bank: one item for every channel-language
 * combination. It is valid, though the loader warns about low item counts.
 */
export function minimalRows() {
  const rows = [];
  for (const channel of ["input", "output"]) {
    for (const language of LANGUAGE_NAMES) {
      const number = String(rows.length + 1).padStart(2, "0");
      rows.push({
        id: `${channel[0]}${number}`,
        channel,
        language,
        facet: "general",
        reverse: "false",
        text: `A statement for ${channel} ${language}.`,
      });
    }
  }
  return rows;
}

export const HEADERS = [
  "id",
  "channel",
  "language",
  "facet",
  "reverse",
  "text",
];

export function answersWithCorrected(survey, targetForItem) {
  const answers = {};
  for (const item of survey.items) {
    const target = targetForItem(item);
    const corrected = Math.max(1, Math.min(6, Math.round(target)));
    answers[item.id] = item.reverse ? 7 - corrected : corrected;
  }
  return answers;
}

export function answersAllCorrected(survey, corrected) {
  return answersWithCorrected(survey, () => corrected);
}

export function answersByLanguageMeans(survey, means) {
  const groupSizes = new Map();
  for (const item of survey.items) {
    const key = `${item.channel}::${item.language}`;
    groupSizes.set(key, (groupSizes.get(key) ?? 0) + 1);
  }

  const counters = new Map();
  return answersWithCorrected(survey, (item) => {
    const key = `${item.channel}::${item.language}`;
    const index = counters.get(key) ?? 0;
    counters.set(key, index + 1);

    const target = means[item.language] ?? 4;
    const count = groupSizes.get(key) ?? 1;
    const base = Math.floor(target);
    const remainder = Math.round((target - base) * count);
    return index < remainder ? base + 1 : base;
  });
}

export function customSurvey(counts, correctdBasis = 4) {
  const items = [];
  for (const channel of ["input", "output"]) {
    for (const language of LANGUAGE_NAMES) {
      const count = counts[language] ?? 0;
      for (let index = 0; index < count; index += 1) {
        const id = `${channel[0]}-${language.slice(0, 2).toLowerCase()}-${index + 1}`;
        items.push({
          id,
          channel,
          language,
          facet: "general",
          reverse: false,
          text: `Custom item ${id}`,
          line: index + 2,
        });
      }
    }
  }
  return {
    id: "custom-survey",
    items,
    byId: new Map(items.map((item) => [item.id, item])),
    warnings: [],
    counts: {},
    itemCount: items.length,
    correctdBasis,
  };
}

export class FakeStorage {
  constructor(initial = {}) {
    this.map = new Map(Object.entries(initial));
  }

  getItem(key) {
    return this.map.has(key) ? this.map.get(key) : null;
  }

  setItem(key, value) {
    this.map.set(key, String(value));
  }

  removeItem(key) {
    this.map.delete(key);
  }
}
