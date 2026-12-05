/**
 * Questionnaire UI controller: one question at a time, local mid-point saves,
 * keyboard support, progress, review, restart, and completion.
 */

import {
  ATTENTION_CHANNEL,
  CHANNELS,
  DEFAULT_FORM,
  FORM_KEYS,
  RESPONSE_SCALE,
} from "./config.js";
import {
  buildShareUrl,
  encodeAnswerKey,
} from "./answer-key.js";
import {
  clearProgress,
  createProgress,
  loadProgress,
  saveProgress,
} from "./storage.js";
import {
  countAnswered,
  createPresentationOrder,
  createSeed,
  firstUnansweredIndex,
  isComplete,
  isOrderValid,
  resumeIndex,
} from "./survey.js";
import {
  clear,
  el,
  formatClock,
  formatDateTime,
  hide,
  setNotice,
  show,
} from "./ui.js";

const BASE_TITLE = "Love Language Assessment — How you give and receive love";

function byId(id) {
  return document.getElementById(id);
}

export function initQuestionnaire({ forms }) {
  const refs = {
    intro: byId("intro-view"),
    quiz: byId("quiz-view"),
    complete: byId("complete-view"),
    start: byId("start-button"),
    startLabel: byId("start-label"),
    restartStart: byId("restart-start-button"),
    resumeNote: byId("resume-note"),
    introCount: byId("intro-count"),
    introDuration: byId("intro-duration"),
    formInputs: document.querySelectorAll('input[name="assessment-form"]'),
    part: byId("quiz-part"),
    quizTitle: byId("quiz-title"),
    instruction: byId("quiz-instruction"),
    caption: byId("question-caption"),
    question: byId("question-text"),
    questionPanel: document.querySelector(".question-panel"),
    options: byId("options"),
    form: byId("question-form"),
    prev: byId("prev-button"),
    next: byId("next-button"),
    nextLabel: byId("next-label"),
    progressCurrent: byId("progress-current"),
    progressTotal: byId("progress-total"),
    progressPercent: byId("progress-percent"),
    progressBar: byId("progress-bar"),
    progressFill: byId("progress-fill"),
    answeredCount: byId("answered-count"),
    saveStatus: byId("save-status"),
    partNote: byId("part-note"),
    restoreNotice: byId("restore-notice"),
    completeCount: byId("complete-count"),
    completeStatus: byId("complete-status"),
    viewResults: byId("view-results-button"),
    review: byId("review-button"),
    changeForm: byId("change-form-button"),
    restartDialog: byId("restart-dialog"),
    cancelRestart: byId("cancel-restart"),
    confirmRestart: byId("confirm-restart"),
  };

  const state = {
    forms,
    formKey: DEFAULT_FORM,
    survey: forms[DEFAULT_FORM],
    progress: null,
    order: [],
    currentIndex: 0,
    storageAvailable: true,
  };

  function total() {
    return state.survey.itemCount;
  }

  function syncFormControls() {
    for (const input of refs.formInputs) {
      input.checked = input.value === state.formKey;
      input.disabled = input.value === "deep" && !state.forms.deep;
    }
  }

  function applySurveyMeta() {
    if (refs.introCount) {
      refs.introCount.textContent = String(state.survey.scoredItemCount);
    }
    if (refs.introDuration) {
      refs.introDuration.textContent = String(
        Math.max(3, Math.ceil(state.survey.itemCount * 0.2)),
      );
    }
    if (refs.progressTotal) {
      refs.progressTotal.textContent = String(state.survey.itemCount);
    }
    if (refs.completeCount) {
      refs.completeCount.textContent = String(state.survey.itemCount);
    }
  }

  function getAnswers() {
    return state.progress?.answers ?? {};
  }

  function isQuizVisible() {
    return refs.quiz && !refs.quiz.hidden;
  }

  function setSaveStatus(text, { error = false } = {}) {
    if (!refs.saveStatus) return;
    refs.saveStatus.textContent = text;
    refs.saveStatus.classList.toggle("is-error", error);
  }

  function persist() {
    if (!state.progress) return false;
    state.progress.currentIndex = state.currentIndex;

    const result = saveProgress(state.progress);
    if (result.ok) {
      state.progress = result.progress;
      state.storageAvailable = true;
      setSaveStatus(`Saved locally · ${formatClock(result.savedAt)}`);
      return true;
    }

    state.storageAvailable = false;
    setSaveStatus(result.error, { error: true });
    return false;
  }

  function startNewProgress() {
    const seed = createSeed();
    const order = createPresentationOrder(state.survey.items, seed).map(
      (item) => item.id,
    );
    state.progress = createProgress({
      surveyId: state.survey.id,
      form: state.formKey,
      order,
      seed,
    });
    state.order = order.map((id) => state.survey.byId.get(id));
    state.currentIndex = 0;
    persist();
  }

  function adoptProgress(progress) {
    state.progress = progress;
    state.order = progress.order.map((id) => state.survey.byId.get(id));
    state.currentIndex = resumeIndex(
      state.survey,
      state.order,
      progress.answers,
      progress.currentIndex,
    );
    state.progress.currentIndex = state.currentIndex;
  }

  function setView(view) {
    hide(refs.intro);
    hide(refs.quiz);
    hide(refs.complete);
    show(refs[view]);
  }

  function updateIntroActions() {
    const hasSaved = Boolean(state.progress);

    if (refs.startLabel) {
      refs.startLabel.textContent = hasSaved
        ? "Continue assessment"
        : "Begin assessment";
    }
    if (refs.restartStart) refs.restartStart.hidden = !hasSaved;

    if (refs.resumeNote) {
      if (hasSaved && state.progress) {
        refs.resumeNote.hidden = false;
        refs.resumeNote.textContent = `Saved progress · Question ${
          state.currentIndex + 1
        } of ${total()} · last saved ${formatDateTime(
          state.progress.updatedAt,
        )}.`;
      } else {
        refs.resumeNote.hidden = true;
        refs.resumeNote.textContent = "";
      }
    }
  }

  function showIntro() {
    setView("intro");
    document.title = BASE_TITLE;
    if (refs.start) refs.start.disabled = false;
    updateIntroActions();
  }

  function showQuiz({ focus = true, scroll = "question" } = {}) {
    setView("quiz");
    if (state.progress) {
      if (state.storageAvailable) {
        setSaveStatus(
          `Saved locally · ${formatClock(state.progress.updatedAt)}`,
        );
      } else {
        setSaveStatus("Progress is in memory for this tab.", { error: true });
      }
    }
    renderQuestion({ focus, scroll });
  }

  function showComplete() {
    setView("complete");
    document.title = "Assessment complete — Love Language Assessment";

    if (refs.completeStatus) {
      const savedAt = state.progress?.updatedAt;
      refs.completeStatus.textContent = state.storageAvailable
        ? `Saved on this device${savedAt ? ` · ${formatClock(savedAt)}` : ""}.`
        : "Completed in this tab. Local progress could not be saved.";
    }
  }

  function buildOptions(item, selected) {
    clear(refs.options);
    for (const response of RESPONSE_SCALE) {
      const inputId = `answer-${item.id}-${response.value}`;
      const input = el("input", {
        className: "option-input",
        attrs: {
          type: "radio",
          name: "response",
          value: response.value,
          id: inputId,
        },
      });
      input.checked = selected === response.value;

      const label = el(
        "label",
        {
          className: `option${input.checked ? " is-selected" : ""}`,
          attrs: { for: inputId },
        },
        [
          el("span", { className: "option-key", text: String(response.value) }),
          el("span", { className: "option-label", text: response.label }),
          input,
          el("span", {
            className: "option-marker",
            attrs: { "aria-hidden": "true" },
          }),
        ],
      );

      input.addEventListener("change", () => {
        if (input.checked) selectAnswer(item, response.value);
      });

      refs.options.append(label);
    }
  }

  function updateProgressMeta() {
    const current = state.currentIndex + 1;
    const maximum = total();
    const percent = maximum ? Math.round((current / maximum) * 100) : 0;
    const answered = countAnswered(state.survey, getAnswers());

    if (refs.progressCurrent) refs.progressCurrent.textContent = String(current);
    if (refs.progressPercent) refs.progressPercent.textContent = `${percent}%`;
    if (refs.progressFill) refs.progressFill.style.width = `${percent}%`;
    if (refs.progressBar) {
      refs.progressBar.setAttribute("aria-valuemax", String(maximum));
      refs.progressBar.setAttribute("aria-valuenow", String(current));
      refs.progressBar.setAttribute(
        "aria-valuetext",
        `Question ${current} of ${maximum}, ${answered} answered`,
      );
    }
    if (refs.answeredCount) refs.answeredCount.textContent = String(answered);
  }

  function renderQuestion({ focus = true, scroll = "question" } = {}) {
    const item = state.order[state.currentIndex];
    if (!item) return;

    const channel =
      item.type === "attention" ? ATTENTION_CHANNEL : CHANNELS[item.channel];
    const answers = getAnswers();
    const selected = answers[item.id];

    if (refs.part) refs.part.textContent = `${channel.part} — ${channel.label}`;
    if (refs.quizTitle) refs.quizTitle.textContent = channel.title;
    if (refs.instruction) refs.instruction.textContent = channel.instruction;
    if (refs.caption) refs.caption.textContent = channel.caption;
    if (refs.question) refs.question.textContent = item.text;

    buildOptions(item, selected);

    if (refs.prev) refs.prev.disabled = state.currentIndex === 0;
    if (refs.next) refs.next.disabled = !selected;
    if (refs.nextLabel) {
      refs.nextLabel.textContent =
        state.currentIndex === state.order.length - 1 ? "See results" : "Next";
    }

    const showPartNote =
      item.channel === "output" &&
      state.currentIndex ===
        state.order.findIndex((entry) => entry.channel === "output");
    if (refs.partNote) {
      refs.partNote.hidden = !showPartNote;
      refs.partNote.textContent = showPartNote
        ? "Part 2 begins here. Answer for how you usually show care, not how you wish you did."
        : "";
    }

    updateProgressMeta();
    document.title = `Question ${state.currentIndex + 1} of ${total()} — Love Language Assessment`;

    if (focus && refs.question) {
      refs.question.focus({ preventScroll: true });
    }

    if (scroll === "quiz" && refs.quiz) {
      refs.quiz.scrollIntoView({ block: "start", behavior: "auto" });
    } else if (scroll === "question" && refs.questionPanel) {
      // Keep the reader's place when the new question is already visible.
      // Only correct the viewport when navigation has left the question above it.
      const top = refs.questionPanel.getBoundingClientRect().top;
      if (top < 8) {
        refs.questionPanel.scrollIntoView({
          block: "start",
          behavior: "auto",
        });
      }
    }
  }

  function selectAnswer(item, value) {
    if (!state.progress) return;
    state.progress.answers[item.id] = Number(value);
    persist();

    for (const label of refs.options.querySelectorAll(".option")) {
      const input = label.querySelector("input");
      if (!input) continue;
      const isSelected = Number(input.value) === Number(value);
      input.checked = isSelected;
      label.classList.toggle("is-selected", isSelected);
    }

    if (refs.next) refs.next.disabled = false;
    updateProgressMeta();
  }

  function selectByValue(value) {
    const item = state.order[state.currentIndex];
    if (!item) return;
    const input = refs.options.querySelector(`input[value="${value}"]`);
    if (input) input.click();
  }

  function goTo(index, options = {}) {
    if (index < 0 || index >= state.order.length) return;
    state.currentIndex = index;
    persist();
    renderQuestion(options);
  }

  function goPrevious() {
    if (state.currentIndex > 0) goTo(state.currentIndex - 1);
  }

  function goNext() {
    if (state.currentIndex >= state.order.length - 1) {
      if (isComplete(state.survey, getAnswers())) {
        navigateToResults();
      } else {
        const gap = firstUnansweredIndex(state.survey, state.order, getAnswers());
        if (gap >= 0) goTo(gap);
      }
      return;
    }

    if (refs.next?.disabled) return;
    goTo(state.currentIndex + 1);
  }

  function navigateToResults() {
    try {
      const key = encodeAnswerKey(state.survey, getAnswers());
      const target = buildShareUrl(
        new URL("results/", document.baseURI),
        key,
      );
      globalThis.location.assign(target);
    } catch (error) {
      console.error(error);
      setSaveStatus(
        `Could not create the results link: ${error.message}`,
        { error: true },
      );
    }
  }

  function startOver() {
    clearProgress(undefined, state.formKey);
    state.progress = null;
    state.order = [];
    state.currentIndex = 0;
    startNewProgress();
    showQuiz({ focus: true, scroll: "quiz" });
  }

  function openRestartDialog() {
    if (typeof refs.restartDialog?.showModal === "function") {
      refs.restartDialog.showModal();
      return;
    }
    if (
      globalThis.confirm(
        "Erase your saved answers and start a new assessment? Results links you have already copied will still work.",
      )
    ) {
      startOver();
    }
  }

  function handleKeydown(event) {
    if (!isQuizVisible()) return;
    if (document.querySelector("dialog[open]")) return;
    if (event.defaultPrevented) return;
    if (event.metaKey || event.ctrlKey || event.altKey) return;

    const target = event.target;
    const isTextEntry =
      target instanceof HTMLElement &&
      Boolean(target.closest("textarea, select, input:not([type='radio'])"));

    if (isTextEntry) return;

    if (/^[1-6]$/.test(event.key)) {
      event.preventDefault();
      selectByValue(Number(event.key));
      return;
    }

    if (event.key.toLowerCase() === "p") {
      if (state.currentIndex > 0) {
        event.preventDefault();
        goPrevious();
      }
      return;
    }

    if (event.key.toLowerCase() === "n") {
      if (!refs.next?.disabled) {
        event.preventDefault();
        goNext();
      }
      return;
    }

    const inOptions =
      target instanceof HTMLElement && Boolean(target.closest(".options"));

    if (event.key === "ArrowRight" && !inOptions) {
      if (!refs.next?.disabled) {
        event.preventDefault();
        goNext();
      }
    } else if (event.key === "ArrowLeft" && !inOptions) {
      if (state.currentIndex > 0) {
        event.preventDefault();
        goPrevious();
      }
    }
  }

  function activateForm(formKey, { initial = false } = {}) {
    const survey = state.forms[formKey];
    if (!survey) return false;

    state.formKey = formKey;
    state.survey = survey;
    state.progress = null;
    state.order = [];
    state.currentIndex = 0;
    state.storageAvailable = true;
    applySurveyMeta();
    syncFormControls();
    if (!initial) setNotice(refs.restoreNotice, "");

    const loaded = loadProgress(undefined, formKey);

    if (loaded.status === "unavailable") {
      state.storageAvailable = false;
      setNotice(refs.restoreNotice, loaded.error, "warning");
    } else if (loaded.status === "invalid") {
      clearProgress(undefined, formKey);
      setNotice(
        refs.restoreNotice,
        `Saved progress could not be restored: ${loaded.error}`,
        "warning",
      );
    } else if (loaded.status === "ok") {
      if (
        loaded.progress.surveyId !== survey.id ||
        (loaded.progress.form && loaded.progress.form !== formKey)
      ) {
        clearProgress(undefined, formKey);
        setNotice(
          refs.restoreNotice,
          "Saved progress belongs to a different version of the questionnaire, so it was cleared. Please start again.",
          "warning",
        );
      } else if (!isOrderValid(loaded.progress.order, survey)) {
        clearProgress(undefined, formKey);
        setNotice(
          refs.restoreNotice,
          "Saved progress was incomplete, so it was cleared. Please start again.",
          "warning",
        );
      } else {
        adoptProgress(loaded.progress);
      }
    }

    updateIntroActions();
    if (state.progress && isComplete(state.survey, getAnswers())) {
      showComplete();
      return true;
    }
    return false;
  }

  // Prefer the most recently saved form, then fall back to the fast form.
  const savedCandidates = FORM_KEYS.filter((key) => state.forms[key])
    .map((key) => ({ key, loaded: loadProgress(undefined, key) }))
    .filter(
      ({ key, loaded }) =>
        loaded.status === "ok" &&
        loaded.progress.surveyId === state.forms[key].id &&
        isOrderValid(loaded.progress.order, state.forms[key]),
    )
    .sort(
      (a, b) =>
        Date.parse(b.loaded.progress.updatedAt) -
        Date.parse(a.loaded.progress.updatedAt),
    );

  const initialForm = savedCandidates[0]?.key ?? DEFAULT_FORM;
  if (!activateForm(initialForm, { initial: true })) showIntro();

  for (const input of refs.formInputs) {
    input.addEventListener("change", () => {
      if (!input.checked) return;
      if (!activateForm(input.value)) showIntro();
    });
  }

  refs.start?.addEventListener("click", () => {
    if (!state.progress) startNewProgress();
    showQuiz({ focus: true, scroll: "quiz" });
  });

  refs.prev?.addEventListener("click", goPrevious);
  refs.next?.addEventListener("click", goNext);
  refs.review?.addEventListener("click", () => {
    state.currentIndex = 0;
    persist();
    showQuiz({ focus: true, scroll: "quiz" });
  });
  refs.viewResults?.addEventListener("click", navigateToResults);
  refs.changeForm?.addEventListener("click", showIntro);
  refs.form?.addEventListener("submit", (event) => event.preventDefault());

  document
    .querySelectorAll('[data-action="restart"]')
    .forEach((button) => button.addEventListener("click", openRestartDialog));

  refs.cancelRestart?.addEventListener("click", () => {
    refs.restartDialog?.close();
  });
  refs.confirmRestart?.addEventListener("click", () => {
    refs.restartDialog?.close();
    startOver();
  });

  document.addEventListener("keydown", handleKeydown);
}
