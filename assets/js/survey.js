/**
 * Questionnaire loading, identity, and presentation order.
 *
 * The CSV stays the single source of truth for item content. Presentation order
 * is derived at runtime so items from different languages are interleaved
 * rather than presented in long same-language runs.
 */

import {
  CHANNEL_KEYS,
  CSV_URL,
  LANGUAGES,
} from "./config.js";
import { parseQuestionsCsv } from "./csv.js";

/**
 * @param {URL|string} url
 * @returns {Promise<object>}
 */
export async function loadSurvey(url = CSV_URL) {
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

  return buildSurvey(await response.text());
}

/**
 * Build a survey object from CSV text.
 *
 * @param {string} csvText
 * @returns {{
 *   id: string,
 *   items: object[],
 *   byId: Map<string, object>,
 *   warnings: {message: string}[],
 *   counts: Record<string, number>
 * }}
 */
export function buildSurvey(csvText) {
  const { items, warnings } = parseQuestionsCsv(csvText);
  const byId = new Map(items.map((item) => [item.id, item]));
  const counts = {};
  for (const item of items) {
    const key = `${item.channel}::${item.language}`;
    counts[key] = (counts[key] ?? 0) + 1;
  }

  return {
    id: computeSurveyId(items),
    items,
    byId,
    warnings,
    counts,
    itemCount: items.length,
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
    .map((item) => ({
      id: item.id,
      channel: item.channel,
      language: item.language,
      facet: item.facet,
      reverse: Boolean(item.reverse),
      text: item.text,
    }))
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

  for (const channel of CHANNEL_KEYS) {
    const byLanguage = new Map(
      LANGUAGES.map((language) => [language.name, []]),
    );

    for (const item of items) {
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
    // With the default 5 × 5 structure this yields exactly one reverse item
    // per round, while positive items are shuffled into the remaining slots.
    const slotsByLanguage = new Map();
    const reverseOffsets = Array.from(
      { length: maxLength },
      (_, index) => index,
    );
    shuffle(reverseOffsets, random);

    LANGUAGES.forEach((language, languageIndex) => {
      const list = byLanguage.get(language.name);
      const slots = new Array(maxLength).fill(null);
      const reverseItems = list.filter((item) => item.reverse);
      const positiveItems = list.filter((item) => !item.reverse);
      shuffle(positiveItems, random);
      const offset = reverseOffsets[languageIndex] ?? 0;

      reverseItems.forEach((item, reverseIndex) => {
        let slot = (offset + reverseIndex) % maxLength;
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

  return ordered;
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
