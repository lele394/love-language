/**
 * Presentation-only interpretation helpers.
 *
 * The arithmetic lives in scoring.js. These labels are a documented convention
 * derived from the method's example report; they do not affect any score.
 */

import { INTERPRETATION } from "./config.js";

export function bandFor(value, bands) {
  const clamped = Math.max(0, Math.min(100, value));
  for (const band of bands) {
    if (clamped >= band.min && clamped < band.max) {
      return band.label;
    }
  }
  return bands[bands.length - 1].label;
}

export function absoluteBand(value) {
  return bandFor(value, INTERPRETATION.absoluteBands);
}

export function overallBand(value) {
  return bandFor(value, INTERPRETATION.overallBands);
}

export function formatPercent(value, digits = 1) {
  return `${value.toFixed(digits)}%`;
}

export function formatIntensity(value) {
  return `${Math.round(value)}%`;
}

export function formatRank(rank) {
  return String(rank).padStart(2, "0");
}
