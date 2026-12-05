import test from "node:test";
import assert from "node:assert/strict";
import { parseQuestionsCsv } from "../assets/js/csv.js";
import { readQuestionsCsv, LANGUAGE_NAMES } from "./helpers.js";

function bank() {
  return parseQuestionsCsv(readQuestionsCsv()).items;
}

test("every subscale is balanced at five items with exactly one reverse key", () => {
  const items = bank();
  assert.equal(items.length, 50);

  for (const channel of ["input", "output"]) {
    for (const language of LANGUAGE_NAMES) {
      const group = items.filter(
        (item) => item.channel === channel && item.language === language,
      );
      assert.equal(group.length, 5, `${channel} / ${language} item count`);
      assert.equal(
        group.filter((item) => item.reverse).length,
        1,
        `${channel} / ${language} reverse count`,
      );
      assert.equal(
        new Set(group.map((item) => item.facet)).size,
        5,
        `${channel} / ${language} facets`,
      );
    }
  }

  assert.equal(items.filter((item) => item.reverse).length, 10);
  assert.equal(items.length / items.filter((item) => item.reverse).length, 5);
});

test("IDs, texts, and facets are well-formed and free of duplicates", () => {
  const items = bank();
  assert.equal(new Set(items.map((item) => item.id)).size, items.length);
  assert.equal(new Set(items.map((item) => item.text)).size, items.length);

  for (const item of items) {
    assert.equal(item.text, item.text.trim());
    assert.match(item.text, /\.$/);
    assert.ok(item.text.length >= 30, `${item.id} is too short`);
    assert.ok(item.text.length <= 140, `${item.id} is too long`);
    assert.ok(!/\s{2,}/.test(item.text), `${item.id} has repeated whitespace`);
    assert.ok(!/love language/i.test(item.text), `${item.id} cues the construct`);
    assert.match(item.facet, /^[a-z][a-z ]+$/);
  }
});

test("reverse-keyed items are distributed across every subscale", () => {
  const items = bank();
  const reverse = items.filter((item) => item.reverse);
  const groups = new Set(
    reverse.map((item) => `${item.channel}::${item.language}`),
  );
  assert.equal(groups.size, 10);
  for (const item of reverse) {
    assert.match(
      item.text,
      /rarely|seldom|do not|is not|does not|rather than/i,
      `${item.id} does not read as a low-trait statement`,
    );
  }
});
