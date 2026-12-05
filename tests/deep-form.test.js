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

test("the deep supplement is a balanced 50-item bank", () => {
  const { items, warnings } = parseQuestionsCsv(readDeepCsv());
  assert.equal(items.length, 50);
  assert.equal(warnings.length, 0);
  assert.ok(items.every((item) => item.type !== "attention"));

  const scored = items.filter((item) => item.type !== "attention");
  assert.equal(scored.length, 50);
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
  assert.equal(survey.itemCount, 100);
  assert.equal(survey.scoredItemCount, 100);
  assert.equal(survey.attentionCount, 0);
  assert.equal(survey.form, "deep");
  assert.equal(survey.warnings.length, 0);
  assert.notEqual(survey.id, realSurvey().id);
  assert.ok(survey.items.every((item) => item.type !== "attention"));

  const scored = survey.items;
  assert.equal(scored.filter((item) => item.reverse).length, 20);
  assert.ok(Math.abs(20 / 100 - 0.2) < 1e-12);
  assert.equal(new Set(survey.items.map((item) => item.text)).size, 100);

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

    const scored = order;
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

test("deep scoring uses all 100 scored items and reports no attention checks", () => {
  const survey = deepSurvey();
  const answers = answersAllCorrected(survey, 4);

  assert.equal(isComplete(survey, answers), true);
  const score = scoreSurvey(survey, answers);
  assert.equal(score.scoredItemCount, 100);
  assert.equal(score.itemCount, 100);
  assert.equal(score.attention.total, 0);
  assert.equal(score.attention.passed, 0);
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
  assert.equal(viewModel.attention.total, 0);

  const prompt = buildAiPrompt(viewModel);
  assert.match(prompt, /deep form: 100 scored items/);
  assert.ok(!/plus 2 attention checks/.test(prompt));
  assert.ok(!/Attention checks passed/.test(prompt));

  const report = buildReportText({ viewModel });
  assert.match(report, /Form: Deep/);
  assert.match(report, /Scored items: 100/);
  assert.ok(!/Attention checks:/.test(report));

  const exported = buildExportData({
    survey,
    answers,
    score,
    viewModel,
    generatedAt: "2026-01-02T03:04:05.000Z",
  });
  assert.equal(exported.survey.form, "deep");
  assert.equal(exported.survey.scoredItems, 100);
  assert.equal(exported.survey.attentionChecks, 0);
  assert.ok(
    exported.limitations.some((line) => /same five facets twice/.test(line)),
  );
  assert.equal(exported.answers.length, 100);
});

test("deep answer keys round-trip and do not decode against the fast form", () => {
  const deep = deepSurvey();
  const fast = realSurvey();
  const answers = answersAllCorrected(deep, 4);

  const key = encodeAnswerKey(deep, answers);
  assert.match(key, /^[A-Za-z0-9_-]+$/);
  assert.deepEqual(decodeAnswerKey(key, deep).answers, answers);
  assert.throws(
    () => decodeAnswerKey(key, fast),
    (error) => error.code === "survey-mismatch",
  );
});
