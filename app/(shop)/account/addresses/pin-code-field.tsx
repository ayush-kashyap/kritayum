"use client";

import { LoaderCircle, LocateFixed, MapPin, TriangleAlert } from "lucide-react";
import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { fieldErrorClass, inputClass, labelClass } from "@/app/components/forms/styles";
import { GENERIC_ERROR, sendJson } from "@/app/lib/api-client";
import { PIN_CODE } from "@/app/lib/indian-states";
import type { PostOffice } from "@/app/lib/pin-codes";
import type { LocationAddress } from "@/app/lib/places";

// What the PIN code field fills in, and from where: a post office picked from India Post's list,
// or Google's address at the customer's location (which brings the PIN code too)
export type FilledAddress = { pincode?: string; line2: string; city: string; state: string };
export type FilledFrom = "india-post" | "google";

// A location rougher than this (in metres) can't tell one PIN code from the next. Phones are
// usually within a few metres; a laptop that only knows its internet connection can be kilometres out.
const ROUGHEST_LOCATION_M = 1000;

// What the field is doing. Problems are shown in red under the field; everything else is only
// read out to screen readers, so nothing is written under the field while things go well.
type Status =
  | { kind: "idle" | "filled" | "locating" | "located" }
  | { kind: "searching"; pinCode: string }
  | { kind: "results"; count: number }
  | { kind: "problem"; message: string };

const problem = (message: string): Status => ({ kind: "problem", message });

function announcement(status: Status) {
  switch (status.kind) {
    case "idle":
      return "";
    case "searching":
      return `Finding post offices in ${status.pinCode}…`;
    case "results":
      return `${status.count} ${status.count === 1 ? "area" : "areas"} found. Pick yours from the list.`;
    case "filled":
      return "Area, city and state filled in. Now add your flat, house number and street.";
    case "locating":
      return "Finding your location…";
    case "located":
      return "PIN code, area, city and state filled in from your location. Now add your flat, house number and street.";
    case "problem":
      return status.message;
  }
}

// Always a fresh position: an older one may be from somewhere else, or as rough as last time
function currentPosition() {
  return new Promise<GeolocationPosition>((resolve, reject) =>
    navigator.geolocation.getCurrentPosition(resolve, reject, { enableHighAccuracy: true, timeout: 20_000, maximumAge: 0 }),
  );
}

function locationProblem(error: unknown) {
  const code = (error as GeolocationPositionError | null)?.code;
  if (code === 1) return "Location access is blocked. Allow it for this site in your browser settings, or type your PIN code.";
  if (code === 3) return "Finding your location took too long. Try again, or type your PIN code.";
  return "We couldn't find your location. Turn on location on your device, or type your PIN code.";
}

const placeOf = (office: PostOffice) => [office.city, office.state].filter(Boolean).join(", ");

// The address form's PIN code field. Once all 6 digits are typed it lists the post offices in
// that PIN code, from India Post; picking one fills in the area, city and state. A combobox:
// arrow keys move through the list, Enter picks, Escape closes it. Beside it, "Use current
// location" (when Google is set up) fills in the PIN code too, from where the customer is.
export default function PinCodeField({ value, error, locationSearch, onChange, onFill }: {
  value: string;
  // The form's own message for this field, such as a PIN code the server turned down
  error?: string;
  locationSearch: boolean;
  onChange: (pinCode: string) => void;
  onFill: (address: FilledAddress, from: FilledFrom) => void;
}) {
  const listId = useId();
  const [offices, setOffices] = useState<PostOffice[]>([]);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [status, setStatus] = useState<Status>({ kind: "idle" });
  const request = useRef<AbortController>(null);
  // Counts the customer's actions, so a location that arrives after they typed or picked is dropped
  const attempt = useRef(0);
  // Lists already found, so going back to a PIN code doesn't ask again
  const found = useRef(new Map<string, PostOffice[]>());
  const showList = open && offices.length > 0;
  const locating = status.kind === "locating";
  const message = error || (status.kind === "problem" ? status.message : "");

  useEffect(() => () => request.current?.abort(), []);

  // Long lists scroll: keeps the highlighted area in view
  useEffect(() => {
    if (showList && active >= 0) document.getElementById(`${listId}-${active}`)?.scrollIntoView({ block: "nearest" });
  }, [active, listId, showList]);

  // Stops whatever was on its way, and starts a new request
  function restart() {
    request.current?.abort();
    request.current = new AbortController();
    return request.current.signal;
  }

  function showOffices(list: PostOffice[]) {
    setOffices(list);
    setOpen(true);
    setStatus(
      list.length
        ? { kind: "results", count: list.length }
        : problem("We couldn't find this PIN code. Check it, or fill in the area, city and state yourself."),
    );
  }

  async function search(pinCode: string) {
    setActive(-1);
    const signal = restart();
    setOffices([]);
    setOpen(false);
    if (!PIN_CODE.test(pinCode)) {
      setStatus({ kind: "idle" });
      return;
    }
    const earlier = found.current.get(pinCode);
    if (earlier) {
      showOffices(earlier);
      return;
    }
    setStatus({ kind: "searching", pinCode });
    const { status, data, aborted } = await sendJson<{ offices: PostOffice[] }>("/api/pin-codes", "POST", { pinCode }, signal);
    if (aborted) return;
    if (status === 200 && Array.isArray(data.offices)) {
      found.current.set(pinCode, data.offices);
      showOffices(data.offices);
      return;
    }
    setStatus(problem(data.error ?? GENERIC_ERROR));
  }

  function change(typed: string) {
    const pinCode = typed.replace(/\D/g, "").slice(0, 6);
    if (pinCode === value) return;
    attempt.current++;
    onChange(pinCode);
    void search(pinCode);
  }

  function pick(office: PostOffice) {
    attempt.current++;
    setOpen(false);
    setActive(-1);
    onFill({ line2: office.area, city: office.city, state: office.state }, "india-post");
    setStatus({ kind: "filled" });
  }

  // Asks the browser where the customer is (it asks them first), then the server for the
  // PIN code, area, city and state there
  async function locate() {
    const mine = ++attempt.current;
    restart();
    setOpen(false);
    setActive(-1);
    if (!window.isSecureContext || !("geolocation" in navigator)) {
      setStatus(
        problem(
          window.isSecureContext
            ? "Your browser can't share your location. Type your PIN code instead."
            : "Your browser only shares your location on secure (https) pages. Type your PIN code instead.",
        ),
      );
      return;
    }
    setStatus({ kind: "locating" });
    let position: GeolocationPosition;
    try {
      position = await currentPosition();
    } catch (failure) {
      if (mine === attempt.current) setStatus(problem(locationProblem(failure)));
      return;
    }
    if (mine !== attempt.current) return;
    const { latitude, longitude, accuracy } = position.coords;
    if (accuracy > ROUGHEST_LOCATION_M) {
      const km = (accuracy / 1000).toFixed(accuracy < 10_000 ? 1 : 0);
      setStatus(problem(`Your device only knows roughly where you are (within about ${km} km), which isn't enough to tell your PIN code. Type your PIN code instead.`));
      return;
    }
    const signal = restart();
    const { status, data, aborted } = await sendJson<{ address: LocationAddress }>(
      "/api/places/location",
      "POST",
      { latitude, longitude },
      signal,
    );
    if (aborted || mine !== attempt.current) return;
    if (status === 200 && data.address) {
      // The list belonged to the PIN code before
      setOffices([]);
      onFill(data.address, "google");
      setStatus({ kind: "located" });
      return;
    }
    setStatus(problem(data.error ?? GENERIC_ERROR));
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    const count = offices.length;
    if ((event.key === "ArrowDown" || event.key === "ArrowUp") && count > 0) {
      event.preventDefault();
      const down = event.key === "ArrowDown";
      setOpen(true);
      setActive((current) => (current < 0 ? (down ? 0 : count - 1) : (current + (down ? 1 : -1) + count) % count));
    } else if (event.key === "Enter" && showList) {
      // Picks the highlighted area, or the first, instead of sending the form
      event.preventDefault();
      pick(offices[Math.max(active, 0)]);
    } else if (event.key === "Escape" && showList) {
      // Closes the list rather than the whole address window
      event.preventDefault();
      setOpen(false);
      setActive(-1);
    }
  }

  return (
    <div className="sm:col-span-2">
      <label className={labelClass} htmlFor="address-pincode">
        PIN code
      </label>
      <div className={`grid gap-x-3 ${locationSearch ? "grid-cols-[minmax(0,1fr)_auto]" : "grid-cols-1"}`}>
        <div className="relative">
          <input
            id="address-pincode"
            type="text"
            role="combobox"
            aria-autocomplete="list"
            aria-expanded={showList}
            aria-controls={showList ? listId : undefined}
            aria-activedescendant={showList && active >= 0 ? `${listId}-${active}` : undefined}
            aria-invalid={Boolean(error)}
            aria-describedby={message ? "address-pincode-error" : undefined}
            // No saved addresses from the browser: they would cover the list of areas. Chrome ignores
            // "off" on fields it takes for part of an address, but suggests nothing for a value it
            // doesn't know.
            autoComplete="pin-code-lookup"
            inputMode="numeric"
            // No maxLength: it would cut "560 038" short before the space is taken out
            placeholder="560001"
            className={inputClass}
            value={value}
            onChange={(event) => change(event.target.value)}
            onKeyDown={onKeyDown}
            onFocus={() => setOpen(true)}
            onBlur={() => setOpen(false)}
          />
          {status.kind === "searching" && (
            <LoaderCircle
              className="pointer-events-none absolute top-1/2 right-4 mt-0.75 size-5 -translate-y-1/2 animate-spin text-muted-foreground"
              aria-hidden="true"
            />
          )}
        </div>

        {locationSearch && (
          <button
            type="button"
            className="mt-1.5 flex h-12 max-w-36 cursor-pointer items-center gap-2 rounded-xl border border-primary/50 px-3 text-left text-sm leading-tight font-bold text-brand hover:bg-primary/5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-60 sm:max-w-none sm:px-4"
            aria-describedby="address-location-warning"
            disabled={locating}
            onClick={() => void locate()}
          >
            {locating ? (
              <LoaderCircle className="size-5 shrink-0 animate-spin" aria-hidden="true" />
            ) : (
              <LocateFixed className="size-5 shrink-0" aria-hidden="true" />
            )}
            {locating ? "Locating…" : "Use current location"}
          </button>
        )}

        {showList && (
          <div className={`mt-2 overflow-hidden rounded-xl border bg-background ${locationSearch ? "col-span-2" : ""}`}>
            <ul role="listbox" id={listId} aria-label={`Areas in ${value}`} className="max-h-80 overflow-y-auto overscroll-contain">
              {offices.map((office, index) => (
                <li
                  key={`${office.area}-${index}`}
                  id={`${listId}-${index}`}
                  role="option"
                  aria-selected={index === active}
                  className={`flex cursor-pointer items-start gap-3 border-b px-4 py-3 last:border-b-0 ${index === active ? "bg-primary/10" : ""}`}
                  // Keeps focus in the PIN code field, so the list doesn't close before the click lands
                  onMouseDown={(event) => event.preventDefault()}
                  onMouseMove={() => setActive(index)}
                  onClick={() => pick(office)}
                >
                  <MapPin className="mt-0.5 size-5 shrink-0 text-brand" aria-hidden="true" />
                  <span className="min-w-0 wrap-break-word">
                    <span className="block font-bold">{office.area}</span>
                    {placeOf(office) && <span className="block text-sm text-muted-foreground">{placeOf(office)}</span>}
                  </span>
                </li>
              ))}
            </ul>
            {/* India Post's list is under the Government Open Data License, which asks for credit */}
            <p className="border-t px-4 py-2 text-right text-xs text-muted-foreground">PIN code data: India Post</p>
          </div>
        )}

        {locationSearch && (
          // Under the button only: as wide as the button, and nothing under the PIN code
          <p
            id="address-location-warning"
            className="col-start-2 mt-1.5 flex w-0 min-w-full gap-1 text-xs leading-snug text-muted-foreground"
          >
            <TriangleAlert className="mt-px size-3.5 shrink-0 text-destructive" aria-hidden="true" />
            <span>Use this only when you&apos;re at the delivery address.</span>
          </p>
        )}
      </div>

      {message && (
        <p id="address-pincode-error" className={fieldErrorClass}>
          {message}
        </p>
      )}
      <p id="address-pincode-status" className="sr-only" aria-live="polite">
        {announcement(status)}
      </p>
    </div>
  );
}
