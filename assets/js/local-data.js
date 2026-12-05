/**
 * Shared "erase local data" action for both pages.
 */

import { clearLocalData } from "./storage.js";
import { resetTheme } from "./theme.js";

export function initClearDataButtons() {
  document.querySelectorAll('[data-action="clear-data"]').forEach((button) => {
    if (button.dataset.bound === "true") return;
    button.dataset.bound = "true";

    button.addEventListener("click", () => {
      const confirmed = globalThis.confirm(
        "Erase all locally stored assessment data and the saved theme preference from this browser? Any results link you have already copied will still work.",
      );
      if (!confirmed) return;

      clearLocalData();
      resetTheme();
      globalThis.location.reload();
    });
  });
}
