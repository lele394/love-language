import test from "node:test";
import assert from "node:assert/strict";
import {
  buildSurvey,
  computeSurveyId,
  countAnswered,
  createPresentationOrder,
  createSeed,
  firstUnansweredIndex,
  isComplete,
  isOrderValid,
  resumeIndex,
} from "../assets/js/survey.js";
import { realSurvey, readQuestionsCsv } from "./helpers.js";

test("survey identity is deterministic for identical content", () => {
  const first = buildSurvey(readQuestionsCsv());
  const second = buildSurvey(readQuestionsCsv());
  assert.equal(first.id, second.id);
  assert.match(first.id, /^dual-[0-9a-f]{16}$/);
});

test("survey identity changes when item content changes", () => {
  const survey = realSurvey();
  const changedItems = survey.items.map((item, index) =>
    index === 0 ? { ...item, text: `${item.text} (edited)` } : item,
  );
  assert.notEqual(computeSurveyId(changedItems), survey.id);
});

test("presentation order contains every item exactly once", () => {
  const survey = realSurvey();
  const order = createPresentationOrder(survey.items, 12345);
  assert.equal(order.length, survey.items.length);
  assert.equal(new Set(order.map((item) => item.id)).size, survey.items.length);
  assert.ok(isOrderValid(order.map((item) => item.id), survey));
});

test("presentation order is interleaved without adjacent repeats", () => {
  const survey = realSurvey();
  for (const seed of [1, 2, 3, 99, 12345, 4294967295]) {
    const order = createPresentationOrder(survey.items, seed);
    for (let i = 1; i < order.length; i += 1) {
      assert.notEqual(
        order[i].language,
        order[i - 1].language,
        `seed ${seed}, position ${i}`,
      );
    }

    // Each complete five-item round contains all five languages.
    for (const start of [0, 5, 10, 15, 20, 25, 30, 35, 40, 45]) {
      const block = order.slice(start, start + 5);
      assert.equal(new Set(block.map((item) => item.language)).size, 5);
    }
  }
});

test("reverse-keyed items are spread evenly across rounds", () => {
  const survey = realSurvey();
  for (const seed of [1, 2, 3, 99, 12345, 4294967295]) {
    const order = createPresentationOrder(survey.items, seed);
    for (const start of [0, 5, 10, 15, 20, 25, 30, 35, 40, 45]) {
      const block = order.slice(start, start + 5);
      assert.equal(
        block.filter((item) => item.reverse).length,
        1,
        `seed ${seed}, round starting ${start}`,
      );
    }
  }
});

test("different seeds produce different orders but the same item set", () => {
  const survey = realSurvey();
  const first = createPresentationOrder(survey.items, 1).map((item) => item.id);
  const second = createPresentationOrder(survey.items, 2).map((item) => item.id);
  assert.notDeepEqual(first, second);
  assert.deepEqual([...first].sort(), [...second].sort());
});

test("order validation rejects duplicates, missing items, and unknown IDs", () => {
  const survey = realSurvey();
  const valid = createPresentationOrder(survey.items, 7).map((item) => item.id);
  assert.equal(isOrderValid(valid, survey), true);

  const duplicate = [...valid];
  duplicate[1] = duplicate[0];
  assert.equal(isOrderValid(duplicate, survey), false);

  const missing = valid.slice(1);
  assert.equal(isOrderValid(missing, survey), false);

  const unknown = [...valid];
  unknown[0] = "nope";
  assert.equal(isOrderValid(unknown, survey), false);
});

test("completion and answer counting are strict about the 1–6 range", () => {
  const survey = realSurvey();
  const answers = {};

  assert.equal(isComplete(survey, answers), false);
  assert.equal(countAnswered(survey, answers), 0);

  survey.items.forEach((item, index) => {
    answers[item.id] = (index % 6) + 1;
  });
  assert.equal(countAnswered(survey, answers), survey.items.length);
  assert.equal(isComplete(survey, answers), true);

  answers[survey.items[0].id] = 0;
  assert.equal(countAnswered(survey, answers), survey.items.length - 1);
  assert.equal(isComplete(survey, answers), false);
});

test("resumeIndex prefers the stored unanswered question, then the first gap", () => {
  const survey = realSurvey();
  const order = createPresentationOrder(survey.items, 4);
  const answers = {};

  answers[order[0].id] = 4;
  assert.equal(resumeIndex(survey, order, answers, 0), 1);
  assert.equal(firstUnansweredIndex(survey, order, answers), 1);

  assert.equal(resumeIndex(survey, order, answers, 10), 10);

  order.forEach((item) => {
    answers[item.id] = 4;
  });
  assert.equal(firstUnansweredIndex(survey, order, answers), -1);
  assert.equal(resumeIndex(survey, order, answers, 7), 7);
});

test("createSeed returns a usable unsigned 32-bit value", () => {
  const seed = createSeed();
  assert.ok(Number.isFinite(seed));
  assert.ok(seed >= 0);
  assert.ok(seed <= 0xffffffff);
});
