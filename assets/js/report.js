/**
 * Human-readable report and structured JSON export builders.
 * Pure functions; downloading is handled by ui.js.
 */

import { CHANNEL_KEYS, CHANNELS } from "./config.js";
import { getCorrectedAnswers } from "./scoring.js";

const RULE = "=".repeat(72);

function round(value, digits) {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

function pad(text, width) {
  return String(text).padEnd(width, " ").slice(0, width);
}

export function buildExportData({
  survey,
  answers,
  score,
  viewModel,
  generatedAt = new Date().toISOString(),
}) {
  const corrected = getCorrectedAnswers(survey, answers);
  const profiles = {};

  for (const key of CHANNEL_KEYS) {
    const view = viewModel.profiles[key];
    const meta = CHANNELS[key];
    profiles[key] = {
      channel: key,
      label: meta.label,
      description: meta.profileSubtitle,
      overall: {
        averageAbsoluteIntensity: round(view.overallAbsolute, 2),
        interpretation: view.overallBand,
      },
      languages: view.rows.map((row) => ({
        rank: row.rank,
        language: row.language,
        items: row.facetCount,
        meanCorrected: round(row.meanCorrected, 4),
        relativeShare: round(row.relative, 3),
        absoluteIntensity: round(row.absolute, 3),
        interpretation: row.band,
      })),
    };
  }

  return {
    app: "Dual-Channel Love Language Assessment",
    generatedAt,
    survey: {
      id: survey.id,
      form: survey.form ?? "fast",
      items: survey.items.length,
      scoredItems: survey.scoredItemCount ?? survey.items.length,
      attentionChecks: survey.attentionCount ?? 0,
      responseScale: "1–6 (no neutral midpoint)",
      recurringNote:
        "Scores are derived locally from item responses using unit-weighted category means.",
    },
    profiles,
    answers: corrected,
    method: {
      absoluteIntensity: "A_L = ((mean_L - 1) / 5) × 100",
      relativeShare: "R_L = (mean_L / Σ mean) × 100",
      reverseScoring: "corrected = 7 - raw",
      overall: "Arithmetic mean of the five absolute intensity values.",
    },
    limitations: [
      "Receptive items ask how care is experienced; expressive items ask what the respondent reports doing. Absolute input–output comparisons are approximate and can be affected by self-presentation.",
      "Receptive Physical Touch includes physical proximity as well as tactile contact; expressive Physical Touch is tactile.",
      "Relative share is ipsative within each profile, not a population percentile.",
      ...(survey.form === "deep"
        ? [
            "The deep form measures the same five facets twice. This adds precision, not breadth, and local dependence can inflate reliability estimates.",
          ]
        : []),
    ],
    disclaimer:
      "This is a self-report reflection tool, not a clinical diagnosis or a substitute for professional relationship counselling.",
  };
}

export function buildReportText({ viewModel, generatedAt = new Date().toISOString() }) {
  const lines = [];
  const date = new Date(generatedAt);
  const dateText = Number.isNaN(date.getTime())
    ? "Unknown date"
    : new Intl.DateTimeFormat("en", {
        dateStyle: "medium",
        timeStyle: "short",
      }).format(date);

  lines.push("DUAL-CHANNEL LOVE LANGUAGE ASSESSMENT");
  lines.push("Receptive and expressive profiles");
  lines.push(`Generated: ${dateText}`);
  lines.push(`Questionnaire ID: ${viewModel.surveyId}`);
  if (viewModel.form) {
    lines.push(`Form: ${viewModel.form === "deep" ? "Deep" : "Fast"}`);
  }
  lines.push(`Scored items: ${viewModel.scoredItemCount ?? viewModel.itemCount}`);
  lines.push(`Items answered: ${viewModel.answeredCount} / ${viewModel.itemCount}`);
  if (viewModel.attention?.total > 0) {
    lines.push(
      `Attention checks: ${viewModel.attention.passed} of ${viewModel.attention.total} passed`,
    );
  }
  lines.push("");

  for (const key of CHANNEL_KEYS) {
    const profile = viewModel.profiles[key];
    const meta = profile.meta;

    lines.push(RULE);
    lines.push(
      `${meta.profileTitle.toUpperCase()} (${meta.profileSubtitle.toUpperCase()})`,
    );
    lines.push(RULE);
    lines.push(
      `${meta.overallLabel}: ${profile.overallBand} (average absolute intensity: ${profile.overallLabel})`,
    );
    lines.push("");
    lines.push("Rank  Love Language            Relative share   Absolute intensity");
    lines.push("-".repeat(72));

    for (const row of profile.rows) {
      lines.push(
        `${String(row.rank).padStart(2, " ")}    ${pad(row.language, 22)} ${row.relativeLabel.padStart(9, " ")}       ${row.absoluteLabel.padStart(4, " ")} (${row.band})`,
      );
    }

    lines.push("");
    lines.push(
      `${profile.top.length === 1 ? "Primary language" : "Shared primary languages"}: ${profile.top.join(", ")}`,
    );
    lines.push("");
  }

  lines.push(RULE);
  lines.push("HOW TO READ THIS");
  lines.push(RULE);
  lines.push(
    "Relative share shows how the five language means divide 100% of a profile.",
  );
  lines.push(
    "Absolute intensity places each language mean on an independent 0–100% scale,",
  );
  lines.push(
    "so several languages can be strong at once. Unit weighting by category means",
  );
  lines.push(
    "means unequal item counts do not inflate a language. Negatively keyed items are",
  );
  lines.push("reverse-scored before averaging.");
  lines.push("");
  lines.push("The verbal bands (Low priority, Moderate, Strong, Essential) are a");
  lines.push("presentation convention derived from the method's example; they are not");
  lines.push("part of the arithmetic.");
  lines.push("");
  lines.push(
    "This report is a structured self-reflection, not a diagnosis. It is not a",
  );
  lines.push(
    "substitute for professional relationship counselling. Answers are self-report",
  );
  lines.push("and can change with context and time.");
  lines.push("");
  lines.push("LIMITS");
  lines.push(
    "Receptive items ask what you feel; expressive items ask what you report doing,",
  );
  lines.push(
    "so absolute input–output comparisons are approximate. Receptive Physical Touch",
  );
  lines.push(
    "includes proximity; expressive Physical Touch is tactile. Relative share is",
  );
  lines.push("within-profile, not a population percentile.");
  if (viewModel.form === "deep") {
    lines.push(
      "The deep form measures the same five facets twice: added precision, not",
    );
    lines.push("broader coverage. Local dependence can inflate reliability estimates.");
  }
  lines.push("");
  lines.push("Privacy: this report was generated entirely in the browser. No answers");
  lines.push("were transmitted to a server.");
  lines.push("");

  return lines.join("\n");
}

export function reportFilename(date = new Date()) {
  const iso = date.toISOString().slice(0, 10);
  return `love-language-profile-${iso}.txt`;
}

export function jsonFilename(date = new Date()) {
  const iso = date.toISOString().slice(0, 10);
  return `love-language-results-${iso}.json`;
}
