/**
 * Versioned, URL-safe answer keys.
 *
 * Version 2 is compact binary:
 *   byte 0        schema version (2)
 *   bytes 1..8    survey fingerprint (the 16 hex characters of survey.id)
 *   bytes 9..     responses packed at 3 bits each, in canonical item-ID order
 *
 * The binary payload is Base64URL encoded. Version 1 JSON payloads are still
 * decoded so previously shared links keep working.
 *
 * Base64 is NOT encryption. A results URL contains the answers themselves. No
 * names, emails, or other identifiers are included.
 */

import {
  ANSWER_KEY_VERSION,
  LEGACY_ANSWER_KEY_VERSION,
  SCALE,
} from "./config.js";
import { encodeShareName } from "./share-name.js";

export class AnswerKeyError extends Error {
  constructor(message, code = "invalid") {
    super(message);
    this.name = "AnswerKeyError";
    this.code = code;
  }
}

const MAX_KEY_LENGTH = 20000;
const HEADER_BYTES = 9;
const BITS_PER_ANSWER = 3;
const ANSWER_MASK = 0x7;

function isPlainObject(value) {
  return (
    value !== null &&
    typeof value === "object" &&
    !Array.isArray(value) &&
    Object.prototype.toString.call(value) === "[object Object]"
  );
}

function isSupportedVersion(value) {
  return (
    value === LEGACY_ANSWER_KEY_VERSION || value === ANSWER_KEY_VERSION
  );
}

function bytesToBase64Url(bytes) {
  let binary = "";
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }
  return btoa(binary)
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");
}

function base64UrlToBytes(value) {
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
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}

function decodeUtf8(bytes) {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    throw new AnswerKeyError(
      "The result link does not contain valid text.",
      "invalid",
    );
  }
}

function getAnswer(answers, id) {
  if (answers instanceof Map) return answers.get(id);
  return answers?.[id];
}

function sortByItemId(items) {
  return [...items].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

function hexToBytes(hex) {
  const bytes = new Uint8Array(hex.length / 2);
  for (let index = 0; index < bytes.length; index += 1) {
    bytes[index] = Number.parseInt(
      hex.slice(index * 2, index * 2 + 2),
      16,
    );
  }
  return bytes;
}

function surveyFingerprint(survey) {
  const match = /^dual-([0-9a-f]{16})$/.exec(survey?.id ?? "");
  if (!match) {
    throw new AnswerKeyError(
      "This questionnaire identity cannot be encoded in a compact answer key.",
      "invalid-survey",
    );
  }
  return hexToBytes(match[1]);
}

function bytesEqual(left, right) {
  if (left.length !== right.length) return false;
  for (let index = 0; index < left.length; index += 1) {
    if (left[index] !== right[index]) return false;
  }
  return true;
}

/**
 * Pack 1–6 responses into 3-bit values, most significant bit first.
 * Any unused low bits in the final byte are zero.
 */
function packAnswers(values) {
  const packed = new Uint8Array(
    Math.ceil((values.length * BITS_PER_ANSWER) / 8),
  );
  let buffer = 0;
  let bits = 0;
  let index = 0;

  for (const value of values) {
    buffer = (buffer << BITS_PER_ANSWER) | (value - SCALE.min);
    bits += BITS_PER_ANSWER;
    while (bits >= 8) {
      bits -= 8;
      packed[index] = (buffer >>> bits) & 0xff;
      index += 1;
    }
    buffer &= (1 << bits) - 1;
  }

  if (bits > 0) {
    packed[index] = (buffer << (8 - bits)) & 0xff;
  }

  return packed;
}

function unpackAnswers(bytes, count) {
  const paddingBits =
    Math.ceil((count * BITS_PER_ANSWER) / 8) * 8 -
    count * BITS_PER_ANSWER;

  if (paddingBits > 0) {
    const mask = (1 << paddingBits) - 1;
    if ((bytes[bytes.length - 1] & mask) !== 0) {
      throw new AnswerKeyError(
        "The result link contains invalid padding bits.",
        "invalid",
      );
    }
  }

  const values = [];
  let buffer = 0;
  let bits = 0;

  for (const byte of bytes) {
    buffer = (buffer << 8) | byte;
    bits += 8;
    while (bits >= BITS_PER_ANSWER && values.length < count) {
      bits -= BITS_PER_ANSWER;
      const value = ((buffer >>> bits) & ANSWER_MASK) + SCALE.min;
      if (value < SCALE.min || value > SCALE.max) {
        throw new AnswerKeyError(
          "This result link contains an invalid response value.",
          "invalid-answers",
        );
      }
      values.push(value);
    }
    buffer &= (1 << bits) - 1;
    if (values.length === count) break;
  }

  if (values.length !== count) {
    throw new AnswerKeyError(
      "This result link is incomplete. It does not contain an answer for every question.",
      "incomplete",
    );
  }

  return values;
}

function encodeCompact(survey, answers) {
  const items = sortByItemId(survey.items);
  const values = [];

  for (const item of items) {
    const value = Number(getAnswer(answers, item.id));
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
    values.push(value);
  }

  const packed = packAnswers(values);
  const payload = new Uint8Array(HEADER_BYTES + packed.length);
  payload[0] = ANSWER_KEY_VERSION;
  payload.set(surveyFingerprint(survey), 1);
  payload.set(packed, HEADER_BYTES);
  return bytesToBase64Url(payload);
}

function decodeCompact(bytes, survey) {
  if (!Number.isInteger(survey?.items?.length) || survey.items.length === 0) {
    throw new AnswerKeyError(
      "The questionnaire is not available.",
      "invalid-survey",
    );
  }
  if (bytes.length < HEADER_BYTES) {
    throw new AnswerKeyError(
      "This result link is incomplete. It is missing its header.",
      "incomplete",
    );
  }

  if (!bytesEqual(bytes.subarray(1, HEADER_BYTES), surveyFingerprint(survey))) {
    throw new AnswerKeyError(
      "This result link was created with a different version of the questionnaire. Ask the sender to retake the assessment and share a new link.",
      "survey-mismatch",
    );
  }

  const items = sortByItemId(survey.items);
  const expectedLength =
    HEADER_BYTES + Math.ceil((items.length * BITS_PER_ANSWER) / 8);
  if (bytes.length !== expectedLength) {
    throw new AnswerKeyError(
      bytes.length < expectedLength
        ? "This result link is incomplete. It does not contain an answer for every question."
        : "This result link contains unexpected trailing data.",
      bytes.length < expectedLength ? "incomplete" : "invalid",
    );
  }

  const values = unpackAnswers(bytes.subarray(HEADER_BYTES), items.length);
  const answers = {};
  items.forEach((item, index) => {
    answers[item.id] = values[index];
  });

  return { surveyId: survey.id, answers };
}

function decodeLegacyJson(text, survey) {
  let payload;
  try {
    payload = JSON.parse(text);
  } catch {
    throw new AnswerKeyError(
      "The result link does not contain a valid answer payload.",
      "invalid",
    );
  }

  if (!isPlainObject(payload)) {
    throw new AnswerKeyError(
      "The result link has an invalid structure.",
      "invalid",
    );
  }

  if (!isSupportedVersion(payload.v)) {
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
    throw new AnswerKeyError(
      "The result link is missing its answers.",
      "invalid",
    );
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
 * Encode a complete answer set as a compact binary key.
 *
 * @param {object} survey
 * @param {object|Map} answers
 * @returns {string}
 */
export function encodeAnswerKey(survey, answers) {
  if (!survey?.id || !Array.isArray(survey.items) || survey.items.length === 0) {
    throw new AnswerKeyError("A valid survey is required to encode answers.");
  }
  return encodeCompact(survey, answers);
}

/**
 * Decode and strictly validate an answer key against the loaded survey.
 * Compact version 2 keys and legacy version 1 JSON keys are accepted.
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

  const bytes = base64UrlToBytes(trimmed);
  if (bytes.length === 0) {
    throw new AnswerKeyError("The result link is not valid.", "invalid");
  }

  if (bytes[0] === ANSWER_KEY_VERSION) {
    return decodeCompact(bytes, survey);
  }

  // Legacy keys are JSON objects, which begin with "{".
  if (bytes[0] === 0x7b) {
    return decodeLegacyJson(decodeUtf8(bytes), survey);
  }

  // A small or high-bit first byte looks like a binary schema version we do
  // not understand. Printable text is a malformed payload, not a version.
  if (bytes[0] < 0x20 || bytes[0] >= 0x7f) {
    throw new AnswerKeyError(
      "This result link uses an unsupported answer-key version.",
      "unsupported-version",
    );
  }

  throw new AnswerKeyError(
    "The result link does not contain a valid answer payload.",
    "invalid",
  );
}

/**
 * Build a comparison URL. The keys and optional names travel in the hash so
 * they are not sent to the server.
 *
 * @param {string|URL} baseUrl
 * @param {string} keyA
 * @param {string} [keyB]
 * @param {{a?: string, b?: string}} [names]
 * @returns {string}
 */
export function buildCompareUrl(baseUrl, keyA, keyB = "", names = {}) {
  const url = new URL(baseUrl);
  url.search = "";
  url.hash = "";
  const params = new URLSearchParams();
  params.set("a", keyA);
  if (keyB) params.set("b", keyB);
  const nameA = encodeShareName(names.a);
  const nameB = encodeShareName(names.b);
  if (nameA) params.set("an", nameA);
  if (nameB) params.set("bn", nameB);
  url.hash = params.toString();
  return url.toString();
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
