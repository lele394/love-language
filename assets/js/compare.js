/**
 * Comparison page controller.
 *
 * Two result keys are decoded and scored locally. Nothing is sent to a server.
 * The page compares the two presentation view models and draws a diverging
 * chart: A on the left, B on the right, zero in the middle.
 */

import { initTheme } from "./theme.js";
import { initMobileMenu } from "./nav.js";
import { initClearDataButtons } from "./local-data.js";
import { CHANNEL_KEYS } from "./config.js";
import { loadForms } from "./survey.js";
import { buildCompareUrl, decodeAnswerKey } from "./answer-key.js";
import { decodeShareName } from "./share-name.js";
import { scoreSurvey } from "./scoring.js";
import { buildViewModel } from "./presentation.js";
import { buildComparison, buildHighlights } from "./compare-model.js";
import { buildComparisonAiPrompt } from "./comparison-ai-prompt.js";
import {
  clear,
  copyText,
  el,
  hide,
  show,
  showErrorPanel,
} from "./ui.js";

const state = {
  forms: null,
  a: null,
  b: null,
  comparison: null,
  metric: "relative",
};

const refs = {};

function collectRefs() {
  refs.keyA = document.getElementById("key-a");
  refs.keyB = document.getElementById("key-b");
  refs.compare = document.getElementById("compare-button");
  refs.clear = document.getElementById("clear-button");
  refs.status = document.getElementById("compare-status");
  refs.error = document.getElementById("compare-error");
  refs.results = document.getElementById("compare-results");
  refs.summary = document.getElementById("compare-summary");
  refs.charts = document.getElementById("compare-charts");
  refs.highlights = document.getElementById("compare-highlights");
  refs.metricNote = document.getElementById("compare-metric-note");
  refs.metricButtons = document.querySelectorAll("[data-metric]");
  refs.copy = document.getElementById("copy-compare");
  refs.print = document.getElementById("print-compare");
  refs.clearResults = document.getElementById("clear-results");
  refs.actionStatus = document.getElementById("compare-action-status");
  refs.aiExplainer = document.getElementById("compare-ai");
  refs.aiStart = document.getElementById("compare-ai-start");
  refs.aiButton = document.getElementById("generate-compare-ai");
  refs.aiDialog = document.getElementById("compare-ai-dialog");
  refs.aiSection = document.getElementById("compare-ai-section");
  refs.aiTitle = document.getElementById("compare-ai-title");
  refs.aiText = document.getElementById("compare-ai-text");
  refs.aiStatus = document.getElementById("compare-ai-status");
  refs.aiCopy = document.getElementById("copy-compare-ai");
  refs.aiCancel = document.getElementById("cancel-compare-ai");
  refs.aiConfirm = document.getElementById("confirm-compare-ai");
}

function setStatus(message, tone = "") {
  if (!refs.status) return;
  refs.status.textContent = message;
  refs.status.classList.toggle("is-error", tone === "error");
  refs.status.classList.toggle("is-success", tone === "success");
}

function setActionStatus(message, tone = "") {
  if (!refs.actionStatus) return;
  refs.actionStatus.textContent = message;
  refs.actionStatus.classList.toggle("is-error", tone === "error");
  refs.actionStatus.classList.toggle("is-success", tone === "success");
}

function setAiStatus(message, tone = "") {
  if (!refs.aiStatus) return;
  refs.aiStatus.textContent = message;
  refs.aiStatus.classList.toggle("is-error", tone === "error");
  refs.aiStatus.classList.toggle("is-success", tone === "success");
}

function resetAiPrompt() {
  if (refs.aiSection) refs.aiSection.hidden = true;
  if (refs.aiStart) refs.aiStart.hidden = false;
  if (refs.aiText) refs.aiText.textContent = "";
  setAiStatus("");
}

function showAiPrompt() {
  if (!state.a || !state.b || !state.comparison) return;
  if (refs.aiText && !refs.aiText.textContent) {
    refs.aiText.textContent = buildComparisonAiPrompt({
      viewA: state.a.viewModel,
      viewB: state.b.viewModel,
      comparison: state.comparison,
      nameA: sideLabel("a"),
      nameB: sideLabel("b"),
    });
  }
  if (refs.aiSection) refs.aiSection.hidden = false;
  if (refs.aiStart) refs.aiStart.hidden = true;
  refs.aiExplainer?.scrollIntoView({ block: "start", behavior: "auto" });
  refs.aiTitle?.focus({ preventScroll: true });
}

function openAiDialog() {
  if (!state.a || !state.b || !state.comparison) return;
  if (refs.aiSection && !refs.aiSection.hidden) {
    showAiPrompt();
    return;
  }
  if (typeof refs.aiDialog?.showModal === "function") {
    if (!refs.aiDialog.open) refs.aiDialog.showModal();
    return;
  }
  const proceed = globalThis.confirm(
    "This prompt contains both profiles and any optional names. It does not contain answer keys. Continue?",
  );
  if (proceed) showAiPrompt();
}

async function copyAiPrompt() {
  if (!refs.aiText?.textContent) return;
  const copied = await copyText(refs.aiText.textContent);
  setAiStatus(
    copied
      ? "Comparison prompt copied."
      : "Could not copy automatically. Select the prompt text and copy it manually.",
    copied ? "success" : "error",
  );
}

function setBusy(busy) {
  if (refs.compare) refs.compare.disabled = busy;
  if (refs.clear) refs.clear.disabled = busy;
}

function clearError() {
  if (!refs.error) return;
  refs.error.hidden = true;
  clear(refs.error);
}

function showCompareError(message, issues = []) {
  showErrorPanel(refs.error, {
    kicker: "Comparison error",
    title: "These links could not be compared.",
    message,
    issues,
  });
}

function parseInput(value, side) {
  const text = value.trim();
  if (!text) return { key: "", name: "" };

  try {
    const url = new URL(text, globalThis.location.href);
    const hash = new URLSearchParams(url.hash.replace(/^#/, ""));
    const key = (
      url.searchParams.get("answer_key") ||
      hash.get(side) ||
      hash.get("a") ||
      hash.get("b") ||
      text
    ).trim();
    const encodedName =
      url.searchParams.get("name") ||
      hash.get(`${side}n`) ||
      hash.get("an") ||
      hash.get("bn") ||
      "";
    return { key, name: decodeShareName(encodedName) };
  } catch {
    return { key: text, name: "" };
  }
}

function namedResultInput(key, encodedName) {
  if (!encodedName) return key;
  const url = new URL("../results/", globalThis.location.href);
  url.searchParams.set("answer_key", key);
  url.searchParams.set("name", encodedName);
  return url.toString();
}

function decodeWithAnySurvey(key) {
  const surveys = [state.forms?.fast, state.forms?.deep].filter(Boolean);
  const errors = [];

  for (const survey of surveys) {
    try {
      return { survey, decoded: decodeAnswerKey(key, survey) };
    } catch (error) {
      errors.push(error);
    }
  }

  const best =
    errors.find((error) => error?.code !== "survey-mismatch") ?? errors[0];
  throw best ?? new Error("No questionnaire is available to decode this link.");
}

function loadSide(entry) {
  const { survey, decoded } = decodeWithAnySurvey(entry.key);
  const score = scoreSurvey(survey, decoded.answers);
  return {
    key: entry.key,
    name: entry.name,
    survey,
    answers: decoded.answers,
    score,
    viewModel: buildViewModel(score),
  };
}

function sideError(label, error) {
  return `${label}: ${error?.message ?? "The link could not be read."}`;
}

function topText(list) {
  if (!Array.isArray(list) || list.length === 0) return "—";
  return list.join(" · ");
}

function sideLabel(side) {
  return state[side]?.name || side.toUpperCase();
}

function formText(summary) {
  const label = summary.form === "deep" ? "Deep form" : "Fast form";
  return `${label} · ${summary.scoredItemCount} items`;
}

function renderSummary() {
  if (!refs.summary || !state.comparison) return;
  clear(refs.summary);

  for (const side of ["a", "b"]) {
    const summary = state.comparison.summary[side];
    const card = el("article", { className: "compare-card" }, [
      el("div", { className: "compare-card-head" }, [
        el("span", {
          className: "compare-card-label",
          text: sideLabel(side),
        }),
        el("span", {
          className: "compare-card-form",
          text: formText(summary),
        }),
      ]),
      el("dl", { className: "compare-card-list" }, [
        row("Top need", topText(summary.inputTop)),
        row("Overall need", summary.inputOverall),
        row("Top expression", topText(summary.outputTop)),
        row("Overall expression", summary.outputOverall),
      ]),
    ]);
    refs.summary.append(card);
  }
}

function row(label, value) {
  return el("div", { className: "compare-card-row" }, [
    el("dt", { text: label }),
    el("dd", { text: value }),
  ]);
}

function metricValues(row) {
  if (state.metric === "absolute") {
    return {
      delta: row.absoluteDelta,
      leader: row.absoluteLeader,
    };
  }
  return {
    delta: row.relativeDelta,
    leader: row.relativeLeader,
  };
}

function channelTitle(channelKey) {
  return channelKey === "input"
    ? "Receptive — how you feel loved"
    : "Expressive — how you show love";
}

function channelCaption() {
  const a = sideLabel("a");
  const b = sideLabel("b");
  return state.metric === "absolute"
    ? `Bars show the difference in absolute intensity on the 0–100 scale. Right means ${b} scores higher; left means ${a} does.`
    : `Bars show the difference in relative share, in percentage points. Right means ${b} gives the language a larger share; left means ${a} does.`;
}

function channelChartRows(rows) {
  return rows.map((row) => ({
    language: row.language,
    segment: row.segment,
    left: row.a,
    right: row.b,
    relativeDelta: row.relativeDelta,
    absoluteDelta: row.absoluteDelta,
    relativeLeader:
      row.relativeLeader === "a"
        ? "left"
        : row.relativeLeader === "b"
          ? "right"
          : "tie",
    absoluteLeader:
      row.absoluteLeader === "a"
        ? "left"
        : row.absoluteLeader === "b"
          ? "right"
          : "tie",
  }));
}

function closestAndLargest(rows, leftShort, rightShort) {
  const entries = rows.map((row) => {
    const { delta, leader } = metricValues(row);
    return {
      language: row.language,
      delta: Math.abs(delta),
      leader,
    };
  });
  if (entries.every((entry) => entry.delta === 0)) {
    return "All five languages are equal matches.";
  }
  const closest = entries.reduce(
    (best, entry) => (entry.delta < best.delta ? entry : best),
    entries[0],
  );
  const largest = entries.reduce(
    (best, entry) => (entry.delta > best.delta ? entry : best),
    entries[0],
  );
  const describe = (entry) => {
    if (entry.leader === "tie") return `${entry.language} (equal)`;
    const short = entry.leader === "left" ? leftShort : rightShort;
    return `${entry.language} (${entry.delta.toFixed(1)} points; ${short} higher)`;
  };
  return `Closest match: ${describe(closest)}. Biggest gap: ${describe(largest)}.`;
}

function renderDivergingChart({
  id,
  title,
  caption,
  rows,
  leftLabel,
  rightLabel,
  leftShort,
  rightShort,
  leftValue,
  rightValue,
  max,
  titleTag = "h2",
  showMatchNote = false,
}) {
  const head = el("div", { className: "compare-chart-head" }, [
    el("span"),
    el("div", { className: "compare-head-track" }, [
      el("span", { text: leftLabel }),
      el("span", { className: "compare-head-zero", text: "0" }),
      el("span", { text: rightLabel }),
    ]),
    el("span"),
  ]);

  const body = el("div", { className: "compare-rows" });
  for (const row of rows) {
    const { delta, leader } = metricValues(row);
    const magnitude = Math.abs(delta);
    const width = magnitude === 0 ? 0 : Math.max(1.5, (magnitude / max) * 50);
    const leftScore =
      state.metric === "absolute" ? row.left.absolute : row.left.relative;
    const rightScore =
      state.metric === "absolute" ? row.right.absolute : row.right.relative;
    const ariaValues = `${leftShort} ${leftScore.toFixed(1)}%, ${rightShort} ${rightScore.toFixed(1)}%`;
    const leaderLabel =
      leader === "left" ? leftShort : leader === "right" ? rightShort : "";
    const valueLabel =
      leader === "left"
        ? leftValue || leftShort
        : leader === "right"
          ? rightValue || rightShort
          : "";

    const track = el("div", {
      className: "compare-track",
      attrs: {
        role: "img",
        "aria-label": `${row.language}: ${ariaValues}; ${
          leader === "tie"
            ? "equal"
            : `${leaderLabel} higher by ${magnitude.toFixed(1)} points`
        }.`,
      },
    });
    track.append(
      el("span", {
        className: "compare-axis",
        attrs: { "aria-hidden": "true" },
      }),
    );

    if (magnitude > 0) {
      const bar = el("span", {
        className: `compare-bar compare-bar--${leader}`,
        attrs: { "aria-hidden": "true" },
      });
      bar.style.width = `${width}%`;
      track.append(bar);
    }

    const valueText =
      leader === "tie"
        ? "Equal"
        : `${valueLabel} +${magnitude.toFixed(1)}%`;

    body.append(
      el(
        "div",
        {
          className: "compare-row",
          attrs: { "data-segment": String(row.segment) },
        },
        [
          el("span", {
            className: "compare-language",
            text: row.language,
          }),
          track,
          el("span", {
            className: `compare-delta compare-delta--${leader}`,
            attrs: { title: valueText },
            text: valueText,
          }),
        ],
      ),
    );
  }

  const chart = el(
    "section",
    { className: "compare-chart", attrs: { "aria-labelledby": id } },
    [
      el(titleTag, {
        className: "compare-chart-title",
        id,
        text: title,
      }),
      el("p", {
        className: "compare-chart-caption",
        text: caption,
      }),
      head,
      body,
    ],
  );

  if (showMatchNote) {
    chart.append(
      el("p", {
        className: "compare-chart-note",
        text: closestAndLargest(rows, leftShort, rightShort),
      }),
    );
  }

  return chart;
}

function renderCharts() {
  if (!refs.charts || !state.comparison) return;
  clear(refs.charts);

  const mainMax =
    state.metric === "absolute"
      ? state.comparison.maxAbsolute
      : state.comparison.maxRelative;
  const matchMax =
    state.metric === "absolute"
      ? state.comparison.maxMatchAbsolute
      : state.comparison.maxMatchRelative;

  const inputChart = renderDivergingChart({
    id: "compare-chart-input",
    title: channelTitle("input"),
    caption: channelCaption(),
    rows: channelChartRows(state.comparison.channels.input.rows),
    leftLabel: `${sideLabel("a")} higher`,
    rightLabel: `${sideLabel("b")} higher`,
    leftShort: sideLabel("a"),
    rightShort: sideLabel("b"),
    max: mainMax,
  });

  const outputChart = renderDivergingChart({
    id: "compare-chart-output",
    title: channelTitle("output"),
    caption: channelCaption(),
    rows: channelChartRows(state.comparison.channels.output.rows),
    leftLabel: `${sideLabel("a")} higher`,
    rightLabel: `${sideLabel("b")} higher`,
    leftShort: sideLabel("a"),
    rightShort: sideLabel("b"),
    max: mainMax,
  });

  const matchGroup = el("div", { className: "compare-group" }, [
    el("h2", {
      className: "compare-group-title",
      text: "Expression ↔ reception match",
    }),
    el("p", {
      className: "compare-group-caption",
      text: "Each chart compares one person's receptive needs with the other person's expressive habits. Left means the receiver needs more than the giver expresses; right means the giver expresses more than the receiver needs. Zero is a match. The metric toggle above also applies here.",
    }),
  ]);

  matchGroup.append(
    renderDivergingChart({
      id: "compare-chart-a-needs-b",
      title: `${sideLabel("a")}'s needs ↔ ${sideLabel("b")}'s expression`,
      caption: `Left means ${sideLabel("a")} needs more than ${sideLabel("b")} expresses; right means ${sideLabel("b")} expresses more than ${sideLabel("a")} needs.`,
      rows: state.comparison.match.aNeedsB.rows,
      leftLabel: `${sideLabel("a")} needs more`,
      rightLabel: `${sideLabel("b")} gives more`,
      leftShort: `${sideLabel("a")} needs`,
      rightShort: `${sideLabel("b")} gives`,
      leftValue: sideLabel("a"),
      rightValue: sideLabel("b"),
      max: matchMax,
      titleTag: "h3",
      showMatchNote: true,
    }),
    renderDivergingChart({
      id: "compare-chart-b-needs-a",
      title: `${sideLabel("b")}'s needs ↔ ${sideLabel("a")}'s expression`,
      caption: `Left means ${sideLabel("b")} needs more than ${sideLabel("a")} expresses; right means ${sideLabel("a")} expresses more than ${sideLabel("b")} needs.`,
      rows: state.comparison.match.bNeedsA.rows,
      leftLabel: `${sideLabel("b")} needs more`,
      rightLabel: `${sideLabel("a")} gives more`,
      leftShort: `${sideLabel("b")} needs`,
      rightShort: `${sideLabel("a")} gives`,
      leftValue: sideLabel("b"),
      rightValue: sideLabel("a"),
      max: matchMax,
      titleTag: "h3",
      showMatchNote: true,
    }),
  );

  refs.charts.append(inputChart, outputChart, matchGroup);
}

function renderHighlights() {
  if (!refs.highlights || !state.comparison) return;
  clear(refs.highlights);

  const highlights = buildHighlights(state.comparison, state.metric, 3);
  const content = el("div");

  if (highlights.length === 0) {
    content.append(
      el("p", {
        text: "The two profiles are identical on this metric.",
      }),
    );
  } else {
    content.append(
      el("p", {
        text: "Largest receptive and expressive differences. The match charts above have their own closest-match and biggest-gap notes.",
      }),
    );
    const list = el("ul", { className: "plain-list" });
    for (const item of highlights) {
      const channel =
        item.channel === "input" ? "Receptive" : "Expressive";
      list.append(
        el("li", {
          text: `${channel}: ${sideLabel(
            item.leader,
          )} is higher on ${item.language} by ${item.delta.toFixed(1)} points.`,
        }),
      );
    }
    content.append(list);
  }

  refs.highlights.append(
    el("p", { className: "eyebrow", text: "What stands out" }),
    content,
  );
}

function updateMetricNote() {
  if (!refs.metricNote) return;
  refs.metricNote.textContent =
    state.metric === "absolute"
      ? "Absolute intensity, on the 0–100 scale."
      : "Relative share, in percentage points.";
}

function setMetric(metric) {
  if (metric === state.metric) return;
  state.metric = metric;
  for (const button of refs.metricButtons) {
    const active = button.dataset.metric === metric;
    button.classList.toggle("is-active", active);
    button.setAttribute("aria-pressed", String(active));
  }
  updateMetricNote();
  renderCharts();
  renderHighlights();
}

function render() {
  renderSummary();
  updateMetricNote();
  renderCharts();
  renderHighlights();
  show(refs.results);
}

function updateUrl() {
  if (!state.a || !state.b) return;
  const url = buildCompareUrl(
    new URL("./", globalThis.location.href),
    state.a.key,
    state.b.key,
    { a: state.a.name, b: state.b.name },
  );
  globalThis.history?.replaceState?.(null, "", url.toString());
}

async function compare() {
  clearError();
  setActionStatus("");
  resetAiPrompt();
  const entryA = parseInput(refs.keyA?.value ?? "", "a");
  const entryB = parseInput(refs.keyB?.value ?? "", "b");

  if (!entryA.key || !entryB.key) {
    setStatus("Paste both result links to compare.", "error");
    return;
  }

  setBusy(true);
  setStatus("Reading both links…");
  hide(refs.results);

  try {
    state.forms ??= await loadForms();
    const a = loadSide(entryA);
    const b = loadSide(entryB);
    state.a = a;
    state.b = b;
    state.comparison = buildComparison(a.viewModel, b.viewModel);
    updateUrl();
    render();
    setStatus("");
    if (entryA.key === entryB.key) {
      setActionStatus("These are the same result; every difference is zero.");
    }
  } catch (error) {
    const message = error?.message ?? "The comparison could not be built.";
    const issues = [];
    try {
      state.forms ??= await loadForms();
      // Re-run each side separately so the message names the failing link.
      try {
        loadSide(entryA);
      } catch (sideErrorValue) {
        issues.push(sideError("A", sideErrorValue));
      }
      try {
        loadSide(entryB);
      } catch (sideErrorValue) {
        issues.push(sideError("B", sideErrorValue));
      }
    } catch {
      // The questionnaire itself could not load; keep the original message.
    }
    showCompareError(message, issues);
    setStatus("One or both links could not be read.", "error");
    state.a = null;
    state.b = null;
    state.comparison = null;
    hide(refs.results);
  } finally {
    setBusy(false);
  }
}

function clearComparison() {
  state.a = null;
  state.b = null;
  state.comparison = null;
  if (refs.keyA) refs.keyA.value = "";
  if (refs.keyB) refs.keyB.value = "";
  hide(refs.results);
  clearError();
  setStatus("");
  setActionStatus("");
  resetAiPrompt();
  globalThis.history?.replaceState?.(null, "", globalThis.location.pathname);
}

function clearResults() {
  state.a = null;
  state.b = null;
  state.comparison = null;
  hide(refs.results);
  clearError();
  setStatus("");
  setActionStatus("Comparison cleared.");
  resetAiPrompt();
  globalThis.history?.replaceState?.(null, "", globalThis.location.pathname);
}

async function copyComparison() {
  if (!state.a || !state.b) return;
  const url = buildCompareUrl(
    new URL("./", globalThis.location.href),
    state.a.key,
    state.b.key,
    { a: state.a.name, b: state.b.name },
  );
  const copied = await copyText(url.toString());
  setActionStatus(
    copied
      ? "Comparison link copied. It contains both encoded answer keys and any names."
      : "Could not copy automatically. Select the URL in the address bar instead.",
    copied ? "success" : "error",
  );
}

function bindActions() {
  refs.compare?.addEventListener("click", compare);
  refs.clear?.addEventListener("click", clearComparison);
  refs.clearResults?.addEventListener("click", clearResults);
  refs.copy?.addEventListener("click", copyComparison);
  refs.print?.addEventListener("click", () => globalThis.print?.());
  refs.aiButton?.addEventListener("click", openAiDialog);
  refs.aiCopy?.addEventListener("click", copyAiPrompt);
  refs.aiCancel?.addEventListener("click", () => refs.aiDialog?.close());
  refs.aiConfirm?.addEventListener("click", () => {
    refs.aiDialog?.close();
    showAiPrompt();
  });
  refs.aiDialog?.addEventListener("click", (event) => {
    if (event.target === refs.aiDialog) refs.aiDialog.close();
  });

  for (const button of refs.metricButtons) {
    button.addEventListener("click", () => {
      setMetric(button.dataset.metric === "absolute" ? "absolute" : "relative");
    });
  }
}

async function initFromUrl() {
  const rawHash = globalThis.location.hash.replace(/^#/, "");
  const hash = new URLSearchParams(rawHash);
  const query = new URLSearchParams(globalThis.location.search);
  const a = hash.get("a") || query.get("a");
  const b = hash.get("b") || query.get("b");
  const an = hash.get("an") || query.get("an") || "";
  const bn = hash.get("bn") || query.get("bn") || "";

  if (a && refs.keyA) refs.keyA.value = namedResultInput(a, an);
  if (b && refs.keyB) refs.keyB.value = namedResultInput(b, bn);

  if (a && b) {
    await compare();
    return;
  }

  // A plain in-page anchor (for example #compare-limits) should scroll, not
  // destroy an existing comparison.
  if (!a && !b && rawHash) return;

  state.a = null;
  state.b = null;
  state.comparison = null;
  hide(refs.results);
  clearError();
  setStatus(
    a || b
      ? "One profile is loaded. Paste the other result link and compare."
      : "",
  );
}

async function main() {
  initTheme();
  initMobileMenu();
  initClearDataButtons();
  collectRefs();
  bindActions();
  globalThis.addEventListener("hashchange", initFromUrl);
  await initFromUrl();
}

main();
