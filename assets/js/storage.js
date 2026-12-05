/**
 * Local-only progress persistence.
 *
 * Schema:
 * {
 *   version, surveyId, answers, currentIndex, order, seed, updatedAt
 * }
 */

import {
  DEFAULT_FORM,
  FORM_KEYS,
  PROGRESS_VERSION,
  SCALE,
  STORAGE_KEYS,
} from "./config.js";

function resolveStorage(storage) {
  if (storage !== undefined) return storage;
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

function isPlainObject(value) {
  return (
    value !== null &&
    typeof value === "object" &&
    !Array.isArray(value) &&
    Object.prototype.toString.call(value) === "[object Object]"
  );
}

function progressKey(form = DEFAULT_FORM) {
  return FORM_KEYS.includes(form) && form === "deep"
    ? STORAGE_KEYS.progressDeep
    : STORAGE_KEYS.progress;
}

/**
 * Return a human-readable error, or null when the progress object is valid.
 */
export function validateProgress(progress) {
  if (!isPlainObject(progress)) return "Saved progress is not an object.";
  if (progress.version !== PROGRESS_VERSION) {
    return "Saved progress was written by a different app version.";
  }
  if (typeof progress.surveyId !== "string" || !progress.surveyId) {
    return "Saved progress is missing its questionnaire version.";
  }
  if (progress.form !== undefined && !FORM_KEYS.includes(progress.form)) {
    return "Saved progress has an unknown assessment form.";
  }
  if (!Array.isArray(progress.order) || progress.order.length === 0) {
    return "Saved progress is missing its question order.";
  }
  if (progress.order.some((id) => typeof id !== "string")) {
    return "Saved progress contains an invalid question order.";
  }
  if (new Set(progress.order).size !== progress.order.length) {
    return "Saved progress contains duplicate question IDs in its order.";
  }
  if (
    !Number.isInteger(progress.currentIndex) ||
    progress.currentIndex < 0 ||
    progress.currentIndex >= progress.order.length
  ) {
    return "Saved progress has an invalid current question.";
  }
  if (!Number.isFinite(progress.seed)) {
    return "Saved progress has an invalid order seed.";
  }
  if (!isPlainObject(progress.answers)) {
    return "Saved progress has no answer data.";
  }
  for (const [id, value] of Object.entries(progress.answers)) {
    if (typeof id !== "string" || !Number.isInteger(value)) {
      return "Saved progress contains an invalid answer.";
    }
    if (value < SCALE.min || value > SCALE.max) {
      return "Saved progress contains an out-of-range answer.";
    }
  }
  if (typeof progress.updatedAt !== "string" || !progress.updatedAt) {
    return "Saved progress is missing its save time.";
  }
  return null;
}

/**
 * @param {Storage|null|undefined} storage
 * @returns {{status: "ok"|"none"|"invalid"|"unavailable", progress: object|null, error: string|null}}
 */
export function loadProgress(storage, form = DEFAULT_FORM) {
  const store = resolveStorage(storage);
  if (!store) {
    return {
      status: "unavailable",
      progress: null,
      error: "Local storage is not available in this browser.",
    };
  }

  let raw;
  try {
    raw = store.getItem(progressKey(form));
  } catch {
    return {
      status: "unavailable",
      progress: null,
      error: "Saved progress could not be read from this browser.",
    };
  }

  if (!raw) {
    return { status: "none", progress: null, error: null };
  }

  let progress;
  try {
    progress = JSON.parse(raw);
  } catch {
    return {
      status: "invalid",
      progress: null,
      error: "Saved progress was not valid JSON.",
    };
  }

  const error = validateProgress(progress);
  if (error) {
    return { status: "invalid", progress: null, error };
  }

  return { status: "ok", progress, error: null };
}

/**
 * Save progress, stamping the current time.
 *
 * @returns {{ok: boolean, progress?: object, savedAt?: string, error?: string}}
 */
export function saveProgress(progress, storage) {
  const store = resolveStorage(storage);
  if (!store) {
    return { ok: false, error: "Local storage is not available in this browser." };
  }

  const savedAt = new Date().toISOString();
  const payload = { ...progress, updatedAt: savedAt };
  const error = validateProgress(payload);
  if (error) {
    return { ok: false, error };
  }

  try {
    store.setItem(progressKey(payload.form), JSON.stringify(payload));
  } catch {
    return {
      ok: false,
      error: "Progress could not be saved. Local storage may be full or blocked.",
    };
  }

  return { ok: true, progress: payload, savedAt };
}

export function createProgress({
  surveyId,
  form = DEFAULT_FORM,
  order,
  seed,
}) {
  return {
    version: PROGRESS_VERSION,
    surveyId,
    form,
    answers: {},
    currentIndex: 0,
    order: [...order],
    seed,
    updatedAt: new Date().toISOString(),
  };
}

export function clearProgress(storage, form = DEFAULT_FORM) {
  const store = resolveStorage(storage);
  if (!store) return { ok: false };
  try {
    store.removeItem(progressKey(form));
    return { ok: true };
  } catch {
    return { ok: false };
  }
}

export function clearLocalData(storage) {
  const store = resolveStorage(storage);
  if (!store) return { ok: false };
  try {
    store.removeItem(STORAGE_KEYS.progress);
    store.removeItem(STORAGE_KEYS.progressDeep);
    store.removeItem(STORAGE_KEYS.theme);
    return { ok: true };
  } catch {
    return { ok: false };
  }
}
