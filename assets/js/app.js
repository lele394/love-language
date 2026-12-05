/**
 * Questionnaire page bootstrap.
 * Loads the CSV-driven survey, then hands control to the questionnaire UI.
 */

import { loadSurvey } from "./survey.js";
import { initTheme } from "./theme.js";
import { initQuestionnaire } from "./questionnaire.js";
import { initClearDataButtons } from "./local-data.js";
import { showErrorPanel } from "./ui.js";

initTheme();
initClearDataButtons();

function formatIssue(issue) {
  const where = issue.line ? `Line ${issue.line}` : "Dataset";
  return issue.field
    ? `${where} · ${issue.field}: ${issue.message}`
    : `${where}: ${issue.message}`;
}

function renderWarnings(warnings) {
  const container = document.getElementById("survey-warnings");
  if (!container || warnings.length === 0) return;

  container.hidden = false;
  container.textContent = "";

  const title = document.createElement("p");
  title.className = "eyebrow";
  title.textContent = "Questionnaire data notes";
  container.append(title);

  const list = document.createElement("ul");
  for (const warning of warnings) {
    const item = document.createElement("li");
    item.textContent = warning.message;
    list.append(item);
  }
  container.append(list);

  console.warn("Questionnaire data warnings:", warnings);
}

async function main() {
  const status = document.getElementById("app-status");
  const startButton = document.getElementById("start-button");
  const errorContainer = document.getElementById("app-error");

  try {
    const survey = await loadSurvey();
    if (status) status.hidden = true;
    if (startButton) startButton.disabled = false;

    renderWarnings(survey.warnings);
    initQuestionnaire({ survey });
  } catch (error) {
    console.error(error);
    if (status) status.hidden = true;
    if (startButton) {
      startButton.disabled = true;
      startButton.textContent = "Questionnaire unavailable";
    }

    const issues = Array.isArray(error?.issues)
      ? error.issues.map(formatIssue)
      : [];
    showErrorPanel(errorContainer, {
      kicker: "Questionnaire error",
      title: "The questionnaire could not be loaded.",
      message: error?.message ?? "An unknown error occurred.",
      issues,
    });
  }
}

main();
