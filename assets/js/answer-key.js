/**
 * Versioned, URL-safe answer keys.
 *
 * The payload is JSON:
 *   { "v": 1, "s": "<survey-id>", "a": { "<item-id>": 1..6, ... } }
 *
 * Then Base64URL encoded. Base64 is NOT encryption. A results URL contains the
 * answers themselves. No names, emails, or other identifiers are included.
 */

import { ANSWER_KEY_VERSION, SCALE } from "./config.js";

export class AnswerKeyError extends Error {
  constructor(message, code = "invalid") {
    super(message);
    this.name = "AnswerKeyError";
    this.code = code;
  }
}

const MAX_KEY_LENGTH = 20000;

function isPlainObject(value) {
  return (
    value !== null &&
    typeof value === "object" &&
    !Array.isArray(value) &&
    Object.prototype.toString.call(value) === "[object Object]"
  );
}

function encodeBase64Url(text) {
  const bytes = new TextEncoder().encode(text);
  let binary = "";
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary)
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");
}

function decodeBase64Url(value) {
  const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
  const remainder = normalized.length % 4;
  if (remainder === 1) {
    throw new AnswerKeyError("The result link is not valid.", "invalid");
  }
  const padded = normalized + "=".repeat((4 - remainder) % 4);
  let binary;
  try {
    binary = atob(padded);
  } catch {
    throw new AnswerKeyError(
      "The result link is not valid Base64URL data.",
      "invalid",
    );
  }
  const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    throw new AnswerKeyError("The result link does not contain valid text.", "invalid");
  }
}

function getAnswer(answers, id) {
  if (answers instanceof Map) return answers.get(id);
  return answers?.[id];
}

/**
 * Encode a complete answer set. Throws if any answer is missing or malformed.
 *
 * @param {object} survey
 * @param {object|Map} answers
 * @returns {string}
 */
export function encodeAnswerKey(survey, answers) {
  if (!survey?.id || !Array.isArray(survey.items) || survey.items.length === 0) {
    throw new AnswerKeyError("A valid survey is required to encode answers.");
  }

  const compact = {};
  for (const item of survey.items) {
    const raw = getAnswer(answers, item.id);
    const value = Number(raw);
    if (
      !Number.isInteger(value) ||
      value < SCALE.min ||
      value > SCALE.max
    ) {
      throw new AnswerKeyError(
        `A valid response is required for "${item.id}".`,
        "invalid-answers",
      );
    }
    compact[item.id] = value;
  }

  const payload = {
    v: ANSWER_KEY_VERSION,
    s: survey.id,
    a: compact,
  };
  return encodeBase64Url(JSON.stringify(payload));
}

/**
 * Decode and strictly validate an answer key against the loaded survey.
 * External scores are never trusted; only responses are accepted.
 *
 * @param {string} key
 * @param {object} survey
 * @returns {{surveyId: string, answers: Record<string, number>}}
 */
export function decodeAnswerKey(key, survey) {
  if (!survey?.id || !Array.isArray(survey.items)) {
    throw new AnswerKeyError("The questionnaire is not available.");
  }
  if (typeof key !== "string" || key.trim() === "") {
    throw new AnswerKeyError("The result link is missing an answer key.", "missing");
  }

  const trimmed = key.trim();
  if (trimmed.length > MAX_KEY_LENGTH) {
    throw new AnswerKeyError("The result link is too long.", "invalid");
  }
  if (!/^[A-Za-z0-9_-]+$/.test(trimmed)) {
    throw new AnswerKeyError(
      "The result link contains characters that are not valid Base64URL.",
      "invalid",
    );
  }

  const json = decodeBase64Url(trimmed);
  let payload;
  try {
    payload = JSON.parse(json);
  } catch {
    throw new AnswerKeyError(
      "The result link does not contain a valid answer payload.",
      "invalid",
    );
  }

  if (!isPlainObject(payload)) {
    throw new AnswerKeyError("The result link has an invalid structure.", "invalid");
  }

  if (payload.v !== ANSWER_KEY_VERSION) {
    throw new AnswerKeyError(
      "This result link uses an unsupported answer-key version.",
      "unsupported-version",
    );
  }

  if (payload.s !== survey.id) {
    throw new AnswerKeyError(
      "This result link was created with a different version of the questionnaire. Ask the sender to retake the assessment and share a new link.",
      "survey-mismatch",
    );
  }

  if (!isPlainObject(payload.a)) {
    throw new AnswerKeyError("The result link is missing its answers.", "invalid");
  }

  const answers = {};
  for (const item of survey.items) {
    if (!Object.prototype.hasOwnProperty.call(payload.a, item.id)) {
      throw new AnswerKeyError(
        "This result link is incomplete. It does not contain an answer for every question.",
        "incomplete",
      );
    }
    const value = payload.a[item.id];
    if (
      !Number.isInteger(value) ||
      value < SCALE.min ||
      value > SCALE.max
    ) {
      throw new AnswerKeyError(
        "This result link contains an invalid response value.",
        "invalid-answers",
      );
    }
    answers[item.id] = value;
  }

  for (const id of Object.keys(payload.a)) {
    if (!survey.byId.has(id)) {
      throw new AnswerKeyError(
        "This result link contains answers for questions that are not part of the current questionnaire.",
        "survey-mismatch",
      );
    }
  }

  return { surveyId: payload.s, answers };
}

/**
 * Build a shareable results URL from any page URL.
 *
 * @param {string|URL} baseUrl
 * @param {string} key
 * @returns {string}
 */
export function buildShareUrl(baseUrl, key) {
  const url = new URL(baseUrl);
  url.search = "";
  url.hash = "";
  url.searchParams.set("answer_key", key);
  return url.toString();
}
