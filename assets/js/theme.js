/**
 * Theme preference: system default, manual override persisted locally.
 *
 * A tiny inline bootstrap in each HTML file applies the stored theme before
 * first paint. This module keeps the toggle in sync and follows OS changes
 * while no manual preference exists.
 */

import { STORAGE_KEYS } from "./config.js";

function readStoredTheme() {
  try {
    const value = globalThis.localStorage?.getItem(STORAGE_KEYS.theme);
    return value === "light" || value === "dark" ? value : null;
  } catch {
    return null;
  }
}

function mediaQuery() {
  return globalThis.matchMedia?.("(prefers-color-scheme: dark)") ?? null;
}

export function effectiveTheme() {
  const explicit = document.documentElement.getAttribute("data-theme");
  if (explicit === "light" || explicit === "dark") return explicit;
  return mediaQuery()?.matches ? "dark" : "light";
}

function updateToggles() {
  const current = effectiveTheme();
  const next = current === "dark" ? "light" : "dark";

  for (const button of document.querySelectorAll("[data-theme-toggle]")) {
    const label = button.querySelector("[data-theme-label]");
    if (label) label.textContent = next === "dark" ? "Dark" : "Light";
    button.setAttribute("aria-label", `Switch to ${next} theme`);
    button.setAttribute("title", `Switch to ${next} theme`);
    button.dataset.currentTheme = current;
  }
}

function applyTheme(theme) {
  document.documentElement.setAttribute("data-theme", theme);
  try {
    globalThis.localStorage?.setItem(STORAGE_KEYS.theme, theme);
  } catch {
    // The theme still applies for this page view.
  }
  updateToggles();
}

export function initTheme() {
  if (typeof document === "undefined") return;

  // Re-apply in case the inline bootstrap was blocked.
  const stored = readStoredTheme();
  if (stored) {
    document.documentElement.setAttribute("data-theme", stored);
  }
  updateToggles();

  for (const button of document.querySelectorAll("[data-theme-toggle]")) {
    button.addEventListener("click", () => {
      applyTheme(effectiveTheme() === "dark" ? "light" : "dark");
    });
  }

  const query = mediaQuery();
  if (query) {
    const onChange = () => {
      if (!readStoredTheme()) updateToggles();
    };
    if (typeof query.addEventListener === "function") {
      query.addEventListener("change", onChange);
    } else if (typeof query.addListener === "function") {
      query.addListener(onChange);
    }
  }
}

export function resetTheme() {
  if (typeof document === "undefined") return;
  document.documentElement.removeAttribute("data-theme");
  try {
    globalThis.localStorage?.removeItem(STORAGE_KEYS.theme);
  } catch {
    // Ignore storage failures.
  }
  updateToggles();
}
