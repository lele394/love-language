import test from "node:test";
import assert from "node:assert/strict";
import { parseQuestionsCsv } from "../assets/js/csv.js";
import { decodeAnswerKey, encodeAnswerKey } from "../assets/js/answer-key.js";
import { scoreSurvey } from "../assets/js/scoring.js";
import { buildViewModel } from "../assets/js/presentation.js";
import { buildAiPrompt } from "../assets/js/ai-prompt.js";
import { buildExportData, buildReportText } from "../assets/js/report.js";
import {
  createPresentationOrder,
  isComplete,
  isOrderValid,
} from "../assets/js/survey.js";
import {
  LANGUAGE_NAMES,
  answersAllCorrected,
  deepSurvey,
  readDeepCsv,
  readQuestionsCsv,
  realSurvey,
} from "./helpers.js";

test("the deep supplement is a balanced 50-item bank plus two attention checks", () => {
  const { items, warnings } = parseQuestionsCsv(readDeepCsv());
  assert.equal(items.length, 52);
  assert.equal(warnings.length, 0);

  const scored = items.filter((item) => item.type !== "attention");
  const attention = items.filter((item) => item.type === "attention");
  assert.equal(scored.length, 50);
  assert.equal(attention.length, 2);
  assert.equal(scored.filter((item) => item.reverse).length, 10);

  for (const channel of ["input", "output"]) {
    for (const language of LANGUAGE_NAMES) {
      const group = scored.filter(
        (item) => item.channel === channel && item.language === language,
      );
      assert.equal(group.length, 5, `${channel} / ${language}`);
      assert.equal(group.filter((item) => item.reverse).length, 1);
      assert.equal(new Set(group.map((item) => item.facet)).size, 5);
    }
  }

  assert.deepEqual(
    attention.map((item) => [item.id, item.expected]),
    [
      ["att01", 3],
      ["att02", 5],
    ],
  );
});

test("the deep supplement reuses exactly the fast-form facet set", () => {
  const facetKey = (item) =>
    `${item.channel}::${item.language}::${item.facet}`;
  const fastFacets = new Set(
    parseQuestionsCsv(readQuestionsCsv())
      .items.filter((item) => item.type !== "attention")
      .map(facetKey),
  );
  const supplementFacets = new Set(
    parseQuestionsCsv(readDeepCsv())
      .items.filter((item) => item.type !== "attention")
      .map(facetKey),
  );

  assert.equal(
    supplementFacets.size,
    fastFacets.size,
    "the supplement should not add or drop facets",
  );
  for (const facet of fastFacets) {
    assert.ok(
      supplementFacets.has(facet),
      `supplement is missing the fast-form facet ${facet}`,
    );
  }
});

test("the deep form has 10 items and 2 reverse keys per subscale", () => {
  const survey = deepSurvey();
  assert.equal(survey.itemCount, 102);
  assert.equal(survey.scoredItemCount, 100);
  assert.equal(survey.attentionCount, 2);
  assert.equal(survey.form, "deep");
  assert.equal(survey.warnings.length, 0);
  assert.notEqual(survey.id, realSurvey().id);

  const scored = survey.items.filter((item) => item.type !== "attention");
  assert.equal(scored.filter((item) => item.reverse).length, 20);
  assert.ok(Math.abs(20 / 100 - 0.2) < 1e-12);
  assert.equal(new Set(survey.items.map((item) => item.text)).size, 102);

  for (const item of survey.items) {
    assert.equal(item.text, item.text.trim());
    assert.match(item.text, /\.$/);
    assert.ok(item.text.length >= 30, `${item.id} is too short`);
    assert.ok(item.text.length <= 140, `${item.id} is too long`);
    assert.ok(!/\s{2,}/.test(item.text), `${item.id} has repeated whitespace`);
    assert.ok(!/love language/i.test(item.text), `${item.id} cues the construct`);
  }

  for (const channel of ["input", "output"]) {
    for (const language of LANGUAGE_NAMES) {
      const group = scored.filter(
        (item) => item.channel === channel && item.language === language,
      );
      assert.equal(group.length, 10, `${channel} / ${language}`);
      assert.equal(group.filter((item) => item.reverse).length, 2);
      assert.equal(new Set(group.map((item) => item.facet)).size, 5);
      for (const facet of new Set(group.map((item) => item.facet))) {
        assert.equal(
          group.filter((item) => item.facet === facet).length,
          2,
          `${channel} / ${language} / ${facet}`,
        );
      }
    }
  }
});

test("deep presentation includes every item and keeps scored rounds balanced", () => {
  const survey = deepSurvey();
  for (const seed of [1, 2, 3, 99, 12345]) {
    const order = createPresentationOrder(survey.items, seed);
    assert.equal(order.length, survey.items.length);
    assert.equal(new Set(order.map((item) => item.id)).size, survey.items.length);
    assert.ok(isOrderValid(order.map((item) => item.id), survey));

    const attentionPositions = order
      .map((item, index) => (item.type === "attention" ? index : null))
      .filter((index) => index !== null);
    assert.equal(attentionPositions.length, 2);
    assert.ok(attentionPositions[0] > 0);
    assert.ok(attentionPositions[1] < order.length - 1);

    const scored = order.filter((item) => item.type !== "attention");
    for (let start = 0; start < scored.length; start += 5) {
      const block = scored.slice(start, start + 5);
      assert.equal(new Set(block.map((item) => item.language)).size, 5);
      assert.equal(block.filter((item) => item.reverse).length, 1);
    }
    for (let index = 1; index < scored.length; index += 1) {
      assert.notEqual(scored[index].language, scored[index - 1].language);
    }
  }
});

test("deep scoring ignores attention checks in the means but reports them", () => {
  const survey = deepSurvey();
  const answers = answersAllCorrected(survey, 4);
  for (const item of survey.items.filter((entry) => entry.type === "attention")) {
    answers[item.id] = item.expected;
  }

  assert.equal(isComplete(survey, answers), true);
  const score = scoreSurvey(survey, answers);
  assert.equal(score.scoredItemCount, 100);
  assert.equal(score.itemCount, 102);
  assert.equal(score.attention.total, 2);
  assert.equal(score.attention.passed, 2);
  assert.deepEqual(score.attention.failed, []);

  for (const key of ["input", "output"]) {
    assert.equal(score.profiles[key].itemCount, 50);
    assert.equal(score.profiles[key].overallAbsolute, 60);
    for (const row of score.profiles[key].rows) {
      assert.equal(row.meanCorrected, 4);
      assert.equal(row.absolute, 60);
      assert.equal(row.relative, 20);
    }
  }

  const viewModel = buildViewModel(score);
  assert.equal(viewModel.form, "deep");
  assert.equal(viewModel.scoredItemCount, 100);
  assert.equal(viewModel.attention.passed, 2);

  const prompt = buildAiPrompt(viewModel);
  assert.match(prompt, /deep form: 100 scored items plus 2 attention checks/);
  assert.match(prompt, /Attention checks passed: 2 of 2/);

  const report = buildReportText({ viewModel });
  assert.match(report, /Form: Deep/);
  assert.match(report, /Scored items: 100/);
  assert.match(report, /Attention checks: 2 of 2 passed/);

  const exported = buildExportData({
    survey,
    answers,
    score,
    viewModel,
    generatedAt: "2026-01-02T03:04:05.000Z",
  });
  assert.equal(exported.survey.form, "deep");
  assert.equal(exported.survey.scoredItems, 100);
  assert.equal(exported.survey.attentionChecks, 2);
  assert.ok(
    exported.limitations.some((line) => /same five facets twice/.test(line)),
  );
  assert.equal(exported.answers.length, 102);
  const attentionAnswers = exported.answers.filter(
    (item) => item.type === "attention",
  );
  assert.equal(attentionAnswers.length, 2);
  assert.ok(attentionAnswers.every((item) => item.attentionPassed));
});

test("failed attention checks are reported but do not change scored means", () => {
  const survey = deepSurvey();
  const answers = answersAllCorrected(survey, 4);
  const attention = survey.items.filter((item) => item.type === "attention");
  answers[attention[0].id] = attention[0].expected === 3 ? 5 : 3;
  answers[attention[1].id] = attention[1].expected;

  const score = scoreSurvey(survey, answers);
  assert.equal(score.attention.passed, 1);
  assert.deepEqual(score.attention.failed, [attention[0].id]);
  assert.equal(score.profiles.input.overallAbsolute, 60);
});

test("deep answer keys round-trip and do not decode against the fast form", () => {
  const deep = deepSurvey();
  const fast = realSurvey();
  const answers = answersAllCorrected(deep, 4);
  for (const item of deep.items.filter((entry) => entry.type === "attention")) {
    answers[item.id] = item.expected;
  }

  const key = encodeAnswerKey(deep, answers);
  assert.match(key, /^[A-Za-z0-9_-]+$/);
  assert.deepEqual(decodeAnswerKey(key, deep).answers, answers);
  assert.throws(
    () => decodeAnswerKey(key, fast),
    (error) => error.code === "survey-mismatch",
  );
});
