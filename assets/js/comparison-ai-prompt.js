/**
 * Build a copyable, non-diagnostic prompt for comparing two profiles.
 *
 * The prompt contains aggregated scores and optional display names only. It
 * never includes answer keys or item-level responses.
 */

import { CHANNEL_KEYS, CHANNELS } from "./config.js";

function formLabel(view) {
  const form = view.form === "deep" ? "deep" : "fast";
  const items = view.scoredItemCount ?? view.itemCount;
  return `${form} form, ${items} scored items`;
}

function signed(value) {
  return value > 0 ? `+${value.toFixed(1)}` : value.toFixed(1);
}

function channelLeader(leader, labelA, labelB) {
  if (leader === "tie") return "tie";
  return leader === "b" ? labelB : labelA;
}

function matchLeader(leader, leftLabel, rightLabel) {
  if (leader === "tie") return "tie";
  return leader === "right" ? rightLabel : leftLabel;
}

function writeProfile(lines, label, view) {
  lines.push(`## ${label}'s profile`);
  for (const key of CHANNEL_KEYS) {
    const profile = view.profiles[key];
    lines.push(
      `### ${profile.meta.profileTitle} — ${profile.meta.profileSubtitle}`,
    );
    lines.push(
      `${profile.meta.overallLabel}: ${profile.overallBand}. ${profile.topSentence}.`,
    );
    for (const row of profile.rows) {
      lines.push(
        `- ${row.language}: relative share ${row.relativeLabel}; absolute intensity ${row.absoluteLabel}; band ${row.band}; rank ${row.rank}.`,
      );
    }
    lines.push("");
  }
}

function writeChannelDeltas(lines, comparison, key, labelA, labelB) {
  const meta = CHANNELS[key];
  lines.push(`### ${meta.profileTitle} — ${meta.profileSubtitle}`);
  for (const row of comparison.channels[key].rows) {
    const relativeLeader = channelLeader(
      row.relativeLeader,
      labelA,
      labelB,
    );
    const absoluteLeader = channelLeader(
      row.absoluteLeader,
      labelA,
      labelB,
    );
    lines.push(
      `- ${row.language}: ${labelA} ${row.a.relative.toFixed(1)}% vs ${labelB} ${row.b.relative.toFixed(1)}% relative (delta ${signed(row.relativeDelta)}, ${relativeLeader}); ${labelA} ${row.a.absolute.toFixed(1)}% vs ${labelB} ${row.b.absolute.toFixed(1)}% absolute (delta ${signed(row.absoluteDelta)}, ${absoluteLeader}).`,
    );
  }
  lines.push("");
}

function writeMatchChart(
  lines,
  rows,
  title,
  leftLabel,
  rightLabel,
  leftDescription,
  rightDescription,
) {
  lines.push(`### ${title}`);
  lines.push(
    `Positive deltas mean ${rightDescription} is higher than ${leftDescription}; negative deltas mean ${leftDescription} is higher.`,
  );
  for (const row of rows) {
    const relativeLeader = matchLeader(
      row.relativeLeader,
      leftLabel,
      rightLabel,
    );
    const absoluteLeader = matchLeader(
      row.absoluteLeader,
      leftLabel,
      rightLabel,
    );
    lines.push(
      `- ${row.language}: ${leftDescription} ${row.left.relative.toFixed(1)}% relative / ${row.left.absolute.toFixed(1)}% absolute; ${rightDescription} ${row.right.relative.toFixed(1)}% relative / ${row.right.absolute.toFixed(1)}% absolute; relative delta ${signed(row.relativeDelta)} (${relativeLeader}); absolute delta ${signed(row.absoluteDelta)} (${absoluteLeader}).`,
    );
  }
  lines.push("");
}

export function buildComparisonAiPrompt({
  viewA,
  viewB,
  comparison,
  nameA = "A",
  nameB = "B",
}) {
  const labelA = nameA || "A";
  const labelB = nameB || "B";
  const lines = [];

  lines.push(
    "You are an AI assistant helping two people understand a dual-channel love-language comparison.",
  );
  lines.push("");
  lines.push("## Context");
  lines.push(
    `This compares two self-report profiles: ${labelA} and ${labelB}. Each person answered the same five love languages twice: receptive/input (how they feel loved) and expressive/output (how they show care).`,
  );
  lines.push(
    `Forms: ${labelA} — ${formLabel(viewA)}; ${labelB} — ${formLabel(viewB)}.`,
  );
  if (viewA.form !== viewB.form) {
    lines.push(
      "The forms differ: the deep form has ten items per subscale; the fast form has five. Means are comparable, but precision differs.",
    );
  }
  lines.push("");

  writeProfile(lines, labelA, viewA);
  writeProfile(lines, labelB, viewB);

  lines.push("## Side-by-side differences");
  lines.push(
    "Positive deltas mean the right-hand person has the higher value; negative deltas mean the left-hand person does. Deltas are in percentage points.",
  );
  for (const key of CHANNEL_KEYS) {
    writeChannelDeltas(lines, comparison, key, labelA, labelB);
  }

  lines.push("## Expression ↔ reception match");
  lines.push(
    "These charts compare one person's receptive needs with the other person's expressive profile.",
  );
  writeMatchChart(
    lines,
    comparison.match.aNeedsB.rows,
    `${labelA}'s needs ↔ ${labelB}'s expression`,
    `${labelA}'s need`,
    `${labelB}'s expression`,
    `${labelA}'s need`,
    `${labelB}'s expression`,
  );
  writeMatchChart(
    lines,
    comparison.match.bNeedsA.rows,
    `${labelB}'s needs ↔ ${labelA}'s expression`,
    `${labelB}'s need`,
    `${labelA}'s expression`,
    `${labelB}'s need`,
    `${labelA}'s expression`,
  );

  lines.push("## How to read this");
  lines.push(
    "- Relative share is within-person. It shows how each person divides their own 100% profile, not a population percentile.",
  );
  lines.push(
    "- Absolute intensity = ((mean − 1) / 5) × 100. Relative share = (mean / sum of the five means) × 100.",
  );
  lines.push(
    "- Absolute intensity places each language mean on an independent 0–100 scale. It is affected by response style: someone who rates everything high will show higher absolute scores.",
  );
  lines.push(
    "- Bands: absolute 0–59.99 Low priority, 60–79.99 Moderate, 80–89.99 Strong, 90–100 Essential. Overall average: 0–39.99 Low, 40–59.99 Moderate, 60–79.99 Elevated, 80–100 High.",
  );
  lines.push(
    "- The general receptive and expressive charts compare the same channel across the two people. The match charts compare one person's reception with the other person's expression.",
  );
  lines.push(
    "- The match charts are descriptive. A gap is not a deficit, a verdict, or a compatibility score.",
  );
  lines.push(
    "- Names are optional display labels from the shared links. If a name is absent, use “A” or “B”.",
  );
  lines.push(
    "- Scores are self-report and can change with context, relationship, mood, culture, and time.",
  );
  lines.push("");

  lines.push("## What I want from you");
  lines.push(
    "Write a warm, specific, non-judgmental comparison. Address us directly, but do not speak as if you know our relationship better than we do.",
  );
  lines.push("Please include:");
  lines.push(
    `1. A concise overview of ${labelA}'s and ${labelB}'s profiles and what stands out.`,
  );
  lines.push(
    "2. A section on each person's strongest receptive needs and expressive habits, using relative shares, absolute intensities, and bands.",
  );
  lines.push(
    "3. The largest receptive and expressive differences, including ties and near-ties.",
  );
  lines.push(
    "4. The expression↔reception match: where each person's needs are met by the other's expressions, where they diverge, and which languages are closest to a match.",
  );
  lines.push(
    "5. Practical conversation prompts or small experiments. Frame them as options and questions, not rules or prescriptions.",
  );
  lines.push(
    "6. A short, honest limitations note about what this comparison cannot tell us.",
  );
  lines.push("");
  lines.push("Please also:");
  lines.push(
    "- Distinguish relative share from absolute intensity whenever it matters.",
  );
  lines.push(
    "- Mention ties or near-ties instead of forcing a ranking.",
  );
  lines.push(
    "- Treat differences as descriptive, not as deficits or blame.",
  );
  lines.push(
    "- Do not declare a compatibility score or predict relationship outcomes.",
  );
  lines.push(
    "- Do not diagnose either person, infer childhood, trauma, attachment style, personality disorder, or relationship history, and do not give medical or psychiatric advice.",
  );
  lines.push(
    "- Do not assume a romantic relationship; the assessment applies to people we love.",
  );
  lines.push(
    "- Do not repeat the numbers mechanically. Use them to explain possible everyday meanings.",
  );
  lines.push("");
  lines.push(
    "This is for reflection and communication, not diagnosis or treatment.",
  );

  return lines.join("\n");
}
