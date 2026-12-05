import test from "node:test";
import assert from "node:assert/strict";
import { LANGUAGES } from "../assets/js/config.js";
import {
  buildComparison,
  buildHighlights,
} from "../assets/js/compare-model.js";

function rows(relativeValues, absoluteValues) {
  return LANGUAGES.map((language, index) => ({
    language: language.name,
    relative: relativeValues[index],
    absolute: absoluteValues[index],
    rank: index + 1,
  }));
}

function topOf(list) {
  const max = Math.max(...list.map((row) => row.relative));
  return list
    .filter((row) => row.relative === max)
    .map((row) => row.language);
}

function view(form, inputRows, outputRows) {
  return {
    form,
    scoredItemCount: form === "deep" ? 100 : 50,
    profiles: {
      input: { top: topOf(inputRows), overallBand: "High", rows: inputRows },
      output: {
        top: topOf(outputRows),
        overallBand: "Elevated",
        rows: outputRows,
      },
    },
  };
}

function fixtures() {
  const a = view(
    "fast",
    rows([25, 20, 20, 20, 15], [90, 80, 70, 60, 50]),
    rows([20, 25, 20, 20, 15], [80, 90, 70, 60, 50]),
  );
  const b = view(
    "deep",
    rows([15, 25, 20, 20, 20], [60, 90, 70, 70, 60]),
    rows([15, 30, 20, 25, 10], [80, 90, 70, 80, 40]),
  );
  return { a, b };
}

test("comparison computes per-language deltas and leaders", () => {
  const { a, b } = fixtures();
  const comparison = buildComparison(a, b);
  const input = comparison.channels.input.rows;

  assert.deepEqual(
    input.map((row) => row.relativeDelta),
    [-10, 5, 0, 0, 5],
  );
  assert.deepEqual(
    input.map((row) => row.relativeLeader),
    ["a", "b", "tie", "tie", "b"],
  );
  assert.deepEqual(
    input.map((row) => row.absoluteDelta),
    [-30, 10, 0, 10, 10],
  );
  assert.equal(comparison.maxRelative, 10);
  assert.equal(comparison.maxAbsolute, 30);
});

test("match rows compare one person's reception with the other's expression", () => {
  const { a, b } = fixtures();
  const comparison = buildComparison(a, b);

  const aNeedsB = comparison.match.aNeedsB.rows;
  assert.deepEqual(
    aNeedsB.map((row) => row.relativeDelta),
    [-10, 10, 0, 5, -5],
  );
  assert.deepEqual(
    aNeedsB.map((row) => row.relativeLeader),
    ["left", "right", "tie", "right", "left"],
  );

  const bNeedsA = comparison.match.bNeedsA.rows;
  assert.deepEqual(
    bNeedsA.map((row) => row.relativeDelta),
    [5, 0, 0, 0, -5],
  );
  assert.deepEqual(
    bNeedsA.map((row) => row.relativeLeader),
    ["right", "tie", "tie", "tie", "left"],
  );

  assert.equal(comparison.maxMatchRelative, 10);
});

test("comparison summary keeps form and top-language information", () => {
  const { a, b } = fixtures();
  const comparison = buildComparison(a, b);

  assert.equal(comparison.summary.a.form, "fast");
  assert.equal(comparison.summary.b.form, "deep");
  assert.deepEqual(comparison.summary.a.inputTop, ["Words of Affirmation"]);
  assert.deepEqual(comparison.summary.b.outputTop, ["Quality Time"]);
});

test("highlights follow the selected metric and omit ties", () => {
  const { a, b } = fixtures();
  const comparison = buildComparison(a, b);

  const relative = buildHighlights(comparison, "relative", 3);
  assert.equal(relative.length, 3);
  assert.equal(relative[0].language, "Words of Affirmation");
  assert.equal(relative[0].leader, "a");
  assert.equal(relative[0].delta, 10);

  const absolute = buildHighlights(comparison, "absolute", 3);
  assert.equal(absolute[0].language, "Words of Affirmation");
  assert.equal(absolute[0].leader, "a");
  assert.equal(absolute[0].delta, 30);
});

test("identical profiles produce ties and a safe maximum scale", () => {
  const { a } = fixtures();
  const comparison = buildComparison(a, a);
  const input = comparison.channels.input.rows;

  assert.ok(input.every((row) => row.relativeDelta === 0));
  assert.ok(input.every((row) => row.relativeLeader === "tie"));
  assert.equal(buildHighlights(comparison).length, 0);
  assert.equal(comparison.maxRelative, 1);
  assert.equal(comparison.maxAbsolute, 1);
});
