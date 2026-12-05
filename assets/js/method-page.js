/**
 * Method & item-bank page: loads both forms and renders the live subscale
 * counts, derived unit weights, and the full question list.
 */

import {
  CHANNELS,
  CHANNEL_KEYS,
  DEFAULT_FORM,
  FORMS,
  LANGUAGES,
} from "./config.js";
import { loadForms } from "./survey.js";
import { initClearDataButtons } from "./local-data.js";
import { initMobileMenu } from "./nav.js";
import { initTheme } from "./theme.js";
import {
  clear,
  el,
  hide,
  showErrorPanel,
  show,
} from "./ui.js";

function byId(id) {
  return document.getElementById(id);
}

function weightFor(count) {
  if (!count) return { value: 0, label: "n/a", percent: "n/a" };
  const value = 1 / count;
  return {
    value,
    label: `1/${count} = ${value.toFixed(3)}`,
    percent: `${(value * 100).toFixed(1)}%`,
  };
}

function stat(label, value) {
  return el("div", {}, [
    el("dt", { text: label }),
    el("dd", { text: value }),
  ]);
}

function scoredItems(survey) {
  return survey.items.filter((item) => item.type !== "attention");
}

function renderSummary(survey) {
  const summary = byId("subscale-summary");
  clear(summary);

  for (const channelKey of CHANNEL_KEYS) {
    const channel = CHANNELS[channelKey];
    for (const language of LANGUAGES) {
      const items = scoredItems(survey).filter(
        (item) =>
          item.channel === channelKey && item.language === language.name,
      );
      const weight = weightFor(items.length);
      const reverse = items.filter((item) => item.reverse).length;
      const facets = new Set(items.map((item) => item.facet)).size;

      summary.append(
        el("article", { className: "weight-card" }, [
          el("p", {
            className: "eyebrow",
            text: `${channel.label} / ${channel.short}`,
          }),
          el("h3", { text: language.name }),
          el("dl", { className: "weight-stats" }, [
            stat("Items", String(items.length)),
            stat("Reverse-keyed", String(reverse)),
            stat("Facets", String(facets)),
            stat("Item weight", `${weight.label} (${weight.percent} each)`),
          ]),
        ]),
      );
    }
  }
}

function renderAttention(survey) {
  const items = survey.items.filter((item) => item.type === "attention");
  if (items.length === 0) return null;

  const list = el("ul", { className: "bank-list" });
  for (const item of items) {
    list.append(
      el("li", { className: "bank-item" }, [
        el("div", { className: "bank-item-meta" }, [
          el("code", { text: item.id }),
          el("span", { text: "Attention check" }),
          el("span", {
            className: "bank-key bank-key--attention",
            text: `Expected ${item.expected}`,
          }),
        ]),
        el("p", { className: "bank-item-text", text: item.text }),
      ]),
    );
  }

  return el("section", { className: "bank-channel bank-attention" }, [
    el("div", { className: "bank-channel-head" }, [
      el("p", { className: "eyebrow", text: "Quality check" }),
      el("h3", { text: "Attention checks" }),
    ]),
    el("article", { className: "bank-group" }, [
      el("div", { className: "bank-group-head" }, [
        el("h4", { text: "Unscored" }),
        el("p", {
          className: "bank-group-meta",
          text: `${items.length} checks · not included in any mean`,
        }),
      ]),
      list,
    ]),
  ]);
}

function renderBank(survey) {
  const root = byId("bank-root");
  clear(root);
  const bank = scoredItems(survey);

  for (const channelKey of CHANNEL_KEYS) {
    const channel = CHANNELS[channelKey];
    const channelSection = el("section", {
      className: "bank-channel",
      attrs: { id: `bank-${channelKey}` },
    }, [
      el("div", { className: "bank-channel-head" }, [
        el("p", {
          className: "eyebrow",
          text: `${channel.part} · ${channel.label}`,
        }),
        el("h3", { text: channel.title }),
      ]),
    ]);

    for (const language of LANGUAGES) {
      const items = bank.filter(
        (item) =>
          item.channel === channelKey && item.language === language.name,
      );
      const weight = weightFor(items.length);
      const reverse = items.filter((item) => item.reverse).length;
      const list = el("ul", { className: "bank-list" });

      for (const item of items) {
        list.append(
          el("li", { className: "bank-item" }, [
            el("div", { className: "bank-item-meta" }, [
              el("code", { text: item.id }),
              el("span", { text: item.facet }),
              el("span", {
                className: item.reverse
                  ? "bank-key bank-key--reverse"
                  : "bank-key",
                text: item.reverse ? "Reverse-scored" : "Positive",
              }),
              el("span", {
                className: "bank-weight",
                text: `weight ${weight.value.toFixed(3)}`,
              }),
            ]),
            el("p", { className: "bank-item-text", text: item.text }),
          ]),
        );
      }

      channelSection.append(
        el("article", { className: "bank-group" }, [
          el("div", { className: "bank-group-head" }, [
            el("h4", { text: language.name }),
            el("p", {
              className: "bank-group-meta",
              text: `${items.length} items · ${weight.label} · ${reverse} reverse-scored`,
            }),
          ]),
          list,
        ]),
      );
    }

    root.append(channelSection);
  }

  const attention = renderAttention(survey);
  if (attention) root.append(attention);
}

async function main() {
  initTheme();
  initClearDataButtons();
  initMobileMenu();

  const status = byId("method-status");
  const errorContainer = byId("method-error");
  const data = byId("method-data");
  const meta = byId("method-meta");
  const inputs = document.querySelectorAll('input[name="method-form"]');

  try {
    const forms = await loadForms();
    let formKey = forms.fast ? DEFAULT_FORM : "deep";

    function render(key) {
      const survey = forms[key];
      if (!survey) return;
      formKey = key;
      for (const input of inputs) {
        input.checked = input.value === formKey;
        input.disabled = input.value === "deep" && !forms.deep;
      }

      const items = scoredItems(survey);
      const reverse = items.filter((item) => item.reverse).length;
      const attention = survey.items.filter(
        (item) => item.type === "attention",
      ).length;
      if (meta) {
        meta.textContent = `${FORMS[key]?.label ?? key} form · ${items.length} scored items${attention ? ` + ${attention} attention checks` : ""} · 10 subscales · ${reverse} reverse-keyed (${((reverse / items.length) * 100).toFixed(1)}%) · ${survey.id}`;
      }
      renderSummary(survey);
      renderBank(survey);
    }

    for (const input of inputs) {
      input.addEventListener("change", () => {
        if (input.checked) render(input.value);
      });
    }

    render(formKey);
    hide(status);
    show(data);
  } catch (error) {
    console.error(error);
    hide(status);
    hide(data);
    const issues = Array.isArray(error?.issues)
      ? error.issues.map((issue) => {
          const where = issue.line ? `Line ${issue.line}` : "Dataset";
          return issue.field
            ? `${where} · ${issue.field}: ${issue.message}`
            : `${where}: ${issue.message}`;
        })
      : [];
    showErrorPanel(errorContainer, {
      kicker: "Item bank error",
      title: "The item bank could not be loaded.",
      message: error?.message ?? "An unknown error occurred.",
      issues,
    });
  }
}

main();
