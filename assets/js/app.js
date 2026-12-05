/**
 * Questionnaire page bootstrap.
 * Loads the CSV-driven survey, then hands control to the questionnaire UI.
 */

import { loadForms } from "./survey.js";
import { initTheme } from "./theme.js";
import { initQuestionnaire } from "./questionnaire.js";
import { initClearDataButtons } from "./local-data.js";
import { initMobileMenu } from "./nav.js";
import { showErrorPanel } from "./ui.js";

initTheme();
initClearDataButtons();
initMobileMenu();

function formatIssue(issue) {
  const where = issue.line ? `Line ${issue.line}` : "Dataset";
  return issue.field
    ? `${where} · ${issue.field}: ${issue.message}`
    : `${where}: ${issue.message}`;
}

function renderWarnings(warnings) {
  const container = document.getElementById("survey-warnings");
  const unique = [...new Map(warnings.map((warning) => [warning.message, warning])).values()];
  if (!container || unique.length === 0) return;

  container.hidden = false;
  container.textContent = "";

  const title = document.createElement("p");
  title.className = "eyebrow";
  title.textContent = "Questionnaire data notes";
  container.append(title);

  const list = document.createElement("ul");
  for (const warning of unique) {
    const item = document.createElement("li");
    item.textContent = warning.message;
    list.append(item);
  }
  container.append(list);

  console.warn("Questionnaire data warnings:", unique);
}

async function main() {
  const status = document.getElementById("app-status");
  const startButton = document.getElementById("start-button");
  const errorContainer = document.getElementById("app-error");

  try {
    const forms = await loadForms();
    if (status) status.hidden = true;
    if (startButton) startButton.disabled = false;

    renderWarnings([
      ...forms.fast.warnings,
      ...(forms.deep?.warnings ?? []),
      ...(forms.deepError
        ? [{ message: `Deep form unavailable: ${forms.deepError.message}` }]
        : []),
    ]);
    initQuestionnaire({ forms });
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
