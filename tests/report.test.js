import test from "node:test";
import assert from "node:assert/strict";
import { scoreSurvey } from "../assets/js/scoring.js";
import { buildViewModel } from "../assets/js/presentation.js";
import {
  buildExportData,
  buildReportText,
  jsonFilename,
  reportFilename,
} from "../assets/js/report.js";
import { answersByLanguageMeans, realSurvey } from "./helpers.js";

function fixture() {
  const survey = realSurvey();
  const answers = answersByLanguageMeans(survey, {
    "Words of Affirmation": 5.6,
    "Quality Time": 5,
    "Physical Touch": 4.6,
    "Acts of Service": 4,
    "Receiving Gifts": 3.4,
  });
  const score = scoreSurvey(survey, answers);
  const viewModel = buildViewModel(score);
  return { survey, answers, score, viewModel };
}

test("view model adds labels, ranks, bands, and top languages", () => {
  const { viewModel } = fixture();
  assert.equal(viewModel.itemCount, 50);
  assert.equal(viewModel.answeredCount, 50);
  assert.equal(viewModel.profiles.input.rows.length, 5);
  assert.equal(viewModel.profiles.input.rows[0].language, "Words of Affirmation");
  assert.equal(viewModel.profiles.input.rows[0].rankLabel, "01");
  assert.equal(viewModel.profiles.input.rows[0].relativeLabel, "24.8%");
  assert.equal(viewModel.profiles.input.rows[0].absoluteLabel, "92%");
  assert.equal(viewModel.profiles.input.rows[0].band, "Essential");
  assert.equal(viewModel.profiles.input.overallBand, "Elevated");
  assert.equal(viewModel.profiles.input.topSentence, "Primary language: Words of Affirmation");
});

test("JSON export includes raw answers, corrected answers, and recalculated results", () => {
  const { survey, answers, score, viewModel } = fixture();
  const data = buildExportData({
    survey,
    answers,
    score,
    viewModel,
    generatedAt: "2026-01-02T03:04:05.000Z",
  });

  assert.equal(data.generatedAt, "2026-01-02T03:04:05.000Z");
  assert.equal(data.survey.id, survey.id);
  assert.equal(data.answers.length, 50);
  assert.equal(data.profiles.input.languages.length, 5);
  assert.equal(data.profiles.output.languages.length, 5);
  assert.equal(data.profiles.input.languages[0].relativeShare, 24.779);

  const reverse = data.answers.find((item) => item.reverseScored);
  assert.equal(
    reverse.correctedResponse,
    reverse.response === 1 ? 6 : 7 - reverse.response,
  );

  assert.ok(Array.isArray(data.limitations));
  assert.ok(data.limitations.length >= 3);
  assert.ok(
    data.limitations.some((line) => /Receptive Physical Touch/.test(line)),
  );

  const json = JSON.stringify(data);
  assert.ok(!json.includes("undefined"));
  assert.match(json, /"disclaimer"/);
});

test("text report is human-readable and contains both profiles", () => {
  const { survey, answers, score, viewModel } = fixture();
  const text = buildReportText({
    viewModel,
    generatedAt: "2026-01-02T03:04:05.000Z",
  });

  assert.match(text, /DUAL-CHANNEL LOVE LANGUAGE ASSESSMENT/);
  assert.match(text, /RECEPTIVE PROFILE/);
  assert.match(text, /EXPRESSIVE PROFILE/);
  assert.match(text, /Words of Affirmation/);
  assert.match(text, /Quality Time/);
  assert.match(text, /Relative share/);
  assert.match(text, /Absolute intensity/);
  assert.match(text, /not a diagnosis/);
  assert.match(text, /LIMITS/);
  assert.match(text, /population percentile/);
  assert.match(text, new RegExp(survey.id));
  assert.ok(!text.includes("undefined"));
});

test("export filenames use the generation date", () => {
  const date = new Date("2026-12-04T10:00:00Z");
  assert.equal(reportFilename(date), "love-language-profile-2026-12-04.txt");
  assert.equal(jsonFilename(date), "love-language-results-2026-12-04.json");
});
