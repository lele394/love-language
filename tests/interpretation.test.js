import test from "node:test";
import assert from "node:assert/strict";
import {
  absoluteBand,
  bandFor,
  formatIntensity,
  formatPercent,
  formatRank,
  overallBand,
} from "../assets/js/interpretation.js";

test("absolute intensity bands reproduce the method's example readings", () => {
  assert.equal(absoluteBand(52), "Low priority");
  assert.equal(absoluteBand(59.999), "Low priority");
  assert.equal(absoluteBand(60), "Moderate");
  assert.equal(absoluteBand(66), "Moderate");
  assert.equal(absoluteBand(74), "Moderate");
  assert.equal(absoluteBand(79.999), "Moderate");
  assert.equal(absoluteBand(80), "Strong");
  assert.equal(absoluteBand(89.999), "Strong");
  assert.equal(absoluteBand(90), "Essential");
  assert.equal(absoluteBand(92), "Essential");
  assert.equal(absoluteBand(100), "Essential");
});

test("overall bands include the method's 81 → High example", () => {
  assert.equal(overallBand(0), "Low");
  assert.equal(overallBand(39.999), "Low");
  assert.equal(overallBand(40), "Moderate");
  assert.equal(overallBand(59.999), "Moderate");
  assert.equal(overallBand(60), "Elevated");
  assert.equal(overallBand(79.999), "Elevated");
  assert.equal(overallBand(80), "High");
  assert.equal(overallBand(81), "High");
  assert.equal(overallBand(100), "High");
});

test("values outside 0–100 clamp to the nearest valid band", () => {
  assert.equal(bandFor(-5, [{ min: 0, max: 101, label: "All" }]), "All");
  assert.equal(absoluteBand(-5), "Low priority");
  assert.equal(absoluteBand(105), "Essential");
});

test("formatting is stable and uses tabular-friendly values", () => {
  assert.equal(formatPercent(24.4444), "24.4%");
  assert.equal(formatPercent(20, 0), "20%");
  assert.equal(formatIntensity(80.4), "80%");
  assert.equal(formatIntensity(80.6), "81%");
  assert.equal(formatRank(1), "01");
  assert.equal(formatRank(10), "10");
});
