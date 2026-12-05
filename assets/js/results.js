/**
 * Results page controller.
 *
 * The URL only supplies responses. Both profiles are always recalculated here
 * with the same pure scoring engine used by the questionnaire.
 */

import { initTheme } from "./theme.js";
import { buildAiPrompt } from "./ai-prompt.js";
import { FORMS } from "./config.js";
import { isComplete, loadForms } from "./survey.js";
import {
  buildCompareUrl,
  buildShareUrl,
  decodeAnswerKey,
  encodeAnswerKey,
} from "./answer-key.js";
import { scoreSurvey } from "./scoring.js";
import { buildViewModel } from "./presentation.js";
import {
  buildExportData,
  buildReportText,
  jsonFilename,
  reportFilename,
} from "./report.js";
import { loadProgress } from "./storage.js";
import {
  appendShareName,
  decodeShareName,
  MAX_SHARE_NAME_LENGTH,
  normalizeShareName,
} from "./share-name.js";
import { initClearDataButtons } from "./local-data.js";
import { initMobileMenu } from "./nav.js";
import {
  clear,
  copyText,
  downloadText,
  el,
  formatDateTime,
  hide,
  show,
  showErrorPanel,
} from "./ui.js";

const state = {
  forms: null,
  survey: null,
  formKey: null,
  answers: null,
  score: null,
  viewModel: null,
  key: null,
  shareName: "",
  localAnswers: null,
  localSurvey: null,
  localForm: null,
};

const refs = {};

function collectRefs() {
  refs.loading = document.getElementById("results-loading");
  refs.error = document.getElementById("results-error");
  refs.empty = document.getElementById("results-empty");
  refs.body = document.getElementById("results-body");
  refs.profiles = document.getElementById("results-profiles");
  refs.limitsDeep = document.getElementById("results-limits-deep");
  refs.meta = document.getElementById("results-meta");
  refs.quality = document.getElementById("results-quality");
  refs.lede = document.getElementById("results-lede");
  refs.localPanel = document.getElementById("local-result-panel");
  refs.localCopy = document.getElementById("local-result-copy");
  refs.localButton = document.getElementById("view-local-results");
  refs.importForm = document.getElementById("import-form");
  refs.importInput = document.getElementById("import-key");
  refs.importError = document.getElementById("import-error");
  refs.share = document.getElementById("share-results");
  refs.shareDialog = document.getElementById("share-dialog");
  refs.shareForm = document.getElementById("share-form");
  refs.shareName = document.getElementById("share-name");
  refs.shareNameError = document.getElementById("share-name-error");
  refs.shareStatus = document.getElementById("share-status");
  refs.cancelShare = document.getElementById("cancel-share");
  refs.json = document.getElementById("download-json");
  refs.report = document.getElementById("download-report");
  refs.print = document.getElementById("print-report");
  refs.compare = document.getElementById("compare-profile");
  refs.actionStatus = document.getElementById("action-status");
  refs.aiExplainer = document.getElementById("ai-explainer");
  refs.aiPromptButton = document.getElementById("generate-ai-prompt");
  refs.aiPromptStart = document.getElementById("ai-prompt-start");
  refs.aiPromptDialog = document.getElementById("ai-prompt-dialog");
  refs.aiPromptSection = document.getElementById("ai-prompt-section");
  refs.aiPromptTitle = document.getElementById("ai-prompt-title");
  refs.aiPromptText = document.getElementById("ai-prompt-text");
  refs.aiPromptStatus = document.getElementById("ai-prompt-status");
  refs.aiPromptCopy = document.getElementById("copy-ai-prompt");
  refs.aiPromptCancel = document.getElementById("cancel-ai-prompt");
  refs.aiPromptConfirm = document.getElementById("confirm-ai-prompt");
}

function formatIssue(issue) {
  const where = issue.line ? `Line ${issue.line}` : "Dataset";
  return issue.field
    ? `${where} · ${issue.field}: ${issue.message}`
    : `${where}: ${issue.message}`;
}

function canonicalResultsUrl() {
  return new URL("./", globalThis.location.href);
}

function availableSurveys() {
  return [state.forms?.fast, state.forms?.deep].filter(Boolean);
}

function decodeWithAnySurvey(key) {
  const errors = [];
  for (const survey of availableSurveys()) {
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

function setStatus(node, message, tone = "") {
  if (!node) return;
  node.textContent = message;
  node.classList.toggle("is-error", tone === "error");
  node.classList.toggle("is-success", tone === "success");
}

function setActionStatus(message, tone = "") {
  setStatus(refs.actionStatus, message, tone);
}

function setShareStatus(message, tone = "") {
  setStatus(refs.shareStatus, message, tone);
}

function setAiPromptStatus(message, tone = "") {
  setStatus(refs.aiPromptStatus, message, tone);
}

function showAiPrompt() {
  if (!refs.aiPromptSection || !state.viewModel) return;

  if (!refs.aiPromptText.textContent) {
    refs.aiPromptText.textContent = buildAiPrompt(state.viewModel);
  }
  refs.aiPromptSection.hidden = false;
  if (refs.aiPromptStart) refs.aiPromptStart.hidden = true;
  refs.aiExplainer?.scrollIntoView({ block: "start", behavior: "auto" });
  refs.aiPromptTitle?.focus({ preventScroll: true });
}

function openAiPromptDialog() {
  if (!state.viewModel) return;
  if (!refs.aiPromptSection?.hidden) {
    showAiPrompt();
    return;
  }

  if (typeof refs.aiPromptDialog?.showModal === "function") {
    refs.aiPromptDialog.showModal();
    return;
  }

  const proceed = globalThis.confirm(
    "This prompt contains personal results. We do not recommend pasting it into an AI service while signed in to an account. Use a private or incognito window instead. Continue?",
  );
  if (proceed) showAiPrompt();
}

const SVG_NS = "http://www.w3.org/2000/svg";

function svgNode(tag, attrs = {}) {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [name, value] of Object.entries(attrs)) {
    node.setAttribute(name, String(value));
  }
  return node;
}

function renderDonut(profile) {
  const radius = 46;
  const circumference = 2 * Math.PI * radius;
  const gap = 2.2;
  let offset = 0;

  const svg = svgNode("svg", {
    class: "donut-svg",
    viewBox: "0 0 120 120",
    "aria-hidden": "true",
    focusable: "false",
  });
  svg.append(
    svgNode("circle", {
      class: "donut-track",
      cx: 60,
      cy: 60,
      r: radius,
      fill: "none",
      "stroke-width": 14,
    }),
  );

  for (const row of profile.rows) {
    const length = (row.relative / 100) * circumference;
    const visible = Math.max(0, length - gap);
    const segment = svgNode("circle", {
      class: "donut-seg",
      cx: 60,
      cy: 60,
      r: radius,
      fill: "none",
      "stroke-width": 14,
      "stroke-dasharray": `${visible} ${circumference - visible}`,
      "stroke-dashoffset": -offset,
      transform: "rotate(-90 60 60)",
      "data-segment": profile.palette[row.language],
    });
    svg.append(segment);
    offset += length;
  }

  const donut = el(
    "div",
    {
      className: "donut",
      attrs: {
        role: "img",
        "aria-label": `Relative share: ${profile.shareSummary}`,
      },
    },
    [
      svg,
      el(
        "div",
        {
          className: "donut-center",
          attrs: { "aria-hidden": "true" },
        },
        [
          el("span", { text: "100%" }),
          el("small", { text: "relative" }),
        ],
      ),
    ],
  );

  return el("div", { className: "profile-chart" }, [
    donut,
    el("div", { className: "chart-copy" }, [
      el("p", { className: "eyebrow", text: "Relative share" }),
      el("p", {
        text: "The chart divides 100% of this profile. Match each color to the language rows below.",
      }),
    ]),
  ]);
}

function renderProfile(profile) {
  const key = profile.key;
  const titleId = `profile-${key}-title`;

  const header = el("header", { className: "profile-header" }, [
    el("div", { className: "profile-kicker" }, [
      el("span", { text: profile.meta.profileSubtitle }),
      el("span", {
        className: "profile-number",
        text: key === "input" ? "01" : "02",
      }),
    ]),
    el("h2", {
      className: "profile-title",
      id: titleId,
      text: profile.meta.profileTitle,
    }),
    el("p", { className: "profile-subtitle", text: profile.meta.title }),
  ]);

  const summary = el("div", { className: "profile-summary" }, [
    el("p", { className: "profile-overall" }, [
      `${profile.meta.overallLabel}: ${profile.overallBand}`,
      el("span", {
        text: `Average absolute intensity ${profile.overallLabel}`,
      }),
    ]),
    el("p", { className: "profile-top", text: profile.topSentence }),
  ]);

  const chart = renderDonut(profile);
  const list = el("ol", { className: "language-list" });
  for (const row of profile.rows) {
    const intensity = el("div", {
      className: "intensity-bar",
      attrs: { "aria-hidden": "true" },
    });
    const fill = el("div", { className: "intensity-fill" });
    fill.style.setProperty("--value", `${row.absolute}%`);
    intensity.append(fill);

    const segmentIndex = profile.palette[row.language];
    list.append(
      el("li", {
        className: `language-row${row.isTop ? " is-top" : ""}`,
        dataset: { segment: segmentIndex },
      }, [
        el("span", { className: "language-rank", text: row.rankLabel }),
        el("div", { className: "language-main" }, [
          el("p", { className: "language-name" }, [
            el("span", {
              className: "language-swatch",
              dataset: { segment: segmentIndex },
              attrs: { "aria-hidden": "true" },
            }),
            row.language,
          ]),
          el("p", { className: "language-band", text: row.band }),
        ]),
        el("div", { className: "language-values" }, [
          el("div", { className: "metric" }, [
            el("p", { className: "metric-label", text: "Relative share" }),
            el("p", { className: "metric-value", text: row.relativeLabel }),
          ]),
          el("div", { className: "metric" }, [
            el("p", {
              className: "metric-label",
              text: "Absolute intensity",
            }),
            el("p", { className: "metric-value", text: row.absoluteLabel }),
            intensity,
          ]),
        ]),
      ]),
    );
  }

  const foot = el("p", {
    className: "profile-foot",
    text: "Relative shares sum to 100% of this profile. Absolute intensity uses an independent 0–100 scale. Displayed values are rounded.",
  });

  return el(
    "article",
    {
      className: "profile",
    },
    [header, summary, chart, list, foot],
  );
}

function renderResults() {
  const { viewModel } = state;
  const formLabel = FORMS[state.formKey]?.label ?? state.formKey ?? "Fast";
  clear(refs.profiles);
  refs.profiles.append(renderProfile(viewModel.profiles.input));
  refs.profiles.append(renderProfile(viewModel.profiles.output));

  hide(refs.loading);
  hide(refs.empty);
  hide(refs.error);
  show(refs.body);

  if (refs.meta) {
    clear(refs.meta);
    refs.meta.append(
      el("span", { text: `${formLabel} form` }),
      el("span", { text: `${viewModel.scoredItemCount} scored items` }),
      el("span", { text: "6-point scale" }),
      el("span", { text: `${viewModel.answeredCount} answers` }),
      el("span", { text: "Recalculated locally" }),
    );
    if (viewModel.attention?.total > 0) {
      refs.meta.append(
        el("span", {
          text: `${viewModel.attention.passed}/${viewModel.attention.total} attention checks`,
        }),
      );
    }

    show(refs.meta);
    updateSharedNameMeta();
  }

  if (refs.quality) {
    const failed = viewModel.attention?.failed?.length ?? 0;
    refs.quality.hidden = failed === 0;
    refs.quality.classList.toggle("is-warning", failed > 0);
    refs.quality.textContent =
      failed > 0
        ? `${failed} attention check${failed === 1 ? "" : "s"} did not match the instruction. Treat this profile as less reliable, or retake the assessment.`
        : "";
  }

  if (refs.limitsDeep) {
    refs.limitsDeep.hidden = state.formKey !== "deep";
  }

  if (refs.lede) {
    refs.lede.textContent =
      "Your answers were decoded and scored in this browser. The two profiles below are independent: one describes how you receive care, the other how you express it.";
  }

  document.title = "Your love language profile — Love Language Assessment";
  setActionStatus("");
  setShareStatus("");
}

function showEmptyState() {
  hide(refs.loading);
  hide(refs.body);
  show(refs.empty);
  hide(refs.meta);
  if (refs.quality) hide(refs.quality);
  configureLocalResults();
}

function configureLocalResults() {
  if (!refs.localPanel) return;
  state.localAnswers = null;
  state.localSurvey = null;
  state.localForm = null;
  hide(refs.localPanel);

  const candidates = availableSurveys()
    .map((survey) => {
      const loaded = loadProgress(undefined, survey.form);
      if (loaded.status !== "ok") return null;
      if (loaded.progress.surveyId !== survey.id) return null;
      if (!isComplete(survey, loaded.progress.answers)) return null;
      return { survey, progress: loaded.progress };
    })
    .filter(Boolean)
    .sort(
      (a, b) =>
        Date.parse(b.progress.updatedAt) - Date.parse(a.progress.updatedAt),
    );

  const best = candidates[0];
  if (!best) return;

  state.localAnswers = best.progress.answers;
  state.localSurvey = best.survey;
  state.localForm = best.survey.form;
  if (refs.localCopy) {
    const label = FORMS[best.survey.form]?.label ?? "saved";
    refs.localCopy.textContent = `You have a completed ${label} assessment saved in this browser${
      best.progress.updatedAt
        ? ` (${formatDateTime(best.progress.updatedAt)})`
        : ""
    }.`;
  }
  show(refs.localPanel);
}

function showResultError(error, { keepEmpty = true } = {}) {
  hide(refs.loading);
  hide(refs.body);
  hide(refs.meta);
  if (refs.quality) hide(refs.quality);

  const issues = Array.isArray(error?.issues)
    ? error.issues.map(formatIssue)
    : [];

  showErrorPanel(refs.error, {
    kicker: "Result link error",
    title: "This result link could not be opened.",
    message: error?.message ?? "An unknown error occurred.",
    issues,
  });

  if (refs.lede) {
    refs.lede.textContent =
      "The link could not be used. You can try another link or take the assessment again.";
  }
  if (keepEmpty) {
    show(refs.empty);
    configureLocalResults();
  }
}

function openKey(key) {
  const cleanKey = key.trim();
  try {
    const { survey, decoded } = decodeWithAnySurvey(cleanKey);
    const score = scoreSurvey(survey, decoded.answers);
    state.survey = survey;
    state.formKey = survey.form;
    state.answers = decoded.answers;
    state.score = score;
    state.viewModel = buildViewModel(score);
    state.key = cleanKey;
    hide(refs.error);
    renderResults();
  } catch (error) {
    console.error(error);
    state.key = null;
    showResultError(error);
  }
}

function extractShareName(input) {
  const value = input.trim();
  if (!value) return "";
  try {
    const url = new URL(value, globalThis.location.href);
    return decodeShareName(url.searchParams.get("name"));
  } catch {
    return "";
  }
}

function extractAnswerKey(input) {
  const value = input.trim().replace(/\s+/g, "");
  if (!value) {
    throw new Error("Paste a results link or answer key first.");
  }

  if (/[?&]answer_key=/.test(value)) {
    const queryIndex = value.indexOf("?");
    const query = queryIndex >= 0 ? value.slice(queryIndex) : value;
    const params = new URLSearchParams(query.replace(/^[?&]/, ""));
    const key = params.get("answer_key");
    if (!key) {
      throw new Error("That URL does not contain an answer_key parameter.");
    }
    return key;
  }

  if (
    /^https?:\/\//i.test(value) ||
    value.startsWith("./") ||
    value.startsWith("../") ||
    value.startsWith("/")
  ) {
    const url = new URL(value, globalThis.location.href);
    const key = url.searchParams.get("answer_key");
    if (!key) {
      throw new Error("That URL does not contain an answer_key parameter.");
    }
    return key;
  }

  return value;
}

function showImportError(message) {
  if (!refs.importError) return;
  refs.importError.textContent = message;
  refs.importError.hidden = false;
  refs.importInput?.setAttribute("aria-invalid", "true");
}

function clearImportError() {
  if (!refs.importError) return;
  refs.importError.hidden = true;
  refs.importError.textContent = "";
  refs.importInput?.removeAttribute("aria-invalid");
}

function setShareNameError(message = "") {
  if (!refs.shareNameError) return;
  refs.shareNameError.textContent = message;
  refs.shareNameError.hidden = !message;
  refs.shareName?.setAttribute("aria-invalid", message ? "true" : "false");
}

function currentResultKey() {
  let key = state.key;
  try {
    key = encodeAnswerKey(state.survey, state.answers);
    state.key = key;
  } catch {
    // Fall back to the key that was loaded.
  }
  return key;
}

function openShareDialog() {
  if (!state.survey || !state.answers) return;
  setShareNameError("");
  setShareStatus("");
  if (refs.shareName) {
    refs.shareName.value = state.shareName;
  }

  if (typeof refs.shareDialog?.showModal === "function") {
    refs.shareDialog.showModal();
    refs.shareName?.focus();
    refs.shareName?.select();
    return;
  }

  const name = globalThis.prompt(
    "Name for this results link (optional, max 50 characters):",
    state.shareName,
  );
  if (name !== null) shareWithName(name);
}

async function shareWithName(rawName) {
  const trimmed = String(rawName ?? "").trim();
  if (Array.from(trimmed).length > MAX_SHARE_NAME_LENGTH) {
    setShareNameError(
      `Names are limited to ${MAX_SHARE_NAME_LENGTH} characters.`,
    );
    refs.shareName?.focus();
    return;
  }

  const name = normalizeShareName(trimmed);
  const key = currentResultKey();
  if (!key) {
    setShareStatus("The results link could not be created.", "error");
    return;
  }

  const url = appendShareName(
    buildShareUrl(canonicalResultsUrl(), key),
    name,
  );
  state.shareName = name;
  globalThis.history?.replaceState?.(null, "", url.toString());
  updateSharedNameMeta();

  const copied = await copyText(url.toString());
  setShareStatus(
    copied
      ? name
        ? `Results link copied with the name “${name}”.`
        : "Results link copied."
      : "Could not copy automatically. Select the URL in the address bar instead.",
    copied ? "success" : "error",
  );
  refs.shareDialog?.close();
  setShareNameError("");
}

function updateSharedNameMeta() {
  if (!refs.meta) return;
  refs.meta.querySelector("[data-share-name]")?.remove();
  if (state.shareName) {
    refs.meta.append(
      el("span", {
        attrs: { "data-share-name": "" },
        text: `Shared as ${state.shareName}`,
      }),
    );
  }
}

function bindActions() {
  refs.share?.addEventListener("click", openShareDialog);
  refs.shareForm?.addEventListener("submit", async (event) => {
    event.preventDefault();
    await shareWithName(refs.shareName?.value ?? "");
  });
  refs.cancelShare?.addEventListener("click", () => {
    refs.shareDialog?.close();
  });
  refs.shareDialog?.addEventListener("click", (event) => {
    if (event.target === refs.shareDialog) refs.shareDialog.close();
  });

  refs.json?.addEventListener("click", () => {
    if (!state.viewModel) return;
    const now = new Date();
    const data = buildExportData({
      survey: state.survey,
      answers: state.answers,
      score: state.score,
      viewModel: state.viewModel,
      generatedAt: now.toISOString(),
    });
    downloadText(
      jsonFilename(now),
      JSON.stringify(data, null, 2),
      "application/json",
    );
    setActionStatus("JSON export downloaded.", "success");
  });

  refs.report?.addEventListener("click", () => {
    if (!state.viewModel) return;
    const now = new Date();
    const text = buildReportText({
      viewModel: state.viewModel,
      generatedAt: now.toISOString(),
    });
    downloadText(reportFilename(now), text, "text/plain");
    setActionStatus("Text report downloaded.", "success");
  });

  refs.print?.addEventListener("click", () => {
    if (!state.viewModel) return;
    globalThis.print();
  });

  refs.compare?.addEventListener("click", () => {
    if (!state.survey || !state.answers) return;
    const key = currentResultKey();
    if (!key) return;
    const url = buildCompareUrl(
      new URL("../compare/", canonicalResultsUrl()),
      key,
      "",
      { a: state.shareName },
    );
    globalThis.location.href = url.toString();
  });

  refs.aiPromptButton?.addEventListener("click", openAiPromptDialog);

  refs.aiPromptCancel?.addEventListener("click", () => {
    refs.aiPromptDialog?.close();
  });

  refs.aiPromptConfirm?.addEventListener("click", () => {
    refs.aiPromptDialog?.close();
    showAiPrompt();
  });

  refs.aiPromptCopy?.addEventListener("click", async () => {
    if (!refs.aiPromptText?.textContent && state.viewModel) {
      refs.aiPromptText.textContent = buildAiPrompt(state.viewModel);
    }
    const copied = await copyText(refs.aiPromptText?.textContent ?? "");
    setAiPromptStatus(
      copied
        ? "Prompt copied to the clipboard."
        : "Could not copy automatically. Select the prompt text and copy it manually.",
      copied ? "success" : "error",
    );
  });

  refs.localButton?.addEventListener("click", () => {
    if (!state.localAnswers || !state.localSurvey) return;
    try {
      const key = encodeAnswerKey(state.localSurvey, state.localAnswers);
      globalThis.location.assign(buildShareUrl(canonicalResultsUrl(), key));
    } catch (error) {
      console.error(error);
      showImportError(`Could not create a results link: ${error.message}`);
    }
  });

  refs.importForm?.addEventListener("submit", (event) => {
    event.preventDefault();
    clearImportError();

    let key;
    try {
      key = extractAnswerKey(refs.importInput?.value ?? "");
    } catch (error) {
      showImportError(error.message);
      return;
    }

    try {
      decodeWithAnySurvey(key);
    } catch (error) {
      showImportError(error.message);
      return;
    }

    const namedUrl = appendShareName(
      buildShareUrl(canonicalResultsUrl(), key),
      extractShareName(refs.importInput?.value ?? ""),
    );
    globalThis.location.assign(namedUrl);
  });

  refs.importInput?.addEventListener("input", clearImportError);
}

async function main() {
  initTheme();
  initClearDataButtons();
  initMobileMenu();
  collectRefs();
  state.shareName = decodeShareName(
    new URLSearchParams(globalThis.location.search).get("name"),
  );
  bindActions();

  try {
    state.forms = await loadForms();
    if (state.forms.deepError) {
      console.warn("Deep form unavailable:", state.forms.deepError);
    }
    const key = new URLSearchParams(globalThis.location.search).get(
      "answer_key",
    );

    if (key) {
      openKey(key);
    } else {
      showEmptyState();
    }
  } catch (error) {
    console.error(error);
    hide(refs.loading);
    hide(refs.empty);
    hide(refs.body);
    hide(refs.meta);
    showErrorPanel(refs.error, {
      kicker: "Questionnaire error",
      title: "The questionnaire could not be loaded.",
      message: error?.message ?? "An unknown error occurred.",
      issues: Array.isArray(error?.issues)
        ? error.issues.map(formatIssue)
        : [],
    });
    if (refs.lede) {
      refs.lede.textContent =
        "The questionnaire data required to decode and score this link is unavailable.";
    }
  }
}

main();
