import test from "node:test";
import assert from "node:assert/strict";
import {
  ScoringError,
  correctResponse,
  getCorrectedAnswers,
  scoreSurvey,
  validateAnswers,
} from "../assets/js/scoring.js";
import {
  answersAllCorrected,
  answersByLanguageMeans,
  customSurvey,
  realSurvey,
} from "./helpers.js";

function close(actual, expected, epsilon = 1e-9) {
  assert.ok(
    Math.abs(actual - expected) < epsilon,
    `expected ${actual} to be within ${epsilon} of ${expected}`,
  );
}

test("scale endpoints produce 0 and 100 absolute intensity with equal shares", () => {
  const survey = realSurvey();

  const low = scoreSurvey(survey, answersAllCorrected(survey, 1));
  for (const key of ["input", "output"]) {
    const profile = low.profiles[key];
    close(profile.overallAbsolute, 0);
    assert.deepEqual(
      profile.rows.map((row) => Math.round(row.absolute)),
      [0, 0, 0, 0, 0],
    );
    for (const row of profile.rows) close(row.relative, 20);
    close(profile.relativeTotal, 100);
  }

  const high = scoreSurvey(survey, answersAllCorrected(survey, 6));
  for (const key of ["input", "output"]) {
    const profile = high.profiles[key];
    close(profile.overallAbsolute, 100);
    for (const row of profile.rows) {
      close(row.absolute, 100);
      close(row.relative, 20);
    }
    assert.equal(profile.top.length, 5);
    assert.ok(profile.rows.every((row) => row.rank === 1));
  }
});

test("reverse scoring is corrected to 7 - raw before averaging", () => {
  assert.equal(correctResponse(2, true), 5);
  assert.equal(correctResponse(2, false), 2);
  assert.equal(correctResponse(6, true), 1);
  assert.throws(() => correctResponse(0, false), ScoringError);
  assert.throws(() => correctResponse(7, false), ScoringError);
  assert.throws(() => correctResponse(2.5, false), ScoringError);
});

test("the known category-mean example matches A_L and R_L exactly", () => {
  const survey = realSurvey();
  const answers = answersByLanguageMeans(survey, {
    "Words of Affirmation": 5.6,
    "Quality Time": 5,
    "Physical Touch": 4.6,
    "Acts of Service": 4,
    "Receiving Gifts": 3.4,
  });

  const score = scoreSurvey(survey, answers);
  const profile = score.profiles.input;
  const rows = new Map(profile.rows.map((row) => [row.language, row]));

  const expected = [
    ["Words of Affirmation", 24.7787610619, 92, 1],
    ["Quality Time", 22.1238938053, 80, 2],
    ["Physical Touch", 20.3539823009, 72, 3],
    ["Acts of Service", 17.6991150442, 60, 4],
    ["Receiving Gifts", 15.0442477876, 48, 5],
  ];

  for (const [language, relative, absolute, rank] of expected) {
    const row = rows.get(language);
    close(row.relative, relative, 1e-6);
    close(row.absolute, absolute);
    assert.equal(row.rank, rank);
  }

  close(profile.overallAbsolute, 70.4);
  close(profile.relativeTotal, 100);
  assert.deepEqual(profile.top, ["Words of Affirmation"]);
  assert.equal(profile.rows[0].language, "Words of Affirmation");
});

test("unit weighting makes unequal item counts harmless", () => {
  const survey = customSurvey({
    "Words of Affirmation": 1,
    "Quality Time": 2,
    "Physical Touch": 3,
    "Acts of Service": 4,
    "Receiving Gifts": 5,
  });
  const answers = answersAllCorrected(survey, 4);
  const score = scoreSurvey(survey, answers);

  for (const key of ["input", "output"]) {
    const profile = score.profiles[key];
    assert.equal(profile.itemCount, 15);
    close(profile.overallAbsolute, 60);
    for (const row of profile.rows) {
      close(row.meanCorrected, 4);
      close(row.absolute, 60);
      close(row.relative, 20);
    }
  }
});

test("input and output profiles are independent", () => {
  const survey = realSurvey();
  const answers = {};
  for (const item of survey.items) {
    const target = item.channel === "input" ? 6 : 1;
    answers[item.id] = item.reverse ? 7 - target : target;
  }
  const score = scoreSurvey(survey, answers);
  close(score.profiles.input.overallAbsolute, 100);
  close(score.profiles.output.overallAbsolute, 0);
  assert.deepEqual(score.profiles.input.top, [
    "Words of Affirmation",
    "Quality Time",
    "Physical Touch",
    "Acts of Service",
    "Receiving Gifts",
  ]);
});

test("incomplete, unknown, and invalid answers are rejected", () => {
  const survey = realSurvey();
  const complete = answersAllCorrected(survey, 4);

  const missing = { ...complete };
  delete missing[survey.items[0].id];
  assert.throws(
    () => scoreSurvey(survey, missing),
    (error) =>
      error instanceof ScoringError &&
      error.issues.some((issue) => /Missing answer/.test(issue)),
  );

  assert.throws(
    () => scoreSurvey(survey, { ...complete, nope: 4 }),
    (error) =>
      error instanceof ScoringError &&
      error.issues.some((issue) => /Unknown question ID/.test(issue)),
  );

  for (const badValue of [0, 7, 2.5, "x", null]) {
    const invalid = { ...complete, [survey.items[0].id]: badValue };
    assert.throws(
      () => scoreSurvey(survey, invalid),
      (error) =>
        error instanceof ScoringError &&
        error.issues.some((issue) => /must be an integer/.test(issue)),
    );
  }

  assert.throws(() => scoreSurvey(survey, {}), ScoringError);
  assert.throws(() => scoreSurvey(survey, null), ScoringError);
});

test("numeric strings are normalized but out-of-range strings are not", () => {
  const survey = realSurvey();
  const answers = answersAllCorrected(survey, 4);
  const withString = { ...answers, [survey.items[0].id]: "5" };
  const normalized = validateAnswers(survey, withString);
  assert.equal(normalized.get(survey.items[0].id), 5);
  assert.throws(
    () => validateAnswers(survey, { ...answers, [survey.items[0].id]: "9" }),
    ScoringError,
  );
});

test("ties receive equal ranks and all appear as top languages", () => {
  const survey = realSurvey();
  const score = scoreSurvey(survey, answersAllCorrected(survey, 4));
  for (const key of ["input", "output"]) {
    const profile = score.profiles[key];
    assert.ok(profile.rows.every((row) => row.rank === 1));
    assert.equal(profile.top.length, 5);
    close(profile.relativeTotal, 100);
  }
});

test("getCorrectedAnswers exposes raw and corrected responses", () => {
  const survey = realSurvey();
  const answers = answersAllCorrected(survey, 4);
  const corrected = getCorrectedAnswers(survey, answers);
  assert.equal(corrected.length, survey.items.length);

  for (const item of corrected) {
    const source = survey.byId.get(item.id);
    assert.equal(item.response, answers[item.id]);
    assert.equal(
      item.correctedResponse,
      source.reverse ? 7 - answers[item.id] : answers[item.id],
    );
  }

  const reverseItem = corrected.find((item) => item.reverseScored);
  assert.equal(reverseItem.response, 3);
  assert.equal(reverseItem.correctedResponse, 4);
});
