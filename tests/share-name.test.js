import test from "node:test";
import assert from "node:assert/strict";
import {
  appendShareName,
  decodeShareName,
  encodeShareName,
  MAX_SHARE_NAME_LENGTH,
  normalizeShareName,
} from "../assets/js/share-name.js";

test("share names round-trip ASCII, accents, and emoji", () => {
  for (const name of ["Sam", "Alex Morgan", "Renée", "Aiko 🌸"]) {
    const encoded = encodeShareName(name);
    assert.match(encoded, /^[A-Za-z0-9_-]+$/);
    assert.equal(decodeShareName(encoded), name);
  }
});

test("share names are trimmed, collapsed, and capped at 50 characters", () => {
  assert.equal(normalizeShareName("  Sam   Morgan  "), "Sam Morgan");
  assert.equal(normalizeShareName("   "), "");
  assert.equal(
    normalizeShareName("x".repeat(80)).length,
    MAX_SHARE_NAME_LENGTH,
  );
  assert.equal(encodeShareName("  "), "");
});

test("invalid or unknown share-name payloads decode to empty", () => {
  assert.equal(decodeShareName(""), "");
  assert.equal(decodeShareName("not base64!"), "");
  assert.equal(decodeShareName("a"), "");
  assert.equal(decodeShareName("////"), "");
});

test("appendShareName adds and removes the name parameter", () => {
  assert.equal(
    appendShareName("https://example.com/results/?answer_key=abc", "Sam"),
    "https://example.com/results/?answer_key=abc&name=U2Ft",
  );
  assert.equal(
    appendShareName(
      "https://example.com/results/?answer_key=abc&name=U2Ft",
      "Alex",
    ),
    "https://example.com/results/?answer_key=abc&name=QWxleA",
  );
  assert.equal(
    appendShareName(
      "https://example.com/results/?answer_key=abc&name=U2Ft",
      "",
    ),
    "https://example.com/results/?answer_key=abc",
  );
});
