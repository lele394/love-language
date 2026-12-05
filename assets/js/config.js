/**
 * Shared application constants.
 *
 * The questionnaire itself lives in data/questions.csv. This file defines the
 * fixed parts of the method: the ten subscales, the response scale, and the
 * presentation bands used to describe scores.
 */

export const APP = {
  name: "Love Language",
  assessmentName: "Dual-Channel Love Language Assessment",
  description:
    "A dual-channel psychometric self-assessment of how you receive and express affection.",
};

export const CHANNEL_KEYS = ["input", "output"];

export const CHANNELS = {
  input: {
    key: "input",
    label: "Receptive",
    part: "Part 1 of 2",
    short: "Input",
    title: "How you feel loved",
    caption: "Receptive · Input",
    instruction: "Answer for how loved you actually feel.",
    overallLabel: "Overall emotional need level",
    profileTitle: "Receptive profile",
    profileSubtitle: "Input — how you feel loved",
  },
  output: {
    key: "output",
    label: "Expressive",
    part: "Part 2 of 2",
    short: "Output",
    title: "How you show love",
    caption: "Expressive · Output",
    instruction: "Answer for how you usually show care.",
    overallLabel: "Overall expressive intensity",
    profileTitle: "Expressive profile",
    profileSubtitle: "Output — how you show love",
  },
};

export const LANGUAGES = [
  {
    name: "Words of Affirmation",
    short: "Words",
    definition:
      "Spoken or written messages that affirm worth, effort, and character.",
  },
  {
    name: "Quality Time",
    short: "Time",
    definition: "Undivided attention and shared experience.",
  },
  {
    name: "Physical Touch",
    short: "Touch",
    definition: "Affectionate contact, proximity, and physical comfort.",
  },
  {
    name: "Acts of Service",
    short: "Service",
    definition: "Practical support that lightens another person's load.",
  },
  {
    name: "Receiving Gifts",
    short: "Gifts",
    definition: "Tangible symbols of thoughtfulness and remembrance.",
  },
];

export const LANGUAGE_NAMES = LANGUAGES.map((language) => language.name);

export const RESPONSE_SCALE = [
  { value: 1, label: "Completely Untrue of Me" },
  { value: 2, label: "Mostly Untrue of Me" },
  { value: 3, label: "Slightly Untrue of Me" },
  { value: 4, label: "Slightly True of Me" },
  { value: 5, label: "Mostly True of Me" },
  { value: 6, label: "Completely True of Me" },
];

export const SCALE = {
  min: 1,
  max: 6,
  reverseOffset: 7, // corrected = 7 - raw
};

/**
 * Interpretation bands.
 *
 * IMPORTANT: The method defines the arithmetic (`A_L`, `R_L`) but only shows
 * descriptive words in its example table. These bands reproduce those example
 * readings (52 → Low priority, 66/74 → Moderate, 80 → Strong, 92 → Essential,
 * overall 81 → High). They are a presentation convention, not part of the
 * scoring formula, and can be edited without changing any score.
 */
export const INTERPRETATION = {
  absoluteBands: [
    { min: 0, max: 60, label: "Low priority" },
    { min: 60, max: 80, label: "Moderate" },
    { min: 80, max: 90, label: "Strong" },
    { min: 90, max: 100.0001, label: "Essential" },
  ],
  overallBands: [
    { min: 0, max: 40, label: "Low" },
    { min: 40, max: 60, label: "Moderate" },
    { min: 60, max: 80, label: "Elevated" },
    { min: 80, max: 100.0001, label: "High" },
  ],
};

export const STORAGE_KEYS = {
  progress: "ll.progress.v2",
  theme: "ll.theme.v1",
};

export const PROGRESS_VERSION = 2;
export const ANSWER_KEY_VERSION = 1;

export const CSV_SCHEMA = {
  requiredHeaders: ["id", "channel", "language", "facet", "reverse", "text"],
  idPattern: /^[a-z][a-z0-9_-]{1,31}$/i,
};

export const CSV_URL = new URL("../../data/questions.csv", import.meta.url);
