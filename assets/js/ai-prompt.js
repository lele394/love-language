/**
 * Build a copyable prompt for a third-party AI assistant.
 *
 * The prompt contains the calculated profile only. It deliberately excludes
 * names, item-level responses, and the answer key. The UI warns the reader that
 * the aggregated results are still personal before revealing this text.
 */

import { CHANNEL_KEYS } from "./config.js";

function formatOverall(profile) {
  return `${profile.meta.overallLabel}: ${profile.overallBand} (average absolute intensity ${profile.overallLabel})`;
}

export function buildAiPrompt(viewModel) {
  const lines = [];

  lines.push(
    "You are an AI assistant helping me understand my dual-channel love-language assessment.",
  );
  lines.push("");
  lines.push("## Context");
  lines.push(
    "This is a self-report assessment of five love languages measured twice:",
  );
  lines.push(
    "- Receptive / Input: how I tend to feel loved and cared for.",
  );
  lines.push(
    "- Expressive / Output: how I tend to show care to others.",
  );
  const formLabel = viewModel.form === "deep" ? "deep" : "fast";
  const attention = viewModel.attention ?? { total: 0, passed: 0 };
  lines.push(
    `This is the ${formLabel} form: ${viewModel.scoredItemCount ?? viewModel.itemCount} scored items${attention.total > 0 ? ` plus ${attention.total} attention checks` : ""}, using a six-point response scale with no neutral midpoint.`,
  );
  lines.push(
    "It measures five languages: Words of Affirmation, Quality Time, Physical Touch, Acts of Service, and Receiving Gifts.",
  );
  lines.push("");
  lines.push("## My profile");
  lines.push(
    `Items answered: ${viewModel.answeredCount} of ${viewModel.itemCount}.`,
  );
  if (attention.total > 0) {
    lines.push(
      `Attention checks passed: ${attention.passed} of ${attention.total}.`,
    );
  }
  lines.push("");

  for (const key of CHANNEL_KEYS) {
    const profile = viewModel.profiles[key];
    lines.push(`### ${profile.meta.profileTitle} — ${profile.meta.profileSubtitle}`);
    lines.push(formatOverall(profile));
    lines.push("");
    for (const row of profile.rows) {
      lines.push(
        `- Rank ${row.rank}: ${row.language} — relative share ${row.relativeLabel}; absolute intensity ${row.absoluteLabel}; reading band ${row.band}.`,
      );
    }
    lines.push("");
    lines.push(`${profile.topSentence}.`);
    lines.push("");
  }

  lines.push("## How to read these numbers");
  lines.push(
    "The two metrics answer different questions. Use both; do not collapse them into one ranking.",
  );
  lines.push(
    "- Relative share normalizes the five language means to sum to 100% within each profile. It shows how I divide my emotional attention and which languages are my highest priorities. It controls for people who rate everything high.",
  );
  lines.push(
    "- Absolute intensity maps each language mean independently onto 0–100%. It shows how strongly that language registers on its own. Several languages can be high at the same time; a balanced profile is possible.",
  );
  lines.push(
    "- Scores are unit-weighted category means. Negatively keyed items are reverse-scored before averaging. For transparency: absolute intensity = ((mean - 1) / 5) × 100; relative share = (mean / sum of the five means) × 100.",
  );
  lines.push(
    "- A language can have a modest relative share and a high absolute intensity when all five are high. Do not treat a lower share as indifference.",
  );
  lines.push(
    "- The verbal bands are a presentation convention, not part of the arithmetic: absolute 0–59.99 = Low priority, 60–79.99 = Moderate, 80–89.99 = Strong, 90–100 = Essential. Overall average: 0–39.99 = Low, 40–59.99 = Moderate, 60–79.99 = Elevated, 80–100 = High.",
  );
  lines.push(
    "- The profile is ipsative within each channel: it compares my languages with one another, not with other people. Do not compare my scores to population norms or assume they describe anyone else.",
  );
  lines.push(
    "- Input and Output are independent. I may want to receive a language more strongly than I naturally give it, or give a language more than I seek it.",
  );
  lines.push(
    "- Receptive items ask how I experience care; expressive items ask what I report doing. Absolute differences between the two channels are approximate and can be affected by self-presentation.",
  );
  lines.push(
    "- Receptive Physical Touch includes physical proximity as well as tactile contact; expressive Physical Touch is tactile. Do not over-interpret a Touch difference between the two channels.",
  );
  if (formLabel === "deep") {
    lines.push(
      "- The deep form measures the same five facets twice rather than adding new facets. Treat that as added precision, not broader coverage, and do not describe it as ten independent facets per language.",
    );
  }
  lines.push(
    "- Ranks can tie. Treat close or tied values as practically similar; do not invent a sharp hierarchy from a small difference.",
  );
  lines.push(
    "- Scores are self-report and can change with context, relationship, mood, culture, and time. The assessment is not a clinical instrument.",
  );
  lines.push("");
  lines.push("## What I want from you");
  lines.push(
    "Write a personalized explanation of this profile. Address me as 'you'. Be warm, specific, and grounded rather than flattering or generic.",
  );
  lines.push("Please include:");
  lines.push(
    "1. A concise opening overview of my two profiles and what stands out.",
  );
  lines.push(
    "2. A section on how I most strongly receive care, referring to specific relative shares, absolute intensities, and bands.",
  );
  lines.push(
    "3. A section on how I most naturally express care, with the same specificity.",
  );
  lines.push(
    "4. A section on contrasts and overlaps between my receptive and expressive profiles, including any language that is a high need for me but not a natural output, or the reverse.",
  );
  lines.push(
    "5. Three to five practical reflection prompts or communication ideas. Frame them as options and questions, not as rules or prescriptions.",
  );
  lines.push(
    "6. Three questions I could sit with for self-reflection.",
  );
  lines.push(
    "7. A short, honest limitations note about what this profile cannot tell you, including the limits of comparing input and output absolute scores and of a self-report format.",
  );
  lines.push("");
  lines.push("Please also:");
  lines.push(
    "- Explain the difference between relative share and absolute intensity whenever it matters.",
  );
  lines.push(
    "- Explicitly name ties or near-ties instead of forcing a ranking.",
  );
  lines.push(
    "- If my profile is highly balanced, say so rather than manufacturing a single dominant language.",
  );
  lines.push(
    "- Do not diagnose me, infer my childhood, trauma history, attachment style, personality disorder, relationship history, or anything about a partner. Do not claim to read my psyche or predict relationship outcomes.",
  );
  lines.push(
    "- Do not invent details that are not in the scores, and do not give medical or psychiatric advice.",
  );
  lines.push(
    "- Do not simply repeat the numbers back to me. Use them to explain what they might mean in everyday relational life.",
  );
  lines.push("");
  lines.push(
    "This is for reflection and communication, not diagnosis or treatment.",
  );

  return lines.join("\n");
}
