/**
 * Questionnaire loading, identity, and presentation order.
 *
 * The CSV stays the single source of truth for item content. Presentation order
 * is derived at runtime so items from different languages are interleaved
 * rather than presented in long same-language runs.
 */

import {
  CHANNEL_KEYS,
  DEFAULT_FORM,
  FORMS,
  LANGUAGES,
} from "./config.js";
import { parseQuestionsCsv, SurveyValidationError } from "./csv.js";

async function fetchCsv(url) {
  let response;
  try {
    response = await fetch(url, {
      cache: "no-cache",
      headers: { Accept: "text/csv" },
    });
  } catch (error) {
    throw new Error(
      "The questionnaire file could not be loaded. If you opened this file directly from disk, serve the folder over HTTP instead (for example, python -m http.server).",
      { cause: error },
    );
  }

  if (!response.ok) {
    throw new Error(
      `The questionnaire file could not be loaded (HTTP ${response.status}).`,
    );
  }

  return response.text();
}

/**
 * Load the fast form and the deep supplement in parallel, then build both
 * surveys. The fast form is the shared base; the deep form is the base plus
 * the supplement. A broken supplement does not prevent the fast form loading.
 *
 * @returns {Promise<{fast: object, deep: object|null, deepError: Error|null}>}
 */
export async function loadForms() {
  const fastText = await fetchCsv(FORMS.fast.sources[0]);
  const fastParsed = parseQuestionsCsv(fastText);
  const fast = buildSurveyFromItems(fastParsed.items, {
    form: "fast",
    warnings: fastParsed.warnings,
  });

  let deep = null;
  let deepError = null;
  try {
    const deepText = await fetchCsv(FORMS.deep.sources[1]);
    const deepParsed = parseQuestionsCsv(deepText);
    deep = buildSurveyFromItems([...fastParsed.items, ...deepParsed.items], {
      form: "deep",
      warnings: [...fastParsed.warnings, ...deepParsed.warnings],
    });
  } catch (error) {
    deepError = error;
  }

  return { fast, deep, deepError };
}

/**
 * Load one form. Kept as a convenience for callers that do not need both.
 *
 * @param {"fast"|"deep"} formKey
 * @returns {Promise<object>}
 */
export async function loadSurvey(formKey = DEFAULT_FORM) {
  const forms = await loadForms();
  const survey = forms[formKey];
  if (!survey) {
    throw forms.deepError ?? new Error(`Unknown form "${formKey}".`);
  }
  return survey;
}

/**
 * Build a survey object from CSV text.
 *
 * @param {string} csvText
 * @param {{form?: string, warnings?: {message: string}[]}} options
 * @returns {object}
 */
export function buildSurvey(csvText, { form = DEFAULT_FORM, warnings = [] } = {}) {
  const parsed = parseQuestionsCsv(csvText);
  return buildSurveyFromItems(parsed.items, {
    form,
    warnings: [...warnings, ...parsed.warnings],
  });
}

/**
 * Build a survey object from already parsed items. Used when the deep form
 * combines the fast file with the deep supplement.
 *
 * @param {object[]} items
 * @param {{form?: string, warnings?: {message: string}[]}} options
 * @returns {object}
 */
export function buildSurveyFromItems(
  items,
  { form = DEFAULT_FORM, warnings = [] } = {},
) {
  const byId = new Map();
  const issues = [];
  for (const item of items) {
    if (byId.has(item.id)) {
      issues.push({
        line: item.line ?? null,
        field: "id",
        message: `Duplicate ID "${item.id}".`,
      });
      continue;
    }
    byId.set(item.id, item);
  }
  if (issues.length > 0) {
    throw new SurveyValidationError(issues);
  }

  const scoredItems = items.filter((item) => item.type !== "attention");
  const attentionItems = items.filter((item) => item.type === "attention");
  const counts = {};
  for (const item of scoredItems) {
    const key = `${item.channel}::${item.language}`;
    counts[key] = (counts[key] ?? 0) + 1;
  }

  const allWarnings = [...warnings];
  if (
    scoredItems.length > 50 &&
    attentionItems.length === 0 &&
    !allWarnings.some((warning) => /attention checks/i.test(warning.message))
  ) {
    allWarnings.push({
      message:
        "This item bank exceeds 50 scored items. The method recommends adding 1–2 explicit attention checks.",
    });
  }

  return {
    id: computeSurveyId(items),
    form,
    items,
    byId,
    warnings: allWarnings,
    counts,
    itemCount: items.length,
    scoredItemCount: scoredItems.length,
    attentionCount: attentionItems.length,
  };
}

function fnv1a(text, seed) {
  let hash = seed >>> 0;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, "0");
}

/**
 * Content-derived survey identity. Any edit to item content, keying, channel,
 * language, facet, or the set of IDs produces a new identity. Shared answer
 * keys are tied to it, so stale links fail explicitly rather than silently
 * changing meaning.
 *
 * @param {object[]} items
 * @returns {string}
 */
export function computeSurveyId(items) {
  const canonical = items
    .map((item) => {
      const base = {
        id: item.id,
        channel: item.channel,
        language: item.language,
        facet: item.facet,
        reverse: Boolean(item.reverse),
        text: item.text,
      };
      return item.type === "attention"
        ? { ...base, type: "attention", expected: item.expected }
        : base;
    })
    .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const serialized = JSON.stringify(canonical);
  return `dual-${fnv1a(serialized, 2166136261)}${fnv1a(serialized, 2246822519)}`;
}

/**
 * Build a deterministic, stratified interleaving for a survey.
 *
 * Each channel is presented as its own section. Within a section, one item
 * from every language is shown per "round", with language order shuffled by a
 * stored seed. This keeps adjacent items from clustering and distributes
 * reverse-keyed items without making the answer key order-dependent.
 *
 * @param {object[]} items
 * @param {number} seed
 * @returns {object[]}
 */
export function createPresentationOrder(items, seed) {
  const random = mulberry32(seed >>> 0);
  const ordered = [];
  let previousLanguage = null;
  const scoredItems = items.filter((item) => item.type !== "attention");
  const attentionItems = items.filter((item) => item.type === "attention");

  for (const channel of CHANNEL_KEYS) {
    const byLanguage = new Map(
      LANGUAGES.map((language) => [language.name, []]),
    );

    for (const item of scoredItems) {
      if (item.channel !== channel) continue;
      const list = byLanguage.get(item.language);
      if (list) list.push(item);
    }

    let maxLength = 0;
    for (const list of byLanguage.values()) {
      list.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
      maxLength = Math.max(maxLength, list.length);
    }

    // Place reverse-keyed items in different rounds for different languages.
    // One reverse per five-item round is the fast-form default; the deep form
    // has two reverse items per language, spaced by reverseStep so each round
    // still receives one reverse item.
    const slotsByLanguage = new Map();
    const maxReverseCount = Math.max(
      1,
      ...LANGUAGES.map(
        (language) =>
          byLanguage.get(language.name).filter((item) => item.reverse).length,
      ),
    );
    const reverseStep = Math.max(
      1,
      Math.floor(maxLength / maxReverseCount),
    );
    const reverseOffsets = Array.from(
      { length: reverseStep },
      (_, index) => index,
    );
    shuffle(reverseOffsets, random);

    LANGUAGES.forEach((language, languageIndex) => {
      const list = byLanguage.get(language.name);
      const slots = new Array(maxLength).fill(null);
      const reverseItems = list.filter((item) => item.reverse);
      const positiveItems = list.filter((item) => !item.reverse);
      shuffle(positiveItems, random);
      const offset =
        reverseOffsets[languageIndex % reverseOffsets.length] ?? 0;

      reverseItems.forEach((item, reverseIndex) => {
        let slot = (offset + reverseIndex * reverseStep) % maxLength;
        while (slots[slot]) {
          slot = (slot + 1) % maxLength;
        }
        slots[slot] = item;
      });

      let positiveIndex = 0;
      for (let slot = 0; slot < maxLength; slot += 1) {
        if (!slots[slot] && positiveIndex < positiveItems.length) {
          slots[slot] = positiveItems[positiveIndex];
          positiveIndex += 1;
        }
      }

      slotsByLanguage.set(language.name, slots);
    });

    for (let round = 0; round < maxLength; round += 1) {
      const languages = LANGUAGES.map((language) => language.name).filter(
        (name) => slotsByLanguage.get(name)[round],
      );
      shuffle(languages, random);

      // Avoid placing the same language at both sides of a round boundary.
      if (
        previousLanguage &&
        languages.length > 1 &&
        languages[0] === previousLanguage
      ) {
        const swapIndex = languages.findIndex(
          (name) => name !== previousLanguage,
        );
        if (swapIndex > 0) {
          [languages[0], languages[swapIndex]] = [
            languages[swapIndex],
            languages[0],
          ];
        }
      }

      for (const name of languages) {
        ordered.push(slotsByLanguage.get(name)[round]);
        previousLanguage = name;
      }
    }
  }

  if (attentionItems.length === 0) return ordered;

  const result = [...ordered];
  const attentionOrder = [...attentionItems];
  shuffle(attentionOrder, random);
  const baseLength = ordered.length;
  attentionOrder.forEach((item, index) => {
    const position =
      Math.floor(((index + 1) * baseLength) / (attentionOrder.length + 1)) +
      index;
    result.splice(position, 0, item);
  });

  return result;
}

function mulberry32(seed) {
  let value = seed >>> 0;
  return function next() {
    value = (value + 0x6d2b79f5) >>> 0;
    let t = value;
    t = Math.imul(t ^ (t >>> 15), 1 | t);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffle(list, random) {
  for (let i = list.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
}

export function createSeed() {
  try {
    if (globalThis.crypto?.getRandomValues) {
      const values = new Uint32Array(1);
      globalThis.crypto.getRandomValues(values);
      return values[0] || 1;
    }
  } catch {
    // Fall through to a non-cryptographic seed.
  }
  return (Date.now() ^ Math.floor(Math.random() * 0xffffffff)) >>> 0 || 1;
}

/**
 * Check that a saved order is exactly this survey's item set, once each.
 *
 * @param {string[]} order
 * @param {object} survey
 * @returns {boolean}
 */
export function isOrderValid(order, survey) {
  if (!Array.isArray(order) || order.length !== survey.items.length) {
    return false;
  }
  const seen = new Set();
  for (const id of order) {
    if (typeof id !== "string" || !survey.byId.has(id) || seen.has(id)) {
      return false;
    }
    seen.add(id);
  }
  return true;
}

export function isComplete(survey, answers) {
  return survey.items.every((item) => {
    const value = answers?.[item.id];
    return Number.isInteger(value) && value >= 1 && value <= 6;
  });
}

export function countAnswered(survey, answers) {
  let count = 0;
  for (const item of survey.items) {
    const value = answers?.[item.id];
    if (Number.isInteger(value) && value >= 1 && value <= 6) count += 1;
  }
  return count;
}

export function firstUnansweredIndex(survey, order, answers) {
  return order.findIndex((item) => {
    const value = answers?.[item.id];
    return !(Number.isInteger(value) && value >= 1 && value <= 6);
  });
}

/**
 * Pick the best place to resume. If the stored question has been answered but
 * gaps remain, continue at the first gap. If everything is answered, keep the
 * stored position (the app shows the completion state instead).
 */
export function resumeIndex(survey, order, answers, savedIndex) {
  const safeIndex =
    Number.isInteger(savedIndex) &&
    savedIndex >= 0 &&
    savedIndex < order.length
      ? savedIndex
      : 0;

  const storedItem = order[safeIndex];
  if (storedItem && !answers?.[storedItem.id]) {
    return safeIndex;
  }

  const gap = firstUnansweredIndex(survey, order, answers);
  return gap >= 0 ? gap : safeIndex;
}
