import test from "node:test";
import assert from "node:assert/strict";
import { scoreSurvey } from "../assets/js/scoring.js";
import { buildViewModel } from "../assets/js/presentation.js";
import { buildAiPrompt } from "../assets/js/ai-prompt.js";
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
  return buildViewModel(scoreSurvey(survey, answers));
}

test("AI prompt includes both profiles, all metrics, and reading rules", () => {
  const prompt = buildAiPrompt(fixture());

  assert.match(prompt, /Receptive \/ Input/);
  assert.match(prompt, /Expressive \/ Output/);
  assert.match(prompt, /Receptive profile/);
  assert.match(prompt, /Expressive profile/);
  assert.match(prompt, /relative share/);
  assert.match(prompt, /absolute intensity/);
  assert.match(prompt, /Words of Affirmation/);
  assert.match(prompt, /Quality Time/);
  assert.match(prompt, /Physical Touch/);
  assert.match(prompt, /Acts of Service/);
  assert.match(prompt, /Receiving Gifts/);
  assert.match(prompt, /24\.8%/);
  assert.match(prompt, /92%/);
  assert.match(prompt, /Low priority/);
  assert.match(prompt, /Essential/);
  assert.match(prompt, /Relative share normalizes/);
  assert.match(prompt, /not a clinical instrument/);
  assert.match(prompt, /Address me as 'you'/);
  assert.match(prompt, /Do not diagnose/);
  assert.match(prompt, /three questions/i);
});

test("AI prompt excludes answer keys and item-level responses", () => {
  const prompt = buildAiPrompt(fixture());
  assert.ok(!prompt.includes("answer_key"));
  assert.ok(!/in0[1-9]|out0[1-9]/.test(prompt));
  assert.ok(!prompt.includes("surveyId"));
  assert.ok(!/dual-[0-9a-f]{16}/.test(prompt));
});

test("AI prompt handles tied profiles without inventing a winner", () => {
  const survey = realSurvey();
  const viewModel = buildViewModel(
    scoreSurvey(survey, answersByLanguageMeans(survey, {
      "Words of Affirmation": 4,
      "Quality Time": 4,
      "Physical Touch": 4,
      "Acts of Service": 4,
      "Receiving Gifts": 4,
    })),
  );
  const prompt = buildAiPrompt(viewModel);
  assert.match(prompt, /Shared primary languages/);
  assert.match(prompt, /Rank 1:/);
  assert.ok(!prompt.includes("Primary language:"));
});
