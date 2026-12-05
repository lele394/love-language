import test from "node:test";
import assert from "node:assert/strict";
import { scoreSurvey } from "../assets/js/scoring.js";
import { buildViewModel } from "../assets/js/presentation.js";
import { buildComparison } from "../assets/js/compare-model.js";
import { buildComparisonAiPrompt } from "../assets/js/comparison-ai-prompt.js";
import { answersByLanguageMeans, realSurvey } from "./helpers.js";

function fixture() {
  const survey = realSurvey();
  const viewA = buildViewModel(
    scoreSurvey(
      survey,
      answersByLanguageMeans(survey, {
        "Words of Affirmation": 5.8,
        "Quality Time": 5.2,
        "Physical Touch": 4,
        "Acts of Service": 2.8,
        "Receiving Gifts": 2,
      }),
    ),
  );
  const viewB = buildViewModel(
    scoreSurvey(
      survey,
      answersByLanguageMeans(survey, {
        "Words of Affirmation": 2.2,
        "Quality Time": 3,
        "Physical Touch": 4,
        "Acts of Service": 5.4,
        "Receiving Gifts": 5.8,
      }),
    ),
  );
  return {
    viewA,
    viewB,
    comparison: buildComparison(viewA, viewB),
  };
}

test("comparison prompt includes both profiles, deltas, and match charts", () => {
  const { viewA, viewB, comparison } = fixture();
  const prompt = buildComparisonAiPrompt({
    viewA,
    viewB,
    comparison,
    nameA: "Sam",
    nameB: "Alex",
  });

  assert.match(prompt, /Sam's profile/);
  assert.match(prompt, /Alex's profile/);
  assert.match(prompt, /Receptive profile/);
  assert.match(prompt, /Expressive profile/);
  assert.match(prompt, /relative share/i);
  assert.match(prompt, /absolute intensity/i);
  assert.match(prompt, /Side-by-side differences/);
  assert.match(prompt, /Expression ↔ reception match/);
  assert.match(prompt, /Sam's needs ↔ Alex's expression/);
  assert.match(prompt, /Alex's needs ↔ Sam's expression/);
  assert.match(prompt, /delta \+/);
  assert.match(prompt, /Do not declare a compatibility score/);
  assert.match(prompt, /Do not diagnose/);
  assert.match(prompt, /Do not assume a romantic relationship/);
});

test("comparison prompt falls back to A and B without names", () => {
  const { viewA, viewB, comparison } = fixture();
  const prompt = buildComparisonAiPrompt({ viewA, viewB, comparison });

  assert.match(prompt, /A's profile/);
  assert.match(prompt, /B's profile/);
  assert.match(prompt, /A's needs ↔ B's expression/);
  assert.match(prompt, /If a name is absent, use “A” or “B”/);
});

test("comparison prompt excludes answer keys and item-level responses", () => {
  const { viewA, viewB, comparison } = fixture();
  const prompt = buildComparisonAiPrompt({
    viewA,
    viewB,
    comparison,
    nameA: "Sam",
    nameB: "Alex",
  });

  assert.ok(!prompt.includes("answer_key"));
  assert.ok(!/dual-[0-9a-f]{16}/.test(prompt));
  assert.ok(!/\bin0[1-9]\b|\bout0[1-9]\b/.test(prompt));
});
