"use client";

import { Info, PencilRuler, Plus, X } from "lucide-react";
import { useState, type ClipboardEvent } from "react";
import { fieldErrorClass, hintClass, inputClass, labelClass, secondaryButtonClass, textButtonClass } from "@/app/components/forms/styles";
import {
  isMeasurement,
  isSizeSystem,
  MAX_MEASUREMENTS,
  MEASUREMENT_NAME_MAX,
  MEASUREMENT_PRESETS,
  SIZE_CHART_NOTE_MAX,
  SIZE_LABEL_MAX,
  SIZE_SYSTEM_PRESETS,
  UNIT_NAMES,
  VALUE_HINT,
  type MeasuredOn,
  type SizeChart,
  type SizeUnit,
} from "@/app/lib/size-chart";
import { chartFromTemplate, SIZE_CHART_TEMPLATES, templateSizeRange, type SizeChartTemplate } from "@/app/lib/size-chart-templates";

// The size chart as the form edits it. Values are kept by size, so a size taken off and put back
// gets its numbers back.
export type SizeChartDraft = {
  unit: SizeUnit;
  measuredOn: MeasuredOn;
  // The columns, sizing systems first
  measurements: string[];
  // Those of them that are sizes in another system, like UK
  sizeSystems: string[];
  // A value per column, by size, as typed
  cells: Record<string, string[]>;
  note: string;
};

export function draftFrom(chart: SizeChart | null): SizeChartDraft | null {
  if (!chart) return null;
  return {
    unit: chart.unit,
    measuredOn: chart.measuredOn,
    measurements: chart.measurements,
    sizeSystems: chart.sizeSystems,
    cells: Object.fromEntries(chart.rows.map((row) => [row.size, row.values])),
    note: chart.note,
  };
}

// The chart to save: a row for each of the product's sizes
export function chartFrom(draft: SizeChartDraft, sizes: string[]): SizeChart {
  return {
    unit: draft.unit,
    measuredOn: draft.measuredOn,
    measurements: draft.measurements,
    sizeSystems: draft.sizeSystems,
    rows: sizes.map((size) => ({
      size,
      values: draft.measurements.map((_, index) => (draft.cells[size]?.[index] ?? "").trim()),
    })),
    note: draft.note.trim(),
  };
}

const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

// A size in the product's list and in a chart's are the same size whatever their capitals
const findSize = (sizes: string[], size: string) => sizes.find((candidate) => sameName(candidate, size));

// The chart's cells for the product's own spelling of each size it has
function draftFromTemplate(template: SizeChartTemplate, sizes: string[]): SizeChartDraft {
  const chart = chartFromTemplate(template);
  return {
    unit: chart.unit,
    measuredOn: chart.measuredOn,
    measurements: chart.measurements,
    sizeSystems: chart.sizeSystems,
    cells: Object.fromEntries(chart.rows.map((row) => [findSize(sizes, row.size) ?? row.size, row.values])),
    note: "",
  };
}

const EMPTY_DRAFT: SizeChartDraft = { unit: "in", measuredOn: "body", measurements: [], sizeSystems: [], cells: {}, note: "" };

const chipClass =
  "cursor-pointer rounded-full border px-4 py-1.5 text-sm font-bold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";
// A choice among a few, as cards
const choiceClass =
  "flex cursor-pointer items-start gap-3 rounded-xl border border-primary/40 p-3 has-checked:border-primary has-checked:bg-primary/5 has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-ring";
const cardClass =
  "flex h-full w-full cursor-pointer flex-col items-start rounded-xl border border-primary/40 p-3.5 text-left hover:border-primary hover:bg-primary/5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";

const MEASURED_ON_CHOICES: { value: MeasuredOn; label: string; hint: string }[] = [
  { value: "body", label: "Body measurements", hint: "The wearer's body, for customers to compare with their own." },
  {
    value: "garment",
    label: "Garment measurements",
    hint: "The clothing itself, laid flat. Chest, waist and hip all the way round: twice the width laid flat.",
  },
];

// Presets keep their usual order: sizing systems, then measurements, then any typed in
const PRESET_ORDER = [...SIZE_SYSTEM_PRESETS, ...MEASUREMENT_PRESETS.map((preset) => preset.name)];
function columnOrder(name: string) {
  const at = PRESET_ORDER.findIndex((preset) => sameName(preset, name));
  return at < 0 ? PRESET_ORDER.length : at;
}

// The admin product form's size chart: started from a standard chart or from scratch, then what's
// measured, in which unit, and the numbers for each size, with notes for customers
export default function SizeChartEditor({ sizes, draft, onChange, onAddSizes, error }: {
  sizes: string[];
  draft: SizeChartDraft | null;
  onChange: (draft: SizeChartDraft | null) => void;
  // Adds sizes to the product's, for a standard chart's sizes it doesn't have yet
  onAddSizes: (sizes: string[]) => void;
  // From the server, for the whole chart
  error?: string;
}) {
  const [customName, setCustomName] = useState("");
  const [nameError, setNameError] = useState<string | null>(null);
  // The standard chart this one was started from, while it's being edited
  const [template, setTemplate] = useState<SizeChartTemplate | null>(null);
  const errorId = "product-sizeChart-error";

  const focusSoon = (id: string) => requestAnimationFrame(() => document.getElementById(id)?.focus());

  if (!draft) {
    return (
      <div>
        <p className={hintClass}>Start from a standard chart and change what differs, or make your own.</p>
        <ul className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
          {SIZE_CHART_TEMPLATES.map((option, index) => (
            <li key={option.id}>
              <button
                type="button"
                id={index === 0 ? "product-sizeChart" : undefined}
                onClick={() => {
                  onChange(draftFromTemplate(option, sizes));
                  setTemplate(option);
                  focusSoon("size-chart-from");
                }}
                className={cardClass}
              >
                <span className="font-bold text-brand">{option.name}</span>
                <span className="text-sm text-muted-foreground">{option.covers}</span>
                <span className="mt-1.5 text-xs text-muted-foreground">
                  {templateSizeRange(option)} · {[...option.sizeSystems, ...option.measurements].join(", ")}
                </span>
              </button>
            </li>
          ))}
          <li>
            <button
              type="button"
              onClick={() => {
                onChange(EMPTY_DRAFT);
                setTemplate(null);
                focusSoon("product-sizeChart");
              }}
              className={`${cardClass} border-dashed`}
            >
              <span className="flex items-center gap-2 font-bold text-brand">
                <PencilRuler className="size-4" aria-hidden="true" />
                Make your own
              </span>
              <span className="text-sm text-muted-foreground">Custom sizes, or your own clothing&apos;s measurements</span>
            </button>
          </li>
        </ul>
      </div>
    );
  }

  const chart = draft;
  const set = (patch: Partial<SizeChartDraft>) => onChange({ ...chart, ...patch });
  const unit = UNIT_NAMES[chart.unit];
  const isSystem = (name: string) => isSizeSystem(chart, name);
  const has = (name: string) => chart.measurements.some((existing) => sameName(existing, name));
  const customColumns = chart.measurements.filter((name) => columnOrder(name) === PRESET_ORDER.length);
  const full = chart.measurements.length >= MAX_MEASUREMENTS;
  // A standard chart's sizes the product doesn't come in yet
  const missingSizes = template ? template.rows.map(([size]) => size).filter((size) => !findSize(sizes, size)) : [];

  // Adds or takes off a column; taking one off takes its numbers too
  function toggleColumn(name: string, kind: "length" | "system") {
    const index = chart.measurements.findIndex((existing) => sameName(existing, name));
    if (index >= 0) {
      set({
        measurements: chart.measurements.filter((_, i) => i !== index),
        sizeSystems: chart.sizeSystems.filter((system) => !sameName(system, name)),
        cells: Object.fromEntries(Object.entries(chart.cells).map(([size, values]) => [size, values.filter((_, i) => i !== index)])),
      });
      return;
    }
    if (full) return setNameError(`Give the chart at most ${MAX_MEASUREMENTS} columns`);
    const measurements = [...chart.measurements, name];
    const order = measurements.map((_, i) => i).sort((a, b) => columnOrder(measurements[a]) - columnOrder(measurements[b]) || a - b);
    set({
      measurements: order.map((i) => measurements[i]),
      sizeSystems: kind === "system" ? [...chart.sizeSystems, name] : chart.sizeSystems,
      cells: Object.fromEntries(
        Object.entries(chart.cells).map(([size, values]) => [size, order.map((i) => (i < values.length ? values[i] : ""))]),
      ),
    });
    setNameError(null);
  }

  function addCustomColumn() {
    const name = customName.trim().replace(/\s+/g, " ");
    if (!name) return setNameError("Type a measurement first, like Thigh");
    if (name.length > MEASUREMENT_NAME_MAX) return setNameError(`Keep it to ${MEASUREMENT_NAME_MAX} characters`);
    if (has(name)) return setNameError("That's already in the chart");
    toggleColumn(name, "length");
    if (!full) setCustomName("");
  }

  function setCell(size: string, index: number, value: string) {
    const values = chart.measurements.map((_, i) => chart.cells[size]?.[i] ?? "");
    values[index] = value;
    set({ cells: { ...chart.cells, [size]: values } });
  }

  // Several values pasted from a spreadsheet fill the cells across and down from this one
  function onPaste(event: ClipboardEvent<HTMLInputElement>, row: number, column: number) {
    const text = event.clipboardData.getData("text").replace(/\r\n?/g, "\n").replace(/\n+$/, "");
    if (!/[\t\n]/.test(text)) return;
    event.preventDefault();
    const cells = { ...chart.cells };
    text.split("\n").forEach((line, down) => {
      const size = sizes[row + down];
      if (!size) return;
      const values = chart.measurements.map((_, i) => cells[size]?.[i] ?? "");
      line.split("\t").forEach((value, across) => {
        if (column + across < values.length) values[column + across] = value.trim();
      });
      cells[size] = values;
    });
    set({ cells });
  }

  const badCell = (value: string, column: number) =>
    value.trim() !== "" && !isSystem(chart.measurements[column]) && !isMeasurement(value);
  const badCells = sizes.some((size) => chart.cells[size]?.some((value, i) => i < chart.measurements.length && badCell(value, i)));

  const chip = (name: string, kind: "length" | "system", id?: string) => {
    const chosen = has(name);
    return (
      <li key={name}>
        <button
          type="button"
          id={id}
          aria-pressed={chosen}
          aria-describedby={error && id ? errorId : undefined}
          onClick={() => toggleColumn(name, kind)}
          className={`${chipClass} ${chosen ? "border-primary bg-primary text-primary-foreground" : "border-primary/40 text-brand hover:bg-primary/5"}`}
        >
          {name}
        </button>
      </li>
    );
  };

  return (
    <div className="space-y-6">
      {template && (
        <div className="rounded-xl bg-primary/10 px-4 py-3 text-sm">
          <p id="size-chart-from" tabIndex={-1} className="flex gap-2 focus:outline-none">
            <Info className="mt-0.5 size-4 shrink-0 text-brand" aria-hidden="true" />
            <span>
              Filled in from the standard <strong>{template.name}</strong> chart. These are typical body measurements: check
              them against your own clothing and change any that differ.
            </span>
          </p>
          {missingSizes.length > 0 && (
            <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 pl-6">
              <p>
                It also covers sizes this product doesn&apos;t have yet: {missingSizes.join(", ")}.
              </p>
              <button
                type="button"
                onClick={() => onAddSizes(missingSizes)}
                className={`${secondaryButtonClass} h-9 px-3 text-sm`}
              >
                <Plus className="size-4" aria-hidden="true" />
                Add {missingSizes.length === 1 ? "this size" : "these sizes"}
              </button>
            </div>
          )}
        </div>
      )}

      <div className="space-y-4">
        <div>
          <p className={labelClass} id="size-chart-measurements-label">
            What&apos;s measured
          </p>
          <ul role="group" aria-labelledby="size-chart-measurements-label" className="mt-2 flex flex-wrap gap-2">
            {MEASUREMENT_PRESETS.map(({ name }, index) => chip(name, "length", index === 0 ? "product-sizeChart" : undefined))}
            {customColumns.map((name) => (
              <li key={name}>
                <button
                  type="button"
                  onClick={() => toggleColumn(name, "length")}
                  aria-label={`Remove ${name} from the chart`}
                  className={`${chipClass} flex items-center gap-1.5 border-primary bg-primary text-primary-foreground`}
                >
                  {name}
                  <X className="size-3.5" aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        </div>
        <div>
          <label className={labelClass} htmlFor="size-chart-custom">
            Another measurement
          </label>
          <div className="flex gap-2">
            <input
              id="size-chart-custom"
              className={inputClass}
              maxLength={MEASUREMENT_NAME_MAX}
              placeholder="Like Thigh or Bottom hem"
              value={customName}
              aria-invalid={Boolean(nameError)}
              aria-describedby={nameError ? "size-chart-custom-error" : undefined}
              onChange={(event) => {
                setCustomName(event.target.value);
                setNameError(null);
              }}
              onKeyDown={(event) => {
                if (event.key !== "Enter") return;
                event.preventDefault();
                addCustomColumn();
              }}
            />
            <button type="button" onClick={addCustomColumn} className={`${secondaryButtonClass} mt-1.5 shrink-0`}>
              <Plus className="size-4" aria-hidden="true" />
              Add
            </button>
          </div>
          {nameError && (
            <p id="size-chart-custom-error" className={fieldErrorClass}>
              {nameError}
            </p>
          )}
        </div>
        <div>
          <p className={labelClass} id="size-chart-systems-label">
            The size in other systems <span className="font-normal text-muted-foreground">(optional)</span>
          </p>
          <ul role="group" aria-labelledby="size-chart-systems-label" aria-describedby="size-chart-systems-hint" className="mt-2 flex flex-wrap gap-2">
            {SIZE_SYSTEM_PRESETS.map((name) => chip(name, "system"))}
          </ul>
          <p id="size-chart-systems-hint" className={hintClass}>
            Like UK 8 or EU 42, shown as you type them, for customers who know their size elsewhere.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 sm:grid-cols-[auto_1fr]">
        <fieldset>
          <legend className={labelClass}>Lengths in</legend>
          <div className="mt-2 flex gap-2">
            {(["in", "cm"] as const).map((value) => (
              <label key={value} className={`${choiceClass} items-center px-4 py-2.5 font-bold`}>
                <input
                  type="radio"
                  name="size-chart-unit"
                  value={value}
                  checked={chart.unit === value}
                  onChange={() => set({ unit: value })}
                  className="size-4 accent-primary"
                />
                {value === "in" ? "Inches" : "Centimetres"}
              </label>
            ))}
          </div>
        </fieldset>
        <fieldset>
          <legend className={labelClass}>The numbers measure</legend>
          <div className="mt-2 grid grid-cols-1 gap-2 md:grid-cols-2">
            {MEASURED_ON_CHOICES.map((choice) => (
              <label key={choice.value} className={choiceClass}>
                <input
                  type="radio"
                  name="size-chart-measured-on"
                  value={choice.value}
                  checked={chart.measuredOn === choice.value}
                  onChange={() => set({ measuredOn: choice.value })}
                  aria-describedby={`size-chart-${choice.value}-hint`}
                  className="mt-1 size-4 shrink-0 accent-primary"
                />
                <span>
                  <span className="block font-bold">{choice.label}</span>
                  <span id={`size-chart-${choice.value}-hint`} className="block text-sm text-muted-foreground">
                    {choice.hint}
                  </span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>
      </div>

      {chart.measurements.length === 0 || sizes.length === 0 ? (
        <p className={hintClass}>
          {sizes.length === 0
            ? "Choose the product's sizes above, and a row for each shows here."
            : "Choose what's measured, and a table for the numbers shows here."}
        </p>
      ) : (
        <div>
          <div className="overflow-x-auto rounded-xl border">
            <table className="w-full border-collapse text-sm">
              <caption className="sr-only">Size chart. Lengths in {unit.long}.</caption>
              <thead>
                <tr className="bg-card">
                  <th scope="col" className="sticky left-0 z-10 bg-card px-3 py-2.5 text-left font-bold">
                    Size
                  </th>
                  {chart.measurements.map((name) => (
                    <th key={name} scope="col" className="px-2 py-2.5 text-left font-bold whitespace-nowrap">
                      {name}
                      {!isSystem(name) && <span className="font-normal text-muted-foreground"> ({unit.short})</span>}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {sizes.map((size, row) => (
                  <tr key={size} className="border-t">
                    <th scope="row" className="sticky left-0 z-10 bg-background px-3 py-2 text-left font-bold whitespace-nowrap">
                      {size}
                    </th>
                    {chart.measurements.map((name, column) => {
                      const value = chart.cells[size]?.[column] ?? "";
                      const system = isSystem(name);
                      const bad = badCell(value, column);
                      return (
                        <td key={name} className="px-2 py-2">
                          <input
                            className={`h-10 rounded-lg border bg-transparent px-2.5 text-center text-foreground focus:ring-2 focus:ring-ring/60 focus:outline-none ${
                              system ? "w-20" : "w-24"
                            } ${bad ? "border-destructive" : "border-primary/40 focus:border-primary"}`}
                            inputMode={system ? "text" : "decimal"}
                            maxLength={system ? SIZE_LABEL_MAX : 15}
                            aria-label={system ? `${name} size for size ${size}` : `${name} for size ${size}, in ${unit.long}`}
                            aria-invalid={bad}
                            aria-describedby={bad ? "size-chart-values-error" : undefined}
                            value={value}
                            onChange={(event) => setCell(size, column, event.target.value)}
                            onPaste={(event) => onPaste(event, row, column)}
                          />
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {badCells ? (
            <p id="size-chart-values-error" className={fieldErrorClass}>
              Enter each measurement as {VALUE_HINT}.
            </p>
          ) : (
            <p className={hintClass}>
              Lengths in {unit.long}: {VALUE_HINT}. Leave a box empty when it doesn&apos;t apply. You can paste a block of
              numbers from a spreadsheet into the first box. Customers can switch to{" "}
              {chart.unit === "in" ? "centimetres" : "inches"}.
            </p>
          )}
        </div>
      )}

      <div>
        <label className={labelClass} htmlFor="size-chart-note">
          Notes <span className="font-normal text-muted-foreground">(optional)</span>
        </label>
        <textarea
          id="size-chart-note"
          rows={3}
          className={`${inputClass} h-auto py-3 leading-relaxed`}
          maxLength={SIZE_CHART_NOTE_MAX}
          placeholder={"The model is 6 ft tall and wears size M.\nA relaxed fit: for a closer fit, choose a size down."}
          value={chart.note}
          aria-describedby="size-chart-note-hint"
          onChange={(event) => set({ note: event.target.value })}
        />
        <p id="size-chart-note-hint" className={hintClass}>
          A note per line, shown under the chart: how it fits, the model&apos;s size, or anything about custom sizes.
        </p>
      </div>

      {error && (
        <p id={errorId} className={fieldErrorClass}>
          {error}
        </p>
      )}

      <div>
        <button
          type="button"
          onClick={() => {
            onChange(null);
            setTemplate(null);
            focusSoon("product-sizeChart");
          }}
          className={`${textButtonClass} text-destructive`}
        >
          Remove the size chart
        </button>
        <p className={hintClass}>To start again from another standard chart, remove this one first.</p>
      </div>
    </div>
  );
}
