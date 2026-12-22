import { Fragment, type ReactNode } from "react";
import { parseDescription, type Run } from "@/app/lib/description-format";

function Runs({ runs }: { runs: Run[] }) {
  return runs.map((run, index) => {
    let text: ReactNode = run.text;
    if (run.italic) text = <em>{text}</em>;
    if (run.bold) text = <strong className="font-bold">{text}</strong>;
    return <Fragment key={index}>{text}</Fragment>;
  });
}

// A product description with its subheadings, lists, bold and italics (see description-format.ts).
// The product page and the admin's preview both use it, so the preview is what customers see.
export default function FormattedDescription({ text, className = "" }: { text: string; className?: string }) {
  return (
    <div className={`space-y-3 leading-relaxed text-foreground ${className}`}>
      {parseDescription(text).map((block, index) => {
        switch (block.kind) {
          case "heading":
            // Under the page's "Product details" heading
            return (
              <h3 key={index} className="pt-2 font-bold text-brand first:pt-0">
                <Runs runs={block.runs} />
              </h3>
            );
          case "paragraph":
            return (
              <p key={index}>
                {block.lines.map((line, number) => (
                  <Fragment key={number}>
                    {number > 0 && <br />}
                    <Runs runs={line} />
                  </Fragment>
                ))}
              </p>
            );
          case "bullets":
            return (
              <ul key={index} className="list-disc space-y-1 pl-5 marker:text-brand">
                {block.items.map((item, number) => (
                  <li key={number} className="pl-1">
                    <Runs runs={item} />
                  </li>
                ))}
              </ul>
            );
          case "divider":
            return <hr key={index} className="border-border" />;
          case "numbers":
            return (
              <ol
                key={index}
                start={block.start === 1 ? undefined : block.start}
                className="list-decimal space-y-1 pl-6 marker:font-bold marker:text-brand"
              >
                {block.items.map((item, number) => (
                  <li key={number} className="pl-1">
                    <Runs runs={item} />
                  </li>
                ))}
              </ol>
            );
        }
      })}
    </div>
  );
}
