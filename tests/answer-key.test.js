import test from "node:test";
import assert from "node:assert/strict";
import {
  AnswerKeyError,
  buildCompareUrl,
  buildShareUrl,
  decodeAnswerKey,
  encodeAnswerKey,
} from "../assets/js/answer-key.js";
import { answersAllCorrected, deepSurvey, realSurvey } from "./helpers.js";

function encodePayload(payload) {
  return Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
}

test("answer keys round-trip and use only the Base64URL alphabet", () => {
  const survey = realSurvey();
  const answers = answersAllCorrected(survey, 4);
  const key = encodeAnswerKey(survey, answers);

  assert.match(key, /^[A-Za-z0-9_-]+$/);
  assert.ok(!key.includes("="));
  assert.ok(!key.includes("+"));
  assert.ok(!key.includes("/"));

  const decoded = decodeAnswerKey(key, survey);
  assert.equal(decoded.surveyId, survey.id);
  assert.deepEqual(decoded.answers, answers);
});

test("compact keys start with version 2 and carry the survey fingerprint", () => {
  for (const survey of [realSurvey(), deepSurvey()]) {
    const answers = answersAllCorrected(survey, 4);
    const key = encodeAnswerKey(survey, answers);
    const bytes = Buffer.from(key, "base64url");

    assert.equal(bytes[0], 2, "first byte is the compact schema version");
    assert.equal(
      bytes.subarray(1, 9).toString("hex"),
      survey.id.slice("dual-".length),
      "bytes 1–8 are the survey fingerprint",
    );
    assert.ok(key.length < 80, "compact keys stay short");
    assert.ok(!key.includes("="));
  }
});

test("compact keys round-trip every response value on both shipped forms", () => {
  for (const survey of [realSurvey(), deepSurvey()]) {
    const answers = {};
    survey.items.forEach((item, index) => {
      answers[item.id] = (index % 6) + 1;
    });

    const key = encodeAnswerKey(survey, answers);
    const decoded = decodeAnswerKey(key, survey);
    assert.deepEqual(decoded.answers, answers);

    const legacy = encodePayload({ v: 1, s: survey.id, a: answers });
    assert.ok(
      key.length < legacy.length / 5,
      "compact encoding is substantially shorter than legacy JSON",
    );
  }
});

test("compact keys reject a different survey, truncation, and trailing bytes", () => {
  const deep = deepSurvey();
  const fast = realSurvey();
  const answers = answersAllCorrected(deep, 4);
  const key = encodeAnswerKey(deep, answers);
  const bytes = Buffer.from(key, "base64url");

  assert.throws(
    () => decodeAnswerKey(key, fast),
    (error) =>
      error instanceof AnswerKeyError && error.code === "survey-mismatch",
  );

  const truncated = Buffer.from(bytes.subarray(0, bytes.length - 1));
  assert.throws(
    () => decodeAnswerKey(truncated.toString("base64url"), deep),
    (error) => error instanceof AnswerKeyError && error.code === "incomplete",
  );

  const trailing = Buffer.concat([bytes, Buffer.from([0])]);
  assert.throws(
    () => decodeAnswerKey(trailing.toString("base64url"), deep),
    (error) => error instanceof AnswerKeyError && error.code === "invalid",
  );
});

test("compact keys reject an unknown binary version", () => {
  const survey = realSurvey();
  const answers = answersAllCorrected(survey, 4);
  const bytes = Buffer.from(encodeAnswerKey(survey, answers), "base64url");
  bytes[0] = 3;

  assert.throws(
    () => decodeAnswerKey(bytes.toString("base64url"), survey),
    (error) =>
      error instanceof AnswerKeyError && error.code === "unsupported-version",
  );
});

test("compact keys reject an out-of-range packed response", () => {
  const survey = realSurvey();
  const answers = {};
  for (const item of survey.items) answers[item.id] = 1;
  const bytes = Buffer.from(encodeAnswerKey(survey, answers), "base64url");
  bytes[9] = 0xe0; // first 3-bit slot becomes 7, which maps beyond 6.

  assert.throws(
    () => decodeAnswerKey(bytes.toString("base64url"), survey),
    (error) =>
      error instanceof AnswerKeyError && error.code === "invalid-answers",
  );
});

test("legacy version 1 JSON keys still decode", () => {
  const survey = realSurvey();
  const answers = answersAllCorrected(survey, 4);
  const key = encodePayload({ v: 1, s: survey.id, a: answers });
  const decoded = decodeAnswerKey(key, survey);
  assert.deepEqual(decoded.answers, answers);
});

test("encoding requires every question and a valid response range", () => {
  const survey = realSurvey();
  const answers = answersAllCorrected(survey, 4);

  const missing = { ...answers };
  delete missing[survey.items[0].id];
  assert.throws(
    () => encodeAnswerKey(survey, missing),
    (error) =>
      error instanceof AnswerKeyError && error.code === "invalid-answers",
  );

  assert.throws(
    () =>
      encodeAnswerKey(survey, {
        ...answers,
        [survey.items[0].id]: 7,
      }),
    AnswerKeyError,
  );
});

test("comparison URLs keep both keys in the hash", () => {
  assert.equal(
    buildCompareUrl(
      "https://example.github.io/love-language/compare/?foo=bar#old",
      "abc_-123",
      "def_-456",
    ),
    "https://example.github.io/love-language/compare/#a=abc_-123&b=def_-456",
  );
  assert.equal(
    buildCompareUrl("https://example.github.io/love-language/compare/", "abc"),
    "https://example.github.io/love-language/compare/#a=abc",
  );
  assert.equal(
    buildCompareUrl(
      "https://example.github.io/love-language/compare/",
      "abc",
      "def",
      { a: "Sam", b: "Alex" },
    ),
    "https://example.github.io/love-language/compare/#a=abc&b=def&an=U2Ft&bn=QWxleA",
  );
});

test("share URLs preserve the deployment path and replace the query", () => {
  const url = buildShareUrl(
    "https://example.github.io/love-language/results/?foo=bar#section",
    "abc_-123",
  );
  assert.equal(
    url,
    "https://example.github.io/love-language/results/?answer_key=abc_-123",
  );
});

test("empty, malformed, and non-JSON keys fail safely", () => {
  const survey = realSurvey();
  assert.throws(
    () => decodeAnswerKey("", survey),
    (error) => error instanceof AnswerKeyError && error.code === "missing",
  );
  assert.throws(
    () => decodeAnswerKey("not base64!", survey),
    (error) => error instanceof AnswerKeyError && error.code === "invalid",
  );
  assert.throws(
    () =>
      decodeAnswerKey(
        Buffer.from("this is not json", "utf8").toString("base64url"),
        survey,
      ),
    (error) => error instanceof AnswerKeyError && error.code === "invalid",
  );
  assert.throws(
    () => decodeAnswerKey("a".repeat(21000), survey),
    (error) => error instanceof AnswerKeyError && error.code === "invalid",
  );
});

test("unsupported versions and survey mismatches are rejected clearly", () => {
  const survey = realSurvey();
  const answers = answersAllCorrected(survey, 4);

  const future = encodePayload({ v: 99, s: survey.id, a: answers });
  assert.throws(
    () => decodeAnswerKey(future, survey),
    (error) =>
      error instanceof AnswerKeyError && error.code === "unsupported-version",
  );

  const other = encodePayload({ v: 1, s: "dual-other", a: answers });
  assert.throws(
    () => decodeAnswerKey(other, survey),
    (error) =>
      error instanceof AnswerKeyError && error.code === "survey-mismatch",
  );
});

test("incomplete, extra, invalid, and non-object answers are rejected", () => {
  const survey = realSurvey();
  const answers = answersAllCorrected(survey, 4);

  const missing = { ...answers };
  delete missing[survey.items[0].id];
  assert.throws(
    () =>
      decodeAnswerKey(
        encodePayload({ v: 1, s: survey.id, a: missing }),
        survey,
      ),
    (error) => error instanceof AnswerKeyError && error.code === "incomplete",
  );

  assert.throws(
    () =>
      decodeAnswerKey(
        encodePayload({
          v: 1,
          s: survey.id,
          a: { ...answers, extra: 4 },
        }),
        survey,
      ),
    (error) =>
      error instanceof AnswerKeyError && error.code === "survey-mismatch",
  );

  assert.throws(
    () =>
      decodeAnswerKey(
        encodePayload({
          v: 1,
          s: survey.id,
          a: { ...answers, [survey.items[1].id]: 7 },
        }),
        survey,
      ),
    (error) =>
      error instanceof AnswerKeyError && error.code === "invalid-answers",
  );

  assert.throws(
    () =>
      decodeAnswerKey(
        encodePayload({ v: 1, s: survey.id, a: [1, 2, 3] }),
        survey,
      ),
    AnswerKeyError,
  );
});

test("a decoded key contains responses only, never supplied scores", () => {
  const survey = realSurvey();
  const answers = answersAllCorrected(survey, 5);
  const key = encodePayload({
    v: 1,
    s: survey.id,
    a: answers,
    scores: { fake: 100 },
  });
  const decoded = decodeAnswerKey(key, survey);
  assert.deepEqual(decoded.answers, answers);
  assert.equal("scores" in decoded, false);
});
