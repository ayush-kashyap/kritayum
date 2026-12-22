"use client";

import { Lock, MapPin, Pencil, Plus, Star, Trash, X } from "lucide-react";
import { Roboto } from "next/font/google";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent, type InputHTMLAttributes } from "react";
import PhoneInput, { phoneForInput } from "@/app/components/forms/phone-input";
import {
  fieldErrorClass,
  hintClass,
  inputClass,
  labelClass,
  primaryButtonClass,
  secondaryButtonClass,
} from "@/app/components/forms/styles";
import Select from "@/app/components/forms/select";
import SubmitButton from "@/app/components/forms/submit-button";
import { GENERIC_ERROR, sendJson } from "@/app/lib/api-client";
import { INDIAN_STATES, MAX_ADDRESSES } from "@/app/lib/indian-states";
import { PageHeading, formatPhone } from "../account-ui";
import type { Account } from "../load-account";
import PinCodeField, { type FilledAddress, type FilledFrom } from "./pin-code-field";

type Address = Account["addresses"][number];
type Values = {
  fullName: string;
  phone: string;
  line1: string;
  line2: string;
  landmark: string;
  city: string;
  state: string;
  pincode: string;
  isDefault: boolean;
};
type TextField = Exclude<keyof Values, "isDefault">;
type PlaceField = "line2" | "city" | "state";
const PLACE_FIELDS: PlaceField[] = ["line2", "city", "state"];
// What can't be changed after a fill: the city and state belong to the PIN code. The area always
// stays open, since a post office's or Google's name for it isn't always what people call it.
const LOCKED_FIELDS: PlaceField[] = ["city", "state"];

// Google asks for its "Google Maps" credit to be set in Roboto
const roboto = Roboto({ weight: "400", subsets: ["latin"], preload: false });
type Editing = { address: Address | null } | null;

const LOCKED_TITLE = "Filled in for your PIN code. Change the PIN code to change this.";

// By the label of a field filled in for the PIN code, which can't be typed in
function LockedMark() {
  return (
    <>
      <Lock className="ml-1.5 inline size-3.5 align-[-1px] text-muted-foreground" aria-hidden="true" />
      <span className="sr-only"> (filled in for your PIN code; change the PIN code to change this)</span>
    </>
  );
}

const actionClass =
  "inline-flex cursor-pointer items-center gap-1.5 font-bold text-brand hover:underline underline-offset-4 disabled:cursor-not-allowed disabled:opacity-60";

// Default address first, the rest in the order they were added
function sorted(addresses: Address[]) {
  return [...addresses].sort((a, b) => Number(b.isDefault) - Number(a.isDefault));
}

export default function AddressBook({ title, description, initialAddresses, name, phone, locationSearch }: {
  title: string;
  description: string;
  initialAddresses: Address[];
  // New addresses start with the customer's own name and number filled in
  name: string;
  phone: string | null;
  // Whether Google is set up for "Use current location"
  locationSearch: boolean;
}) {
  const [addresses, setAddresses] = useState(initialAddresses);
  // A fresh list from the server, such as after a new default is picked in the header, replaces it
  const [shownInitial, setShownInitial] = useState(initialAddresses);
  if (initialAddresses !== shownInitial) {
    setShownInitial(initialAddresses);
    setAddresses(initialAddresses);
  }
  const [editing, setEditing] = useState<Editing>(null);
  const [removing, setRemoving] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [message, setMessage] = useState<{ error: boolean; text: string } | null>(null);
  const full = addresses.length >= MAX_ADDRESSES;
  const router = useRouter();
  const pathname = usePathname();

  // The header's "Add address" link comes here with ?add=1, which opens the window for a new address
  const addRequested = useSearchParams().get("add") === "1";
  const [addWasRequested, setAddWasRequested] = useState(false);
  if (addRequested !== addWasRequested) {
    setAddWasRequested(addRequested);
    if (addRequested && !full) {
      setMessage(null);
      setEditing({ address: null });
    }
  }
  useEffect(() => {
    // Taken off the page address, so reloading the page doesn't open the window again
    if (addRequested) window.history.replaceState(null, "", pathname);
  }, [addRequested, pathname]);

  // The new list, and the header's "Delivering to" brought up to date with it
  function showAddresses(next: Address[]) {
    setAddresses(next);
    router.refresh();
  }

  async function change(id: string, method: "PATCH" | "DELETE", body: object, done: string) {
    setBusyId(id);
    setMessage(null);
    const { status, data } = await sendJson<{ addresses: Address[] }>(`/api/account/addresses/${id}`, method, body);
    setBusyId(null);
    setRemoving(null);
    if (status === 200 && data.addresses) {
      showAddresses(data.addresses);
      setMessage({ error: false, text: done });
      return;
    }
    setMessage({ error: true, text: data.error ?? GENERIC_ERROR });
  }

  const addButton = (
    <button
      type="button"
      className={primaryButtonClass}
      disabled={full}
      onClick={() => {
        setMessage(null);
        setEditing({ address: null });
      }}
    >
      <Plus className="size-5" aria-hidden="true" />
      Add address
    </button>
  );

  return (
    <>
      <PageHeading title={title} description={description} action={addresses.length > 0 ? addButton : undefined} />

      <div aria-live="polite" className="mt-6 empty:hidden">
        {message && (
          <p className={`rounded-xl px-4 py-3 text-sm ${message.error ? "bg-destructive/10 text-destructive" : "bg-primary/10"}`}>
            {message.text}
          </p>
        )}
      </div>
      {full && (
        <p className={`${hintClass} mt-4`}>
          You&apos;ve saved {MAX_ADDRESSES} addresses, the most you can keep. Remove one to add another.
        </p>
      )}

      {addresses.length === 0 ? (
        <div className="mt-8 flex flex-col items-center rounded-2xl border border-dashed border-primary/40 px-6 py-14 text-center">
          <span className="flex size-14 items-center justify-center rounded-full bg-primary/10 text-brand">
            <MapPin className="size-6" aria-hidden="true" />
          </span>
          <h2 className="mt-4 text-xl font-bold text-brand">No addresses saved yet</h2>
          <p className="mt-1 max-w-sm text-muted-foreground">
            Add an address now and it&apos;ll be ready when you order.
          </p>
          <div className="mt-6">{addButton}</div>
        </div>
      ) : (
        <ul aria-label="Saved addresses" className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-2">
          {sorted(addresses).map((address) => {
            const busy = busyId === address.id;
            return (
              <li
                key={address.id}
                className={`flex flex-col rounded-2xl border bg-card p-5 sm:p-6 ${address.isDefault ? "border-primary" : ""}`}
              >
                <div className="flex items-start justify-between gap-3">
                  <p className="min-w-0 text-lg font-bold wrap-break-word">{address.fullName}</p>
                  {address.isDefault && (
                    <span className="shrink-0 rounded-full bg-primary px-2.5 py-0.5 text-xs font-bold text-primary-foreground">
                      Default
                    </span>
                  )}
                </div>
                <address className="mt-2 leading-relaxed wrap-break-word text-foreground/80 not-italic">
                  {address.line1}
                  {address.line2 && (
                    <>
                      <br />
                      {address.line2}
                    </>
                  )}
                  <br />
                  {address.city}, {address.state} {address.pincode}
                  {address.landmark && (
                    <>
                      <br />
                      Landmark: {address.landmark}
                    </>
                  )}
                </address>
                <p className="mt-2 text-sm text-muted-foreground">Phone: {formatPhone(address.phone)}</p>

                <div className="mt-auto pt-5">
                  {removing === address.id ? (
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl bg-destructive/5 px-3 py-2.5 text-sm">
                      <span className="font-bold">Remove this address?</span>
                      <button
                        type="button"
                        className={`${actionClass} text-destructive`}
                        disabled={busy}
                        onClick={() => void change(address.id, "DELETE", {}, "Address removed.")}
                      >
                        {busy ? "Removing…" : "Remove"}
                      </button>
                      <button type="button" className={actionClass} disabled={busy} onClick={() => setRemoving(null)}>
                        Keep it
                      </button>
                    </div>
                  ) : (
                    <div className="flex flex-wrap gap-x-5 gap-y-2 text-sm">
                      <button
                        type="button"
                        className={actionClass}
                        disabled={busy}
                        aria-label={`Edit the address for ${address.fullName}, ${address.city}`}
                        onClick={() => {
                          setMessage(null);
                          setEditing({ address });
                        }}
                      >
                        <Pencil className="size-4" aria-hidden="true" />
                        Edit
                      </button>
                      <button
                        type="button"
                        className={actionClass}
                        disabled={busy}
                        aria-label={`Remove the address for ${address.fullName}, ${address.city}`}
                        onClick={() => setRemoving(address.id)}
                      >
                        <Trash className="size-4" aria-hidden="true" />
                        Remove
                      </button>
                      {!address.isDefault && (
                        <button
                          type="button"
                          className={actionClass}
                          disabled={busy}
                          onClick={() =>
                            void change(address.id, "PATCH", { isDefault: true }, `${address.city} is now your default address.`)
                          }
                        >
                          <Star className="size-4" aria-hidden="true" />
                          {busy ? "Saving…" : "Set as default"}
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {editing && (
        <AddressDialog
          address={editing.address}
          isFirst={addresses.length === 0}
          prefill={{ name, phone }}
          locationSearch={locationSearch}
          onClose={() => setEditing(null)}
          onSaved={(next) => {
            showAddresses(next);
            setMessage({ error: false, text: editing.address ? "Address updated." : "Address added." });
            setEditing(null);
          }}
        />
      )}
    </>
  );
}

function valuesFor(address: Address | null, isFirst: boolean, prefill: { name: string; phone: string | null }): Values {
  if (address) {
    return {
      fullName: address.fullName,
      phone: phoneForInput(address.phone),
      line1: address.line1,
      line2: address.line2 ?? "",
      landmark: address.landmark ?? "",
      city: address.city,
      state: address.state,
      pincode: address.pincode,
      isDefault: address.isDefault,
    };
  }
  return {
    fullName: prefill.name,
    phone: phoneForInput(prefill.phone),
    line1: "",
    line2: "",
    landmark: "",
    city: "",
    state: "",
    pincode: "",
    isDefault: isFirst,
  };
}

// Adds or edits an address in a window over the page. A native <dialog>, so focus stays
// inside it and Escape closes it. Checkout uses it too, to add an address without leaving.
export function AddressDialog({ address, isFirst, prefill, locationSearch, onClose, onSaved }: {
  address: Address | null;
  isFirst: boolean;
  prefill: { name: string; phone: string | null };
  locationSearch: boolean;
  onClose: () => void;
  onSaved: (addresses: Address[]) => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [values, setValues] = useState(() => valuesFor(address, isFirst, prefill));
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<TextField, string>>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // Fields filled in for the PIN code (by picking a post office, or by location) and not typed
  // over since, and those of them that can't be typed in. Changing the PIN code clears them.
  const [filled, setFilled] = useState<ReadonlySet<TextField>>(() => new Set());
  const [locked, setLocked] = useState<ReadonlySet<TextField>>(() => new Set());
  const [filledFrom, setFilledFrom] = useState<FilledFrom | null>(null);
  // The default can be moved to another address, but not taken away from this one
  const defaultLocked = isFirst || Boolean(address?.isDefault);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
    // Focused here because React's autoFocus runs before the window opens
    document.getElementById("address-fullName")?.focus();
  }, []);

  function update<F extends keyof Values>(field: F, value: Values[F]) {
    setValues((current) => ({ ...current, [field]: value }));
    if (field === "isDefault") return;
    setFieldErrors((errors) => ({ ...errors, [field]: undefined }));
    // Typed over: the customer's now, and stays when the PIN code changes
    setFilled((fields) => (fields.has(field) ? new Set([...fields].filter((f) => f !== field)) : fields));
  }

  // What was filled in belongs to the old PIN code, so it goes with it
  function changePinCode(pinCode: string) {
    update("pincode", pinCode);
    if (filled.size === 0) return;
    setValues((current) => ({ ...current, ...Object.fromEntries([...filled].map((field) => [field, ""])) }));
    setFilled(new Set());
    setLocked(new Set());
    setFilledFrom(null);
  }

  // Fills in the area, city and state of the post office picked in the PIN code search, or of the
  // customer's location (which brings the PIN code too), and locks the city and state. The flat,
  // house number and street are left to the customer. Anything an earlier fill put in that this
  // place doesn't have is cleared; what the customer typed in its place stays.
  function fillFromPlace(place: FilledAddress, from: FilledFrom) {
    const changes: Partial<Record<TextField, string>> = place.pincode ? { pincode: place.pincode } : {};
    const nextFilled = new Set(filled);
    const nextLocked = new Set<TextField>();
    for (const field of PLACE_FIELDS) {
      if (place[field]) {
        changes[field] = place[field];
        nextFilled.add(field);
        if (LOCKED_FIELDS.includes(field)) nextLocked.add(field);
      } else if (filled.has(field)) {
        changes[field] = "";
        nextFilled.delete(field);
      }
    }
    setValues((current) => ({ ...current, ...changes }));
    setFilled(nextFilled);
    setLocked(nextLocked);
    setFilledFrom(from);
    setFieldErrors((errors) => ({ ...errors, ...Object.fromEntries(Object.keys(changes).map((f) => [f, undefined])) }));
    // Next comes what the search can't know: the flat, house number and street
    requestAnimationFrame(() => document.getElementById("address-line1")?.focus());
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    setFieldErrors({});
    const { status, data } = address
      ? await sendJson<{ addresses: Address[] }>(`/api/account/addresses/${address.id}`, "PATCH", values)
      : await sendJson<{ addresses: Address[] }>("/api/account/addresses", "POST", values);
    setBusy(false);
    if ((status === 200 || status === 201) && data.addresses) {
      onSaved(data.addresses);
      return;
    }
    if (data.fields) setFieldErrors(data.fields);
    setError(data.fields && !data.fields.addresses ? "Check the highlighted details." : (data.error ?? GENERIC_ERROR));
  }

  // One labelled text field with its error message
  const field = (
    name: TextField,
    label: string,
    props: InputHTMLAttributes<HTMLInputElement> & { optional?: boolean; wide?: boolean } = {},
  ) => {
    const { optional, wide, ...inputProps } = props;
    const id = `address-${name}`;
    return (
      <div className={wide ? "sm:col-span-2" : undefined}>
        <label className={labelClass} htmlFor={id}>
          {label} {optional && <span className="font-normal text-muted-foreground">(optional)</span>}
          {locked.has(name) && <LockedMark />}
        </label>
        <input
          id={id}
          className={`${inputClass} disabled:cursor-not-allowed`}
          disabled={locked.has(name)}
          title={locked.has(name) ? LOCKED_TITLE : undefined}
          value={values[name]}
          aria-invalid={Boolean(fieldErrors[name])}
          aria-describedby={fieldErrors[name] ? `${id}-error` : undefined}
          onChange={(event) => update(name, event.target.value)}
          {...inputProps}
        />
        {fieldErrors[name] && (
          <p id={`${id}-error`} className={fieldErrorClass}>
            {fieldErrors[name]}
          </p>
        )}
      </div>
    );
  };

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="address-dialog-title"
      onClose={onClose}
      className="m-auto max-h-[calc(100dvh-1.5rem)] w-[calc(100%-1.5rem)] max-w-2xl overflow-y-auto overscroll-contain rounded-2xl border bg-background p-0 text-foreground shadow-xl backdrop:bg-black/50"
    >
      <form onSubmit={onSubmit} noValidate>
        <div className="sticky top-0 z-10 flex items-center justify-between gap-4 border-b bg-background px-5 py-4 sm:px-7">
          <h2 id="address-dialog-title" className="text-xl font-bold text-brand">
            {address ? "Edit address" : "Add a new address"}
          </h2>
          <button
            type="button"
            className="-mr-2 flex cursor-pointer rounded-full p-2 hover:bg-primary/5"
            aria-label="Close"
            onClick={() => dialogRef.current?.close()}
          >
            <X aria-hidden="true" />
          </button>
        </div>

        <div className="grid grid-cols-1 gap-5 px-5 py-6 sm:grid-cols-2 sm:px-7">
          {/* With the PIN code search, the PIN code gets a full row for its list of areas */}
          {field("fullName", "Full name", { autoComplete: "name", maxLength: 100 })}

          <div>
            <label className={labelClass} htmlFor="address-phone">
              Mobile number
            </label>
            <PhoneInput
              id="address-phone"
              value={values.phone}
              invalid={Boolean(fieldErrors.phone)}
              describedBy={fieldErrors.phone ? "address-phone-error" : "address-phone-hint"}
              onChange={(value) => update("phone", value)}
            />
            {fieldErrors.phone ? (
              <p id="address-phone-error" className={fieldErrorClass}>
                {fieldErrors.phone}
              </p>
            ) : (
              <p id="address-phone-hint" className={hintClass}>
                For the delivery partner to call
              </p>
            )}
          </div>

          <PinCodeField
            value={values.pincode}
            error={fieldErrors.pincode}
            locationSearch={locationSearch}
            onChange={changePinCode}
            onFill={fillFromPlace}
          />
          {field("line1", "Flat, house no., building, street", {
            autoComplete: "address-line1",
            maxLength: 200,
            wide: true,
          })}
          {field("line2", "Area, colony or locality", {
            autoComplete: "address-line2",
            maxLength: 200,
            wide: true,
            optional: true,
          })}
          {field("landmark", "Landmark", { maxLength: 100, optional: true, placeholder: "Near the City Mall" })}
          {field("city", "City or town", { autoComplete: "address-level2", maxLength: 100 })}

          <div className="sm:col-span-2">
            <label className={labelClass} htmlFor="address-state">
              State
              {locked.has("state") && <LockedMark />}
            </label>
            <Select
              id="address-state"
              disabled={locked.has("state")}
              title={locked.has("state") ? LOCKED_TITLE : undefined}
              autoComplete="address-level1"
              value={values.state}
              aria-invalid={Boolean(fieldErrors.state)}
              aria-describedby={fieldErrors.state ? "address-state-error" : undefined}
              onChange={(event) => update("state", event.target.value)}
            >
              <option value="" disabled>
                Choose a state
              </option>
              {INDIAN_STATES.map((state) => (
                <option key={state} value={state}>
                  {state}
                </option>
              ))}
            </Select>
            {fieldErrors.state && (
              <p id="address-state-error" className={fieldErrorClass}>
                {fieldErrors.state}
              </p>
            )}
            {/* Google's terms ask for credit wherever its addresses are shown without its map */}
            {filledFrom === "google" && (
              <p className="mt-1.5 text-right">
                <span translate="no" className={`${roboto.className} text-xs text-[#5E5E5E] dark:text-white`}>
                  Google Maps
                </span>
              </p>
            )}
          </div>

          <label className="flex cursor-pointer items-start gap-3 sm:col-span-2 has-disabled:cursor-default">
            <input
              type="checkbox"
              className="mt-1 size-5 shrink-0 cursor-pointer accent-primary disabled:cursor-default"
              checked={values.isDefault}
              disabled={defaultLocked}
              onChange={(event) => update("isDefault", event.target.checked)}
            />
            <span>
              Make this my default address
              {defaultLocked && (
                <span className="block text-sm text-muted-foreground">
                  {isFirst ? "Your first address is your default." : "This is your default address."}
                </span>
              )}
            </span>
          </label>
        </div>

        <div className="sticky bottom-0 flex flex-wrap items-center justify-end gap-3 border-t bg-background px-5 py-4 sm:px-7">
          {error && (
            <p role="alert" className="mr-auto text-sm text-destructive">
              {error}
            </p>
          )}
          <button type="button" className={secondaryButtonClass} disabled={busy} onClick={() => dialogRef.current?.close()}>
            Cancel
          </button>
          <SubmitButton busy={busy} busyLabel="Saving…" className={primaryButtonClass}>
            {address ? "Save address" : "Add address"}
          </SubmitButton>
        </div>
      </form>
    </dialog>
  );
}
