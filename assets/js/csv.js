/**
 * RFC 4180 CSV parsing and questionnaire-schema validation.
 *
 * This module is deliberately DOM-free so it can be exercised by Node tests.
 */

import {
  CHANNEL_KEYS,
  CSV_SCHEMA,
  LANGUAGE_NAMES,
  SCALE,
} from "./config.js";

export class CsvParseError extends Error {
  constructor(message, line) {
    super(line ? `${message} (line ${line})` : message);
    this.name = "CsvParseError";
    this.line = line ?? null;
  }
}

export class SurveyValidationError extends Error {
  constructor(issues) {
    super(
      `The questionnaire CSV has ${issues.length} error${issues.length === 1 ? "" : "s"}.`,
    );
    this.name = "SurveyValidationError";
    this.issues = issues;
  }
}

/**
 * Parse RFC 4180-style CSV text.
 *
 * Supports quoted fields, escaped quotes (""), commas, CRLF/CR/LF line endings,
 * multiline quoted fields, and a UTF-8 BOM. Blank lines are ignored. The return
 * value includes the source line so schema errors can point to the right row.
 *
 * @param {string} input
 * @returns {{values: string[], line: number}[]}
 */
export function parseCsv(input) {
  if (typeof input !== "string") {
    throw new TypeError("CSV input must be a string.");
  }

  const text = input.charCodeAt(0) === 0xfeff ? input.slice(1) : input;
  const rows = [];

  let row = [];
  let field = "";
  let inQuotes = false;
  let justClosedQuote = false;
  let rowHasContent = false;
  let line = 1;
  let rowLine = 1;
  let i = 0;

  const pushRow = () => {
    row.push(field);
    const isBlankLine =
      row.length === 1 && row[0] === "" && rowHasContent === false;
    if (!isBlankLine) {
      rows.push({ values: row, line: rowLine });
    }
    row = [];
    field = "";
    rowHasContent = false;
  };

  while (i < text.length) {
    const char = text[i];

    if (inQuotes) {
      if (char === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          rowHasContent = true;
          i += 2;
        } else {
          inQuotes = false;
          justClosedQuote = true;
          i += 1;
        }
      } else {
        if (char === "\n") {
          line += 1;
        }
        field += char;
        rowHasContent = true;
        i += 1;
      }
      continue;
    }

    if (justClosedQuote) {
      if (char === ",") {
        row.push(field);
        field = "";
        justClosedQuote = false;
        rowHasContent = true;
        i += 1;
      } else if (char === "\r" || char === "\n") {
        justClosedQuote = false;
        if (char === "\r" && text[i + 1] === "\n") {
          i += 1;
        }
        pushRow();
        i += 1;
        line += 1;
        rowLine = line;
      } else if (char === " " || char === "\t") {
        // Tolerate whitespace after a closing quote, before a delimiter.
        i += 1;
      } else {
        throw new CsvParseError(
          "Unexpected character after a closing quote",
          line,
        );
      }
      continue;
    }

    if (char === '"') {
      if (field.length === 0) {
        inQuotes = true;
        rowHasContent = true;
        i += 1;
      } else {
        throw new CsvParseError(
          "Unexpected quote inside an unquoted field",
          line,
        );
      }
    } else if (char === ",") {
      row.push(field);
      field = "";
      rowHasContent = true;
      i += 1;
    } else if (char === "\r" || char === "\n") {
      if (char === "\r" && text[i + 1] === "\n") {
        i += 1;
      }
      pushRow();
      i += 1;
      line += 1;
      rowLine = line;
    } else {
      field += char;
      rowHasContent = true;
      i += 1;
    }
  }

  if (inQuotes) {
    throw new CsvParseError("Unclosed quoted field", line);
  }

  if (justClosedQuote || field !== "" || row.length > 0 || rowHasContent) {
    pushRow();
  }

  return rows;
}

const REQUIRED_HEADERS = CSV_SCHEMA.requiredHeaders;
const OPTIONAL_HEADERS = CSV_SCHEMA.optionalHeaders ?? [];
const KNOWN_HEADERS = new Set([...REQUIRED_HEADERS, ...OPTIONAL_HEADERS]);

function parseBoolean(value) {
  const normalized = value.trim().toLowerCase();
  if (normalized === "true" || normalized === "1") return true;
  if (normalized === "false" || normalized === "0") return false;
  return null;
}

function addIssue(issues, line, field, message) {
  issues.push({ line, field, message });
}

/**
 * Parse and validate the question bank.
 *
 * Critical schema problems throw SurveyValidationError with every issue found.
 * Non-critical methodological notes are returned as warnings.
 *
 * @param {string} text
 * @returns {{items: object[], warnings: {message: string}[]}}
 */
export function parseQuestionsCsv(text) {
  const rows = parseCsv(text);
  if (rows.length === 0) {
    throw new SurveyValidationError([
      { line: null, field: null, message: "The CSV file is empty." },
    ]);
  }

  const headerRow = rows[0];
  const headers = headerRow.values.map((value) => value.trim());
  const issues = [];
  const warnings = [];
  const headerIndex = new Map();

  headers.forEach((header, index) => {
    if (!header) {
      addIssue(issues, headerRow.line, `column ${index + 1}`, "Header is blank.");
      return;
    }
    if (headerIndex.has(header)) {
      addIssue(
        issues,
        headerRow.line,
        header,
        "Header appears more than once.",
      );
      return;
    }
    headerIndex.set(header, index);
  });

  for (const required of REQUIRED_HEADERS) {
    if (!headerIndex.has(required)) {
      addIssue(
        issues,
        headerRow.line,
        required,
        `Required column "${required}" is missing.`,
      );
    }
  }

  if (issues.length > 0) {
    throw new SurveyValidationError(issues);
  }

  for (const header of headers) {
    if (!KNOWN_HEADERS.has(header)) {
      warnings.push({
        message: `Unknown column "${header}" is present but ignored.`,
      });
    }
  }

  const items = [];
  const seenIds = new Map();

  for (let rowIndex = 1; rowIndex < rows.length; rowIndex += 1) {
    const row = rows[rowIndex];
    if (row.values.length !== headers.length) {
      addIssue(
        issues,
        row.line,
        null,
        `Expected ${headers.length} columns, found ${row.values.length}.`,
      );
      continue;
    }

    const get = (header) => row.values[headerIndex.get(header)] ?? "";
    const id = get("id").trim();
    const type = get("type").trim().toLowerCase() || "scored";
    const channel = get("channel").trim().toLowerCase();
    const language = get("language").trim();
    const facet = get("facet").trim();
    const reverseRaw = get("reverse").trim();
    const textValue = get("text").trim();
    const expectedRaw = get("expected").trim();
    let rowValid = true;

    if (!id) {
      addIssue(issues, row.line, "id", "ID is required.");
      rowValid = false;
    } else if (!CSV_SCHEMA.idPattern.test(id)) {
      addIssue(
        issues,
        row.line,
        "id",
        "ID must start with a letter and contain only letters, numbers, hyphens, or underscores (2–32 characters).",
      );
      rowValid = false;
    } else if (seenIds.has(id)) {
      addIssue(
        issues,
        row.line,
        "id",
        `Duplicate ID "${id}" (first used on line ${seenIds.get(id)}).`,
      );
      rowValid = false;
    }

    if (type !== "scored" && type !== "attention") {
      addIssue(
        issues,
        row.line,
        "type",
        `Type must be "scored" or "attention"; found "${type}".`,
      );
      rowValid = false;
    }

    const reverse = parseBoolean(reverseRaw);
    if (reverse === null) {
      addIssue(
        issues,
        row.line,
        "reverse",
        `Reverse must be true/false or 1/0; found "${reverseRaw}".`,
      );
      rowValid = false;
    }

    if (!textValue) {
      addIssue(issues, row.line, "text", "Question text is required.");
      rowValid = false;
    }

    if (type === "attention") {
      if (reverse !== false) {
        addIssue(
          issues,
          row.line,
          "reverse",
          "Attention checks cannot be reverse-keyed.",
        );
        rowValid = false;
      }
      const expected =
        expectedRaw === "" ? null : Number(expectedRaw);
      if (
        !Number.isInteger(expected) ||
        expected < SCALE.min ||
        expected > SCALE.max
      ) {
        addIssue(
          issues,
          row.line,
          "expected",
          `Attention checks need an expected integer from ${SCALE.min} to ${SCALE.max}; found "${expectedRaw}".`,
        );
        rowValid = false;
      }

      if (!rowValid) continue;

      seenIds.set(id, row.line);
      items.push({
        id,
        channel: "attention",
        language: "Attention",
        facet: facet || "attention",
        reverse: false,
        text: textValue,
        type: "attention",
        expected,
        line: row.line,
      });
      continue;
    }

    if (!CHANNEL_KEYS.includes(channel)) {
      addIssue(
        issues,
        row.line,
        "channel",
        `Channel must be "input" or "output"; found "${channel}".`,
      );
      rowValid = false;
    }

    if (!LANGUAGE_NAMES.includes(language)) {
      addIssue(
        issues,
        row.line,
        "language",
        `Unknown language "${language}". Use one of: ${LANGUAGE_NAMES.join(", ")}.`,
      );
      rowValid = false;
    }

    if (!facet) {
      addIssue(issues, row.line, "facet", "Facet is required.");
      rowValid = false;
    }

    if (!rowValid) {
      continue;
    }

    seenIds.set(id, row.line);
    items.push({
      id,
      channel,
      language,
      facet,
      reverse,
      text: textValue,
      type: "scored",
      expected: null,
      line: row.line,
    });
  }

  if (items.length === 0 && issues.length === 0) {
    addIssue(issues, null, null, "No questions were found.");
  }

  const scoredItems = items.filter((item) => item.type !== "attention");
  const attentionItems = items.filter((item) => item.type === "attention");

  const counts = new Map();
  for (const channel of CHANNEL_KEYS) {
    for (const language of LANGUAGE_NAMES) {
      counts.set(`${channel}::${language}`, 0);
    }
  }
  for (const item of scoredItems) {
    const key = `${item.channel}::${item.language}`;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  for (const [key, count] of counts) {
    const [channel, language] = key.split("::");
    if (count === 0) {
      addIssue(
        issues,
        null,
        null,
        `Missing items for ${channel} / ${language}. Every channel-language subscale needs at least one item.`,
      );
    } else if (count < 2) {
      warnings.push({
        message: `${channel} / ${language} has only ${count} item; reliability will be weak.`,
      });
    }
  }

  if (scoredItems.length > 0) {
    const reverseCount = scoredItems.filter((item) => item.reverse).length;
    const ratio = reverseCount / scoredItems.length;
    if (ratio < 0.1 || ratio > 0.2) {
      warnings.push({
        message: `Reverse-keyed items make up ${(ratio * 100).toFixed(1)}% of the bank. The method recommends approximately 10–20%.`,
      });
    }

    const reverseCounts = new Map();
    for (const channel of CHANNEL_KEYS) {
      for (const language of LANGUAGE_NAMES) {
        reverseCounts.set(`${channel}::${language}`, 0);
      }
    }
    for (const item of scoredItems) {
      if (!item.reverse) continue;
      const key = `${item.channel}::${item.language}`;
      reverseCounts.set(key, (reverseCounts.get(key) ?? 0) + 1);
    }
    if (new Set(reverseCounts.values()).size > 1) {
      warnings.push({
        message:
          "Reverse-keyed items are unevenly distributed across subscales. Balanced keying is recommended so acquiescence does not bias some languages relative to others.",
      });
    }

    if (scoredItems.length > 50 && attentionItems.length === 0) {
      warnings.push({
        message:
          "This item bank exceeds 50 scored items. The method recommends adding 1–2 explicit attention checks.",
      });
    }

    if (attentionItems.length > 2) {
      warnings.push({
        message: `This item bank has ${attentionItems.length} attention checks. The method recommends 1–2.`,
      });
    }
  }

  if (issues.length > 0) {
    throw new SurveyValidationError(issues);
  }

  return { items, warnings };
}
