import test from "node:test";
import assert from "node:assert/strict";
import {
  clearLocalData,
  clearProgress,
  createProgress,
  loadProgress,
  saveProgress,
  validateProgress,
} from "../assets/js/storage.js";
import { PROGRESS_VERSION, STORAGE_KEYS } from "../assets/js/config.js";
import { FakeStorage } from "./helpers.js";

function makeProgress(overrides = {}) {
  return {
    ...createProgress({
      surveyId: "dual-test",
      order: ["a", "b", "c"],
      seed: 42,
    }),
    ...overrides,
  };
}

test("progress saves, stamps a time, and restores with answers intact", () => {
  const storage = new FakeStorage();
  const progress = makeProgress();
  progress.answers.b = 4;
  progress.currentIndex = 1;

  const saved = saveProgress(progress, storage);
  assert.equal(saved.ok, true);
  assert.match(saved.savedAt, /^\d{4}-\d{2}-\d{2}T/);

  const loaded = loadProgress(storage);
  assert.equal(loaded.status, "ok");
  assert.equal(loaded.progress.surveyId, "dual-test");
  assert.equal(loaded.progress.currentIndex, 1);
  assert.deepEqual(loaded.progress.answers, { b: 4 });
  assert.equal(loaded.progress.updatedAt, saved.savedAt);
});

test("missing and corrupted progress are distinguished", () => {
  assert.equal(loadProgress(new FakeStorage()).status, "none");

  const storage = new FakeStorage({
    [STORAGE_KEYS.progress]: "{not json",
  });
  const corrupted = loadProgress(storage);
  assert.equal(corrupted.status, "invalid");
  assert.match(corrupted.error, /valid JSON/);
});

test("invalid progress shapes are rejected rather than partially restored", () => {
  const storage = new FakeStorage();
  const cases = [
    makeProgress({ version: PROGRESS_VERSION + 1 }),
    makeProgress({ surveyId: "" }),
    makeProgress({ order: [] }),
    makeProgress({ order: ["a", "a", "b"] }),
    makeProgress({ currentIndex: 3 }),
    makeProgress({ currentIndex: -1 }),
    makeProgress({ seed: "x" }),
    makeProgress({ answers: { a: 0 } }),
    makeProgress({ answers: { a: 7 } }),
    makeProgress({ answers: { a: 2.5 } }),
    makeProgress({ updatedAt: "" }),
  ];

  for (const progress of cases) {
    assert.ok(validateProgress(progress), JSON.stringify(progress));
    storage.setItem(STORAGE_KEYS.progress, JSON.stringify(progress));
    assert.equal(loadProgress(storage).status, "invalid");
  }
});

test("progress can be cleared without affecting the theme", () => {
  const storage = new FakeStorage({
    [STORAGE_KEYS.progress]: JSON.stringify(makeProgress()),
    [STORAGE_KEYS.theme]: "dark",
  });
  clearProgress(storage);
  assert.equal(storage.getItem(STORAGE_KEYS.progress), null);
  assert.equal(storage.getItem(STORAGE_KEYS.theme), "dark");
});

test("fast and deep progress use separate keys and clear independently", () => {
  const storage = new FakeStorage();
  const fast = createProgress({
    surveyId: "dual-fast",
    form: "fast",
    order: ["a"],
    seed: 1,
  });
  const deep = createProgress({
    surveyId: "dual-deep",
    form: "deep",
    order: ["b"],
    seed: 2,
  });

  assert.equal(saveProgress(fast, storage).ok, true);
  assert.equal(saveProgress(deep, storage).ok, true);
  assert.equal(loadProgress(storage, "fast").progress.surveyId, "dual-fast");
  assert.equal(loadProgress(storage, "deep").progress.surveyId, "dual-deep");

  clearProgress(storage, "fast");
  assert.equal(loadProgress(storage, "fast").status, "none");
  assert.equal(loadProgress(storage, "deep").status, "ok");

  clearLocalData(storage);
  assert.equal(loadProgress(storage, "deep").status, "none");
});

test("clearLocalData removes both progress and theme", () => {
  const storage = new FakeStorage({
    [STORAGE_KEYS.progress]: JSON.stringify(makeProgress()),
    [STORAGE_KEYS.theme]: "light",
  });
  clearLocalData(storage);
  assert.equal(storage.getItem(STORAGE_KEYS.progress), null);
  assert.equal(storage.getItem(STORAGE_KEYS.theme), null);
});

test("unavailable storage is reported instead of throwing", () => {
  assert.equal(loadProgress(null).status, "unavailable");
  assert.equal(
    saveProgress(makeProgress(), null).ok,
    false,
  );
  assert.equal(clearProgress(null).ok, false);

  const brokenRead = {
    getItem() {
      throw new Error("blocked");
    },
    setItem() {},
    removeItem() {},
  };
  assert.equal(loadProgress(brokenRead).status, "unavailable");

  const brokenWrite = {
    getItem() {
      return null;
    },
    setItem() {
      throw new Error("quota");
    },
    removeItem() {},
  };
  const result = saveProgress(makeProgress(), brokenWrite);
  assert.equal(result.ok, false);
  assert.match(result.error, /could not be saved/i);
});
