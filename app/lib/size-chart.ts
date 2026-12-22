// A product's size chart: what's measured (chest, length…), in inches or centimetres, for each of
// its sizes, and the size in other sizing systems (UK, EU…) where that helps. Entered in the admin
// product form, from scratch or from a standard chart (size-chart-templates.ts), and shown on the
// product page next to the sizes.
//
// Plain data with no imports, so the admin form, the product page and the server share it.

export const SIZE_UNITS = ["in", "cm"] as const;
export type SizeUnit = (typeof SIZE_UNITS)[number];

export const UNIT_NAMES: Record<SizeUnit, { short: string; long: string }> = {
  in: { short: "in", long: "inches" },
  cm: { short: "cm", long: "centimetres" },
};

// Whether the numbers are the wearer's body, to compare with your own measurements, or the
// clothing itself, laid flat
export const MEASURED_ON = ["body", "garment"] as const;
export type MeasuredOn = (typeof MEASURED_ON)[number];

export const MAX_MEASUREMENTS = 8;
export const MEASUREMENT_NAME_MAX = 30;
export const SIZE_CHART_NOTE_MAX = 500;
// A size in another system, like 39–40 or M
export const SIZE_LABEL_MAX = 12;

export type SizeChart = {
  unit: SizeUnit;
  measuredOn: MeasuredOn;
  // The columns, like ["UK", "Foot length"] or ["Chest", "Length"]
  measurements: string[];
  // Those of them that give the size in another sizing system, like UK or EU: shown as typed,
  // never converted. The rest are lengths, in unit.
  sizeSystems: string[];
  // A row for each size, in the product's order: a value for each column, "" where there's none
  rows: { size: string; values: string[] }[];
  // Anything else customers should know, a note per line, like "The model is 6 ft tall and wears size M"
  note: string;
};

// Sizing systems offered as buttons in the admin form, in their usual order
export const SIZE_SYSTEM_PRESETS = ["International", "UK", "US", "EU", "India"];

const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

// Whether a column gives a size in another system rather than a length
export const isSizeSystem = (chart: Pick<SizeChart, "sizeSystems">, name: string) =>
  chart.sizeSystems.some((system) => sameName(system, name));

// The note's lines, without blank ones
export const noteLines = (note: string) =>
  note
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);

// The measurements offered as buttons in the admin form, in their usual order, with how to take each
// one. Others can be typed in; they're shown without instructions.
export const MEASUREMENT_PRESETS: { name: string; body: string; garment: string }[] = [
  {
    name: "Chest",
    body: "Around the fullest part of your chest, under the arms, keeping the tape level.",
    garment: "Buttoned and laid flat, straight across from armpit to armpit, then doubled for all the way round.",
  },
  {
    name: "Bust",
    body: "Around the fullest part of your bust, keeping the tape level.",
    garment: "Laid flat, straight across from armpit to armpit, then doubled for all the way round.",
  },
  {
    name: "Waist",
    body: "Around your natural waist, the narrowest part, above the belly button.",
    garment: "Laid flat, straight across the waist, then doubled for all the way round.",
  },
  {
    name: "Hip",
    body: "Around the fullest part of your hips, with your feet together.",
    garment: "Laid flat, straight across the widest part of the hips, then doubled for all the way round.",
  },
  {
    name: "Shoulder",
    body: "Across your back, from the edge of one shoulder to the other.",
    garment: "Across the back, from one shoulder seam to the other.",
  },
  {
    name: "Length",
    body: "From the highest point of your shoulder, next to the neck, down to where you'd like it to end.",
    garment: "From the highest point of the shoulder, next to the collar, down to the hem.",
  },
  {
    name: "Sleeve length",
    body: "From the edge of your shoulder down to your wrist, with your arm relaxed.",
    garment: "From the shoulder seam down to the end of the sleeve.",
  },
  {
    name: "Neck",
    body: "Around the base of your neck, where a collar sits, with a finger's room under the tape.",
    garment: "Laid flat, along the collar from the middle of the button to the far end of the buttonhole.",
  },
  {
    name: "Inseam",
    body: "Along the inside of your leg, from the top of the thigh down to the ankle.",
    garment: "Along the inside of the leg, from the crotch seam down to the hem.",
  },
  {
    name: "Foot length",
    body: "Stand on a sheet of paper with your heel against a wall, mark the tip of your longest toe, and measure from the wall to the mark. Measure both feet and go by the longer one.",
    garment: "Inside the shoe, from the back of the heel to the tip of the toe.",
  },
  {
    name: "Height",
    body: "Standing straight against a wall without shoes, from the floor to the top of the head.",
    garment: "The height of the wearer it's made for.",
  },
];

// How to take a measurement, when it's one of the presets
export function howToMeasure(name: string, measuredOn: MeasuredOn) {
  const preset = MEASUREMENT_PRESETS.find((candidate) => candidate.name.toLowerCase() === name.trim().toLowerCase());
  return preset ? preset[measuredOn] : null;
}

// A measurement as typed: a number like 38 or 38.5, or a range like 38-40
const NUMBER = String.raw`\d{1,3}(?:\.\d{1,2})?`;
const VALUE = new RegExp(String.raw`^(${NUMBER})(?:\s*[-–—]\s*(${NUMBER}))?$`);

export const VALUE_HINT = "a number, like 38 or 38.5, or a range, like 38-40";

export const isMeasurement = (value: string) => VALUE.test(value.trim());

// A size in another system as stored: trimmed, single spaces, a dash between numbers made an en dash
export const tidySizeLabel = (value: string) =>
  value
    .trim()
    .replace(/\s+/g, " ")
    .replace(/(\d)\s*[-–—]\s*(\d)/g, "$1–$2");

// A measurement as stored: trimmed, with a range's dash made an en dash
export function tidyMeasurement(value: string) {
  const match = VALUE.exec(value.trim());
  if (!match) return value.trim();
  return match[2] ? `${match[1]}–${match[2]}` : match[1];
}

const CM_PER_INCH = 2.54;
// One decimal place at most, and none for a whole number
const rounded = (value: number) => String(Math.round(value * 10) / 10);

// A measurement in the other unit, like 38 in as 96.5 cm. Shown as typed when it's not a measurement.
export function convertMeasurement(value: string, from: SizeUnit, to: SizeUnit) {
  const match = VALUE.exec(value.trim());
  if (!match || from === to) return match ? tidyMeasurement(value) : value;
  const convert = (number: string) => rounded(from === "in" ? Number(number) * CM_PER_INCH : Number(number) / CM_PER_INCH);
  return match[2] ? `${convert(match[1])}–${convert(match[2])}` : convert(match[1]);
}

// What's wrong with a size chart, or null when nothing is. sizes are the product's: a row for a size
// it doesn't come in is dropped when it's saved, so it isn't a problem here.
export function sizeChartProblem(chart: SizeChart): string | null {
  if (!SIZE_UNITS.includes(chart.unit)) return "Choose inches or centimetres for the size chart";
  if (!MEASURED_ON.includes(chart.measuredOn)) return "Choose whether the size chart measures the body or the garment";
  if (chart.measurements.length === 0) return "Choose at least one measurement for the size chart, like Chest";
  if (chart.measurements.length > MAX_MEASUREMENTS) return `Give the size chart at most ${MAX_MEASUREMENTS} measurements`;
  const names = chart.measurements.map((name) => name.trim().toLowerCase());
  if (names.some((name) => !name)) return "Give each measurement a name";
  if (names.some((name) => name.length > MEASUREMENT_NAME_MAX)) {
    return `Keep each measurement's name to ${MEASUREMENT_NAME_MAX} characters`;
  }
  if (new Set(names).size !== names.length) return "Give each measurement only once";
  if (chart.sizeSystems.some((system) => !chart.measurements.some((name) => sameName(name, system)))) {
    return "Fill in the size chart again";
  }
  if (chart.rows.some((row) => row.values.length !== chart.measurements.length)) return "Fill in the size chart again";
  const systemColumn = chart.measurements.map((name) => isSizeSystem(chart, name));
  const filled = (value: string) => value.trim() !== "";
  if (chart.rows.some((row) => row.values.some((value, i) => filled(value) && !systemColumn[i] && !isMeasurement(value)))) {
    return `Enter each measurement as ${VALUE_HINT}`;
  }
  if (chart.rows.some((row) => row.values.some((value, i) => systemColumn[i] && value.trim().length > SIZE_LABEL_MAX))) {
    return `Keep each size in another system to ${SIZE_LABEL_MAX} characters, like 39–40`;
  }
  if (!chart.rows.some((row) => row.values.some((value) => value.trim() !== ""))) {
    return "Fill in the size chart, or remove it";
  }
  if (chart.note.length > SIZE_CHART_NOTE_MAX) return `Keep the size chart's notes to ${SIZE_CHART_NOTE_MAX} characters`;
  return null;
}

// A saved chart with a row for each size the product comes in, in its order, blank where nothing was
// given. null when there's nothing to show. For the shop, a measurement with no numbers at all is
// left out; the admin form keeps it, to be filled in.
export function sizeChartFor(
  chart: SizeChart | null | undefined,
  sizes: string[],
  { forShop = false }: { forShop?: boolean } = {},
): SizeChart | null {
  if (!chart || chart.measurements.length === 0) return null;
  const rows = sizes.map((size) => {
    const values = chart.rows.find((candidate) => candidate.size === size)?.values ?? [];
    return { size, values: chart.measurements.map((_, index) => values[index] ?? "") };
  });
  const kept = chart.measurements.flatMap((_, index) =>
    !forShop || rows.some((row) => row.values[index] !== "") ? [index] : [],
  );
  if (!rows.some((row) => row.values.some((value) => value !== ""))) return null;
  const measurements = kept.map((index) => chart.measurements[index]);
  return {
    unit: chart.unit,
    measuredOn: chart.measuredOn,
    measurements,
    sizeSystems: (chart.sizeSystems ?? []).filter((system) => measurements.some((name) => sameName(name, system))),
    rows: rows.map((row) => ({ size: row.size, values: kept.map((index) => row.values[index]) })),
    note: chart.note ?? "",
  };
}
