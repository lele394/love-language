import test from "node:test";
import assert from "node:assert/strict";
import {
  CsvParseError,
  SurveyValidationError,
  parseCsv,
  parseQuestionsCsv,
} from "../assets/js/csv.js";
import {
  HEADERS,
  LANGUAGE_NAMES,
  makeCsv,
  minimalRows,
  readQuestionsCsv,
} from "./helpers.js";

test("parseCsv reads ordinary rows and trims nothing", () => {
  const rows = parseCsv("a,b,c\n1, 2 ,3\n");
  assert.deepEqual(rows.map((row) => row.values), [
    ["a", "b", "c"],
    ["1", " 2 ", "3"],
  ]);
  assert.equal(rows[0].line, 1);
  assert.equal(rows[1].line, 2);
});

test("parseCsv supports quoted commas and escaped quotes", () => {
  const rows = parseCsv('id,text\n1,"Hello, world"\n2,"She said ""yes"""\n');
  assert.deepEqual(rows[1].values, ["1", "Hello, world"]);
  assert.deepEqual(rows[2].values, ["2", 'She said "yes"']);
});

test("parseCsv supports multiline quoted fields and CRLF", () => {
  const rows = parseCsv('id,text\r\n1,"first line\r\nsecond line"\r\n');
  assert.equal(rows.length, 2);
  assert.equal(rows[1].values[1], "first line\r\nsecond line");
});

test("parseCsv strips a UTF-8 BOM and ignores blank lines", () => {
  const rows = parseCsv("\uFEFFid,value\n\n1,2\n\n");
  assert.deepEqual(rows.map((row) => row.values), [
    ["id", "value"],
    ["1", "2"],
  ]);
});

test("parseCsv reports an unclosed quote with a line number", () => {
  assert.throws(
    () => parseCsv('id,text\n1,"never closed'),
    (error) => error instanceof CsvParseError && /line 2/.test(error.message),
  );
});

test("parseCsv reports an unexpected quote in an unquoted field", () => {
  assert.throws(
    () => parseCsv('id,text\n1,bad"quote\n'),
    (error) => error instanceof CsvParseError && /line 2/.test(error.message),
  );
});

test("the shipped CSV has 50 items, balanced subscales, and 20% reverse keying", () => {
  const { items, warnings } = parseQuestionsCsv(readQuestionsCsv());
  assert.equal(items.length, 50);
  assert.equal(warnings.length, 0);
  assert.equal(items.filter((item) => item.reverse).length, 10);
  assert.ok(Math.abs(10 / 50 - 0.2) < 1e-12);

  for (const channel of ["input", "output"]) {
    for (const language of LANGUAGE_NAMES) {
      const count = items.filter(
        (item) => item.channel === channel && item.language === language,
      ).length;
      assert.equal(count, 5, `${channel} / ${language}`);
    }
  }
});

test("parseQuestionsCsv accepts a complete minimal bank and warns about size", () => {
  const csv = makeCsv(HEADERS, minimalRows());
  const { items, warnings } = parseQuestionsCsv(csv);
  assert.equal(items.length, 10);
  assert.ok(warnings.some((warning) => /only 1 item/.test(warning.message)));
  assert.ok(warnings.some((warning) => /Reverse-keyed/.test(warning.message)));
});

test("missing required headers fail clearly", () => {
  const rows = minimalRows();
  const csv = makeCsv(
    HEADERS.filter((header) => header !== "reverse"),
    rows,
  );
  assert.throws(
    () => parseQuestionsCsv(csv),
    (error) =>
      error instanceof SurveyValidationError &&
      error.issues.some((issue) => issue.field === "reverse"),
  );
});

test("duplicate IDs are rejected with both line references", () => {
  const rows = minimalRows();
  rows[1].id = rows[0].id;
  assert.throws(
    () => parseQuestionsCsv(makeCsv(HEADERS, rows)),
    (error) =>
      error instanceof SurveyValidationError &&
      error.issues.some((issue) => /Duplicate ID/.test(issue.message)),
  );
});

test("unknown languages and invalid reverse flags are rejected", () => {
  const rows = minimalRows();
  rows[0].language = "Astrology";
  rows[1].reverse = "perhaps";
  assert.throws(
    () => parseQuestionsCsv(makeCsv(HEADERS, rows)),
    (error) =>
      error instanceof SurveyValidationError &&
      error.issues.some((issue) => issue.field === "language") &&
      error.issues.some((issue) => issue.field === "reverse"),
  );
});

test("missing channel-language combinations are rejected", () => {
  const rows = minimalRows();
  rows[0].language = "Words of Affirmation";
  rows[1].language = "Words of Affirmation";
  assert.throws(
    () => parseQuestionsCsv(makeCsv(HEADERS, rows)),
    (error) =>
      error instanceof SurveyValidationError &&
      error.issues.some((issue) => /Missing items/.test(issue.message)),
  );
});

test("wrong column counts are rejected with the row line", () => {
  const rows = minimalRows();
  const csv = makeCsv(HEADERS, rows).replace(
    rows[0].text,
    `${rows[0].text},extra`,
  );
  assert.throws(
    () => parseQuestionsCsv(csv),
    (error) =>
      error instanceof SurveyValidationError &&
      error.issues.some((issue) => /columns/.test(issue.message)),
  );
});

test("quoted commas in question text survive schema parsing", () => {
  const rows = minimalRows();
  rows[0].text = "A statement with a comma, and an escaped \"quote\".";
  const { items } = parseQuestionsCsv(makeCsv(HEADERS, rows));
  assert.equal(
    items[0].text,
    'A statement with a comma, and an escaped "quote".',
  );
});

test("unknown extra columns are reported as warnings, not silently used", () => {
  const rows = minimalRows().map((row) => ({ ...row, notes: "extra" }));
  const headers = [...HEADERS, "notes"];
  const { warnings } = parseQuestionsCsv(makeCsv(headers, rows));
  assert.ok(
    warnings.some((warning) => /Unknown column "notes"/.test(warning.message)),
  );
});

test("uneven reverse-key distribution is reported as a warning", () => {
  const rows = minimalRows();
  rows[0].reverse = "true";
  const { warnings } = parseQuestionsCsv(makeCsv(HEADERS, rows));
  assert.ok(
    warnings.some((warning) => /unevenly distributed/.test(warning.message)),
  );
});

test("empty input fails", () => {
  assert.throws(
    () => parseQuestionsCsv(""),
    (error) => error instanceof SurveyValidationError,
  );
});
