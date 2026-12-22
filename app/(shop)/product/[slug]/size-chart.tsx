"use client";

import { Info, Ruler, X } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import {
  convertMeasurement,
  howToMeasure,
  isSizeSystem,
  noteLines,
  UNIT_NAMES,
  type SizeChart,
  type SizeUnit,
} from "@/app/lib/size-chart";

// The "Size chart" button by a product's sizes, and the window it opens
export default function SizeChartButton({ chart, name, chosenSize }: {
  chart: SizeChart;
  name: string;
  // The size chosen so far, marked in the chart
  chosenSize: string | null;
}) {
  const [open, setOpen] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);
  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
        className="flex cursor-pointer items-center gap-1.5 rounded-lg px-1 text-sm font-bold text-brand underline underline-offset-4 hover:no-underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
      >
        <Ruler className="size-4" aria-hidden="true" />
        Size chart
      </button>
      {open && (
        <SizeChartDialog
          chart={chart}
          name={name}
          chosenSize={chosenSize}
          onClose={() => {
            setOpen(false);
            buttonRef.current?.focus();
          }}
        />
      )}
    </>
  );
}

const unitButtonClass =
  "flex h-9 min-w-12 cursor-pointer items-center justify-center rounded-lg px-3 text-sm font-bold text-brand has-checked:bg-primary has-checked:text-primary-foreground has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-ring";

// A native <dialog>, so focus stays inside it and Escape closes it
function SizeChartDialog({ chart, name, chosenSize, onClose }: {
  chart: SizeChart;
  name: string;
  chosenSize: string | null;
  onClose: () => void;
}) {
  const id = useId();
  const dialogRef = useRef<HTMLDialogElement>(null);
  // Shown in the unit it was measured in, and switchable
  const [unit, setUnit] = useState<SizeUnit>(chart.unit);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);

  const unitName = UNIT_NAMES[unit];
  const system = chart.measurements.map((measurement) => isSizeSystem(chart, measurement));
  // The unit switch is only for charts with lengths: one of shoe sizes alone has nothing to switch
  const hasLengths = system.some((isSystem) => !isSystem);
  const guides = chart.measurements.flatMap((measurement, index) => {
    const guide = system[index] ? null : howToMeasure(measurement, chart.measuredOn);
    return guide ? [{ measurement, guide }] : [];
  });
  const notes = noteLines(chart.note);

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={`${id}-title`}
      onClose={onClose}
      // A click on the dimmed page around the window closes it
      onClick={(event) => {
        if (event.target === dialogRef.current) dialogRef.current.close();
      }}
      className="m-auto max-h-[calc(100dvh-1.5rem)] w-[calc(100%-1.5rem)] max-w-2xl overflow-y-auto overscroll-contain rounded-2xl border bg-background p-0 text-foreground shadow-xl backdrop:bg-black/50"
    >
      <div className="sticky top-0 z-10 flex items-start justify-between gap-4 border-b bg-background px-5 py-4 sm:px-7">
        <div className="min-w-0">
          <h2 id={`${id}-title`} className="text-xl font-bold text-brand">
            Size chart
          </h2>
          <p className="truncate text-sm text-muted-foreground">{name}</p>
        </div>
        <button
          type="button"
          className="-mr-2 flex cursor-pointer rounded-full p-2 hover:bg-primary/5 focus-visible:outline-2 focus-visible:outline-ring"
          aria-label="Close"
          onClick={() => dialogRef.current?.close()}
        >
          <X aria-hidden="true" />
        </button>
      </div>

      <div className="space-y-6 px-5 py-6 sm:px-7">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="font-bold">{chart.measuredOn === "body" ? "Body measurements" : "Garment measurements"}</p>
            <p className="text-sm text-muted-foreground">
              {chart.measuredOn === "body"
                ? "Compare these with your own measurements."
                : "Measured on the clothing itself, laid flat."}
            </p>
          </div>
          {hasLengths && (
            <fieldset className="flex rounded-xl border border-primary/40 p-1">
              <legend className="sr-only">Show measurements in</legend>
              {(["in", "cm"] as const).map((option) => (
                <label key={option} className={unitButtonClass}>
                  <input
                    type="radio"
                    name={`${id}-unit`}
                    value={option}
                    checked={unit === option}
                    onChange={() => setUnit(option)}
                    className="sr-only"
                  />
                  <span aria-hidden="true">{UNIT_NAMES[option].short}</span>
                  <span className="sr-only">{UNIT_NAMES[option].long}</span>
                </label>
              ))}
            </fieldset>
          )}
        </div>

        {/* Wider than a phone with many measurements: it scrolls sideways, keeping the sizes in view */}
        <div className="overflow-x-auto rounded-xl border" tabIndex={0} role="region" aria-labelledby={`${id}-caption`}>
          <table className="w-full border-collapse text-left">
            <caption id={`${id}-caption`} className="sr-only">
              {chart.measuredOn === "body" ? "Body" : "Garment"} measurements for each size
              {hasLengths && `, lengths in ${unitName.long}`}
            </caption>
            <thead>
              <tr className="bg-card">
                <th scope="col" className="sticky left-0 bg-card px-4 py-3 font-bold">
                  Size
                </th>
                {chart.measurements.map((measurement, index) => (
                  <th key={measurement} scope="col" className="px-4 py-3 font-bold whitespace-nowrap">
                    {measurement}
                    {!system[index] && <span className="font-normal text-muted-foreground"> ({unitName.short})</span>}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {chart.rows.map((row) => {
                const chosen = row.size === chosenSize;
                return (
                  <tr key={row.size} className={`border-t ${chosen ? "bg-primary/10" : ""}`}>
                    <th scope="row" className={`sticky left-0 px-4 py-3 font-bold whitespace-nowrap ${chosen ? "bg-[color-mix(in_srgb,var(--primary)_10%,var(--background))]" : "bg-background"}`}>
                      {row.size}
                      {chosen && <span className="ml-2 text-xs font-normal text-muted-foreground">Chosen</span>}
                    </th>
                    {row.values.map((value, index) => (
                      <td key={chart.measurements[index]} className="px-4 py-3 whitespace-nowrap tabular-nums">
                        {value ? (
                          system[index] ? value : convertMeasurement(value, chart.unit, unit)
                        ) : (
                          <>
                            <span aria-hidden="true">–</span>
                            <span className="sr-only">Not given</span>
                          </>
                        )}
                      </td>
                    ))}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {notes.length > 0 && (
          <div className="flex gap-2 text-sm text-muted-foreground">
            <Info className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            {notes.length === 1 ? (
              <p>{notes[0]}</p>
            ) : (
              <ul className="list-disc space-y-1 pl-4">
                {notes.map((line, index) => (
                  <li key={index}>{line}</li>
                ))}
              </ul>
            )}
          </div>
        )}

        {guides.length > 0 && (
          <section aria-labelledby={`${id}-how`}>
            <h3 id={`${id}-how`} className="font-bold text-brand">
              How to measure
            </h3>
            <dl className="mt-3 space-y-3 text-sm">
              {guides.map(({ measurement, guide }) => (
                <div key={measurement}>
                  <dt className="font-bold">{measurement}</dt>
                  <dd className="text-muted-foreground">{guide}</dd>
                </div>
              ))}
            </dl>
            {chart.measuredOn === "body" && (
              <p className="mt-3 text-sm text-muted-foreground">
                Use a soft measuring tape, snug but not tight, over light clothing.
              </p>
            )}
          </section>
        )}
      </div>
    </dialog>
  );
}
