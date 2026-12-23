"use client";

import Image from "next/image";
import { useRouter } from "next/navigation";
import { CalendarRange, Eye, Percent, Plus, Shirt, Target, TicketPercent, Users, X } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Section } from "@/app/(shop)/account/account-ui";
import DateInput from "@/app/components/forms/date-input";
import { fieldErrorClass, hintClass, inputClass, labelClass, primaryButtonClass, secondaryButtonClass } from "@/app/components/forms/styles";
import SubmitButton from "@/app/components/forms/submit-button";
import { GENERIC_ERROR, sendJson } from "@/app/lib/api-client";
import { formatRupees } from "@/app/lib/cart-rules";
import { categoryLabel, type MenuCategory } from "@/app/lib/category-tree";
import {
  CODE_LENGTH,
  COUPON_KIND_NAMES,
  COUPON_LIMITS,
  couponTerms,
  describeCoupon,
  endOfIndianDay,
  indianDay,
  normalizeCode,
  startOfIndianDay,
  type AdminCoupon,
  type CouponKind,
  type CouponRules,
  type CouponScope,
  type ProductChoice,
} from "@/app/lib/coupon-rules";

// Numbers as typed: digits only, empty when not filled in. Dates as YYYY-MM-DD, empty when none.
type Values = {
  code: string;
  description: string;
  kind: CouponKind;
  percent: string;
  amount: string;
  buyQuantity: string;
  getQuantity: string;
  getPercent: string;
  maxDiscount: string;
  minSpend: string;
  scope: CouponScope;
  categories: string[];
  products: ProductChoice[];
  excludeSaleItems: boolean;
  firstOrderOnly: boolean;
  startsAt: string;
  endsAt: string;
  maxUses: string;
  perCustomer: string;
  listed: boolean;
  active: boolean;
};

// In the order they appear, so the first one with a problem gets focus
const FIELDS = [
  "code",
  "description",
  "kind",
  "percent",
  "amount",
  "buyQuantity",
  "getQuantity",
  "getPercent",
  "maxDiscount",
  "scope",
  "categories",
  "products",
  "excludeSaleItems",
  "minSpend",
  "firstOrderOnly",
  "startsAt",
  "endsAt",
  "maxUses",
  "perCustomer",
  "active",
  "listed",
] as const;
type Field = (typeof FIELDS)[number];

const text = (value: number | null) => (value === null ? "" : String(value));

function valuesFrom(coupon: AdminCoupon | undefined, products: ProductChoice[]): Values {
  if (!coupon) {
    return {
      code: "",
      description: "",
      kind: "percent",
      percent: "",
      amount: "",
      buyQuantity: "1",
      getQuantity: "1",
      getPercent: "100",
      maxDiscount: "",
      minSpend: "",
      scope: "all",
      categories: [],
      products: [],
      excludeSaleItems: false,
      firstOrderOnly: false,
      startsAt: "",
      endsAt: "",
      maxUses: "",
      perCustomer: "1",
      listed: false,
      active: true,
    };
  }
  return {
    code: coupon.code,
    description: coupon.description,
    kind: coupon.kind,
    percent: text(coupon.percent),
    amount: text(coupon.amount),
    buyQuantity: text(coupon.buyQuantity ?? 1),
    getQuantity: text(coupon.getQuantity ?? 1),
    getPercent: text(coupon.getPercent ?? 100),
    maxDiscount: text(coupon.maxDiscount),
    minSpend: text(coupon.minSpend),
    scope: coupon.scope,
    categories: coupon.categories,
    products,
    excludeSaleItems: coupon.excludeSaleItems,
    firstOrderOnly: coupon.firstOrderOnly,
    startsAt: coupon.startsAt ? indianDay(coupon.startsAt) : "",
    endsAt: coupon.endsAt ? indianDay(coupon.endsAt) : "",
    maxUses: text(coupon.maxUses),
    perCustomer: text(coupon.perCustomer),
    listed: coupon.listed,
    active: coupon.active,
  };
}

const sameValues = (a: Values, b: Values) =>
  JSON.stringify({ ...a, products: a.products.map((product) => product.id) }) ===
  JSON.stringify({ ...b, products: b.products.map((product) => product.id) });

const number = (value: string) => (value === "" ? null : Number(value));

// The rules the values make, for the preview
function rulesFrom(values: Values): CouponRules {
  const percentLike = values.kind === "percent" || values.kind === "buy-get";
  return {
    kind: values.kind,
    percent: values.kind === "percent" ? number(values.percent) : null,
    amount: values.kind === "fixed" ? number(values.amount) : null,
    buyQuantity: values.kind === "buy-get" ? number(values.buyQuantity) : null,
    getQuantity: values.kind === "buy-get" ? number(values.getQuantity) : null,
    getPercent: values.kind === "buy-get" ? number(values.getPercent) : null,
    maxDiscount: percentLike ? number(values.maxDiscount) : null,
    minSpend: number(values.minSpend),
    scope: values.scope,
    categories: values.scope === "categories" ? values.categories : [],
    products: values.scope === "products" ? values.products.map((product) => product.id) : [],
    excludeSaleItems: values.excludeSaleItems,
    firstOrderOnly: values.firstOrderOnly,
    startsAt: values.startsAt ? startOfIndianDay(values.startsAt).toISOString() : null,
    endsAt: values.endsAt ? endOfIndianDay(values.endsAt).toISOString() : null,
    maxUses: number(values.maxUses),
    perCustomer: number(values.perCustomer),
  };
}

// What the API takes
function bodyFrom(values: Values) {
  const rules = rulesFrom(values);
  return {
    ...rules,
    code: values.code,
    description: values.description.trim() || null,
    products: values.products.map((product) => product.id),
    startsAt: values.startsAt || null,
    endsAt: values.endsAt || null,
    listed: values.listed,
    active: values.active,
  };
}

// Letters and digits that can't be mistaken for each other, like O and 0
const CODE_LETTERS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

function randomCode() {
  const picks = crypto.getRandomValues(new Uint32Array(8));
  return Array.from(picks, (pick) => CODE_LETTERS[pick % CODE_LETTERS.length]).join("");
}

// Every category in the menu, with how deep it is, for the list of checkboxes
function flatten(tree: MenuCategory[], depth = 0): { category: MenuCategory; depth: number }[] {
  return tree.flatMap((category) => [{ category, depth }, ...flatten(category.children, depth + 1)]);
}

const KIND_HINTS: Record<CouponKind, string> = {
  percent: "Like 20% off the items, with a cap if you like.",
  fixed: "Like ₹200 off the items.",
  "buy-get": "Like buy 1 get 1 free, or buy 2 get 1 at 50% off.",
  "free-shipping": "Takes the shipping fees off.",
};

const SCOPE_NAMES: Record<CouponScope, string> = {
  all: "All products",
  categories: "Some categories",
  products: "Chosen products",
};

const choiceClass =
  "flex cursor-pointer items-start gap-3 rounded-xl border border-primary/30 p-4 hover:bg-primary/5 has-checked:border-primary has-checked:bg-primary/5 has-checked:ring-1 has-checked:ring-primary has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-ring";
const radioClass = "mt-1 size-4 shrink-0 accent-primary focus:outline-none";
const checkboxClass = "mt-0.5 size-5 shrink-0 cursor-pointer accent-primary";

// Searches the shop's products and adds them to the coupon
function ProductPicker({ chosen, invalid, describedBy, onChange }: {
  chosen: ProductChoice[];
  invalid: boolean;
  describedBy?: string;
  onChange: (products: ProductChoice[]) => void;
}) {
  const [search, setSearch] = useState("");
  const [results, setResults] = useState<ProductChoice[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    // Waits for a pause in typing before searching
    const timer = setTimeout(async () => {
      try {
        const response = await fetch(`/api/admin/products?q=${encodeURIComponent(search.trim())}`, { signal: controller.signal });
        const data = (await response.json().catch(() => ({}))) as { products?: ProductChoice[]; error?: string };
        if (response.ok && data.products) {
          setResults(data.products);
          setError(null);
        } else {
          setError(data.error ?? GENERIC_ERROR);
        }
      } catch {
        if (!controller.signal.aborted) setError("Couldn't search the products. Check your connection and try again.");
      }
    }, 300);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [search]);

  const chosenIds = new Set(chosen.map((product) => product.id));
  const thumb = (product: ProductChoice) => (
    <span className="relative block aspect-3/4 w-9 shrink-0 overflow-hidden rounded-md bg-primary/10">
      {product.image ? (
        <Image src={product.image} alt="" fill sizes="36px" className="object-cover" />
      ) : (
        <Shirt className="absolute inset-0 m-auto size-1/2 stroke-1 text-brand/40" aria-hidden="true" />
      )}
    </span>
  );
  const label = (product: ProductChoice) => (
    <span className="min-w-0 flex-1">
      <span className="block truncate font-bold">{product.name}</span>
      <span className="block truncate text-sm text-muted-foreground">
        {[product.colour, formatRupees(product.price), product.visible ? null : "Hidden"].filter(Boolean).join(" · ")}
      </span>
    </span>
  );

  return (
    <div className="mt-5 grid grid-cols-1 gap-5 md:grid-cols-2">
      <div>
        <label className={labelClass} htmlFor="coupon-products">
          Find products
        </label>
        <input
          id="coupon-products"
          type="search"
          className={inputClass}
          value={search}
          placeholder="Name, slug or colour"
          aria-invalid={invalid}
          aria-describedby={describedBy}
          onChange={(event) => setSearch(event.target.value)}
        />
        {error ? (
          <p role="alert" className={fieldErrorClass}>
            {error}
          </p>
        ) : results === null ? (
          <p className={hintClass}>Loading products…</p>
        ) : results.length === 0 ? (
          <p className={hintClass}>No products match.</p>
        ) : (
          <ul className="mt-3 max-h-80 divide-y overflow-y-auto rounded-xl border" aria-label="Products found">
            {results.map((product) => (
              <li key={product.id} className="flex items-center gap-3 px-3 py-2">
                {thumb(product)}
                {label(product)}
                {chosenIds.has(product.id) ? (
                  <span className="text-sm text-muted-foreground">Added</span>
                ) : (
                  <button
                    type="button"
                    className="flex cursor-pointer items-center gap-1 rounded-lg border border-primary/40 px-2.5 py-1 text-sm font-bold text-brand hover:bg-primary/5 disabled:cursor-not-allowed disabled:opacity-60"
                    disabled={chosen.length >= COUPON_LIMITS.products}
                    aria-label={`Add ${product.name}`}
                    onClick={() => onChange([...chosen, product])}
                  >
                    <Plus className="size-4" aria-hidden="true" />
                    Add
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
      <div>
        <p className={labelClass} id="coupon-products-chosen">
          Chosen ({chosen.length})
        </p>
        {chosen.length === 0 ? (
          <p className={hintClass}>None yet. Add the products the coupon is for.</p>
        ) : (
          <ul className="mt-3 max-h-80 divide-y overflow-y-auto rounded-xl border" aria-labelledby="coupon-products-chosen">
            {chosen.map((product) => (
              <li key={product.id} className="flex items-center gap-3 px-3 py-2">
                {thumb(product)}
                {label(product)}
                <button
                  type="button"
                  className="flex cursor-pointer rounded-full p-1.5 text-muted-foreground hover:bg-primary/5 hover:text-foreground"
                  aria-label={`Remove ${product.name}`}
                  onClick={() => onChange(chosen.filter((other) => other.id !== product.id))}
                >
                  <X className="size-4" aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

export default function CouponForm(props: { coupon?: AdminCoupon; products?: ProductChoice[]; categories: MenuCategory[] }) {
  // Next keeps a page that's been left alive but hidden, with whatever was typed in it. Once a coupon
  // is added, the form starts over as soon as it's out of sight, so "New coupon" opens empty next time.
  const [round, setRound] = useState(0);
  const added = useRef(false);
  useEffect(
    () => () => {
      if (!added.current) return;
      added.current = false;
      setRound((current) => current + 1);
    },
    [],
  );
  return (
    <CouponFields
      key={round}
      {...props}
      onAdded={() => {
        added.current = true;
      }}
    />
  );
}

function CouponFields({ coupon, products = [], categories, onAdded }: {
  coupon?: AdminCoupon;
  products?: ProductChoice[];
  categories: MenuCategory[];
  onAdded: () => void;
}) {
  const router = useRouter();
  const isNew = !coupon;
  const [saved, setSaved] = useState(() => valuesFrom(coupon, products));
  const [values, setValues] = useState(saved);
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<Field, string>>>({});
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const changed = !sameValues(values, saved);

  function update(patch: Partial<Values>, field: Field) {
    setValues((current) => ({ ...current, ...patch }));
    setFieldErrors((errors) => ({ ...errors, [field]: undefined }));
    setError(null);
    setNotice(null);
  }

  // Digits only, so the field never holds something that isn't a whole number
  const digits = (value: string, length: number) => value.replace(/\D/g, "").slice(0, length);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    setNotice(null);
    setFieldErrors({});
    const { status, data } = await sendJson<{ coupon: AdminCoupon }>(
      isNew ? "/api/admin/coupons" : `/api/admin/coupons/${coupon.id}`,
      isNew ? "POST" : "PATCH",
      bodyFrom(values),
    );
    if ((status === 201 || status === 200) && data.coupon) {
      if (isNew) {
        // Stays busy until the list opens; the form empties once it's out of sight
        onAdded();
        router.push("/v1/admin/coupons?added=1");
        return;
      }
      // The products it's for, as saved: none unless it's for chosen products
      const savedIds = new Set(data.coupon.products);
      const next = valuesFrom(data.coupon, values.products.filter((product) => savedIds.has(product.id)));
      setSaved(next);
      setValues(next);
      setNotice("Saved. It applies to carts from now on; orders already placed keep the coupon as it was.");
      setBusy(false);
      // Brings the page's heading and numbers up to date
      router.refresh();
      return;
    }
    setBusy(false);
    const fields = (data.fields ?? {}) as Partial<Record<Field, string>>;
    setFieldErrors(fields);
    setError(data.fields ? "Check the highlighted details." : (data.error ?? GENERIC_ERROR));
    const firstProblem = FIELDS.find((field) => fields[field]);
    if (firstProblem) document.getElementById(`coupon-${firstProblem}`)?.focus();
  }

  const describe = (field: Field, hintId?: string) =>
    [fieldErrors[field] ? `coupon-${field}-error` : null, hintId].filter(Boolean).join(" ") || undefined;
  const errorFor = (field: Field) =>
    fieldErrors[field] && (
      <p id={`coupon-${field}-error`} className={fieldErrorClass}>
        {fieldErrors[field]}
      </p>
    );

  // A text box for a whole number, with its label and hint
  const numberField = (field: Field & keyof Values, label: ReactNode, { hint, length = 6, prefix }: { hint?: string; length?: number; prefix?: string } = {}) => (
    <div>
      <label className={labelClass} htmlFor={`coupon-${field}`}>
        {label}
      </label>
      <div className="relative">
        {prefix && <span className="pointer-events-none absolute top-1/2 left-4 mt-0.75 -translate-y-1/2 text-muted-foreground">{prefix}</span>}
        <input
          id={`coupon-${field}`}
          inputMode="numeric"
          className={`${inputClass}${prefix ? " pl-8" : ""}`}
          value={values[field] as string}
          aria-invalid={Boolean(fieldErrors[field])}
          aria-describedby={describe(field, hint ? `coupon-${field}-hint` : undefined)}
          onChange={(event) => update({ [field]: digits(event.target.value, length) }, field)}
        />
      </div>
      {hint && (
        <p id={`coupon-${field}-hint`} className={hintClass}>
          {hint}
        </p>
      )}
      {errorFor(field)}
    </div>
  );

  const checkbox = (field: "excludeSaleItems" | "firstOrderOnly" | "active" | "listed", label: string, hint: string) => (
    <div className="flex items-start gap-3">
      <input
        id={`coupon-${field}`}
        type="checkbox"
        className={checkboxClass}
        checked={values[field]}
        aria-describedby={describe(field, `coupon-${field}-hint`)}
        onChange={(event) => update({ [field]: event.target.checked }, field)}
      />
      <div>
        <label htmlFor={`coupon-${field}`} className="cursor-pointer font-bold">
          {label}
        </label>
        <p id={`coupon-${field}-hint`} className={`${hintClass} mt-1`}>
          {hint}
        </p>
        {errorFor(field)}
      </div>
    </div>
  );

  const rules = rulesFrom(values);
  const allCategories = flatten(categories);
  const terms = couponTerms(rules, (path) => categoryLabel(categories, path));
  // The preview needs a whole offer to describe
  const describable =
    (values.kind === "percent" && values.percent !== "") ||
    (values.kind === "fixed" && values.amount !== "") ||
    (values.kind === "buy-get" && values.buyQuantity !== "" && values.getQuantity !== "" && values.getPercent !== "") ||
    values.kind === "free-shipping";

  return (
    <form onSubmit={onSubmit} noValidate className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start">
      <div className="space-y-6">
        <Section icon={TicketPercent} title="Code" headingId="coupon-code-heading">
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
            <div>
              <label className={labelClass} htmlFor="coupon-code">
                Code
              </label>
              <div className="flex gap-2">
                <input
                  id="coupon-code"
                  className={`${inputClass} font-mono tracking-wider uppercase`}
                  maxLength={CODE_LENGTH.max}
                  autoCapitalize="characters"
                  autoComplete="off"
                  spellCheck={false}
                  value={values.code}
                  aria-invalid={Boolean(fieldErrors.code)}
                  aria-describedby={describe("code", "coupon-code-hint")}
                  onChange={(event) => update({ code: normalizeCode(event.target.value).replace(/[^A-Z0-9-]/g, "") }, "code")}
                />
                <button type="button" className={`${secondaryButtonClass} mt-1.5 shrink-0 px-4`} onClick={() => update({ code: randomCode() }, "code")}>
                  Make one
                </button>
              </div>
              <p id="coupon-code-hint" className={hintClass}>
                What customers type, like KRITAYUMNEW. Letters and digits, {CODE_LENGTH.min} to {CODE_LENGTH.max} long; capitals or not
                makes no difference.
              </p>
              {errorFor("code")}
            </div>
            <div>
              <label className={labelClass} htmlFor="coupon-description">
                Description <span className="font-normal text-muted-foreground">(optional)</span>
              </label>
              <input
                id="coupon-description"
                className={inputClass}
                maxLength={COUPON_LIMITS.description}
                value={values.description}
                aria-invalid={Boolean(fieldErrors.description)}
                aria-describedby={describe("description", "coupon-description-hint")}
                onChange={(event) => update({ description: event.target.value }, "description")}
              />
              <p id="coupon-description-hint" className={hintClass}>
                Shown to customers under the code, like &ldquo;Welcome offer for new customers&rdquo;.
              </p>
              {errorFor("description")}
            </div>
          </div>
        </Section>

        <Section icon={Percent} title="Discount" headingId="coupon-kind-heading" description="What the coupon takes off.">
          <fieldset>
            <legend className="sr-only">Kind of discount</legend>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {(Object.keys(COUPON_KIND_NAMES) as CouponKind[]).map((kind, index) => (
                <label key={kind} className={choiceClass}>
                  <input
                    id={index === 0 ? "coupon-kind" : undefined}
                    type="radio"
                    name="coupon-kind"
                    className={radioClass}
                    checked={values.kind === kind}
                    aria-describedby={describe("kind")}
                    onChange={() => update({ kind }, "kind")}
                  />
                  <span>
                    <span className="block font-bold">{COUPON_KIND_NAMES[kind]}</span>
                    <span className="mt-0.5 block text-sm text-muted-foreground">{KIND_HINTS[kind]}</span>
                  </span>
                </label>
              ))}
            </div>
          </fieldset>
          {errorFor("kind")}

          {values.kind !== "free-shipping" && (
            <div className="mt-6 grid grid-cols-1 gap-5 sm:grid-cols-2">
              {values.kind === "percent" && (
                <>
                  {numberField("percent", "Percentage off", { length: 3, hint: "From 1 to 100. 100 makes the items free." })}
                  {numberField(
                    "maxDiscount",
                    <>
                      Most it takes off <span className="font-normal text-muted-foreground">(optional)</span>
                    </>,
                    { prefix: "₹", hint: "A cap, like ₹300 on 50% off. Leave empty for no cap." },
                  )}
                </>
              )}
              {values.kind === "fixed" &&
                numberField("amount", "Amount off", { prefix: "₹", hint: "Never more than the items cost, so the order can't go below the shipping fee." })}
              {values.kind === "buy-get" && (
                <>
                  {numberField("buyQuantity", "Customer buys", { length: 2, hint: "How many pieces they pay for in full." })}
                  {numberField("getQuantity", "Customer gets", { length: 2, hint: "How many more pieces come discounted." })}
                  {numberField("getPercent", "Off the pieces they get (%)", {
                    length: 3,
                    hint: "100 makes them free: buy 1 get 1 free. 50 is buy 1 get 1 at half price.",
                  })}
                  {numberField(
                    "maxDiscount",
                    <>
                      Most it takes off <span className="font-normal text-muted-foreground">(optional)</span>
                    </>,
                    { prefix: "₹", hint: "Leave empty for no cap." },
                  )}
                  <p className="text-sm text-muted-foreground sm:col-span-2">
                    The pieces are counted across every eligible item in the cart, and the lowest-priced ones are the ones discounted.
                    With 4 pieces, buy 1 get 1 makes the 2 cheapest free.
                  </p>
                </>
              )}
            </div>
          )}
          {values.kind === "free-shipping" && (
            <p className="mt-5 text-sm text-muted-foreground">
              Takes off the shipping fees of the products it&apos;s for. On a customer&apos;s first order shipping is already free, so it
              saves nothing there.
            </p>
          )}
        </Section>

        <Section icon={Target} title="Applies to" headingId="coupon-scope-heading" description="Which products the coupon is for.">
          <fieldset>
            <legend className="sr-only">Products it&apos;s for</legend>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              {(Object.keys(SCOPE_NAMES) as CouponScope[]).map((scope, index) => (
                <label key={scope} className={choiceClass}>
                  <input
                    id={index === 0 ? "coupon-scope" : undefined}
                    type="radio"
                    name="coupon-scope"
                    className={radioClass}
                    checked={values.scope === scope}
                    onChange={() => update({ scope }, "scope")}
                  />
                  <span className="font-bold">{SCOPE_NAMES[scope]}</span>
                </label>
              ))}
            </div>
          </fieldset>
          {errorFor("scope")}

          {values.scope === "categories" && (
            <fieldset className="mt-5" aria-describedby={describe("categories", "coupon-categories-hint")}>
              <legend className={labelClass}>Categories</legend>
              <p id="coupon-categories-hint" className={hintClass}>
                A department or group covers every category under it.
              </p>
              <div className="mt-3 max-h-80 overflow-y-auto rounded-xl border p-3">
                {allCategories.length === 0 ? (
                  <p className="text-sm text-muted-foreground">The menu has no categories yet.</p>
                ) : (
                  <ul className="space-y-1">
                    {allCategories.map(({ category, depth }, index) => {
                      const covered = values.categories.some((path) => category.path.startsWith(`${path}/`));
                      return (
                        <li key={category.path} style={{ paddingLeft: `${depth * 1.25}rem` }}>
                          <label className="flex cursor-pointer items-center gap-2.5 rounded-lg px-2 py-1.5 hover:bg-primary/5">
                            <input
                              id={index === 0 ? "coupon-categories" : undefined}
                              type="checkbox"
                              className="size-4 shrink-0 cursor-pointer accent-primary disabled:cursor-not-allowed"
                              checked={covered || values.categories.includes(category.path)}
                              disabled={covered}
                              onChange={(event) =>
                                update(
                                  {
                                    categories: event.target.checked
                                      ? // The ones under it are covered now, so they're dropped
                                        [...values.categories.filter((path) => !path.startsWith(`${category.path}/`)), category.path]
                                      : values.categories.filter((path) => path !== category.path),
                                  },
                                  "categories",
                                )
                              }
                            />
                            <span className={depth === 0 ? "font-bold" : ""}>{category.name}</span>
                          </label>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
              {errorFor("categories")}
            </fieldset>
          )}

          {values.scope === "products" && (
            <>
              <ProductPicker
                chosen={values.products}
                invalid={Boolean(fieldErrors.products)}
                describedBy={describe("products")}
                onChange={(next) => update({ products: next }, "products")}
              />
              {errorFor("products")}
            </>
          )}

          <div className="mt-6 border-t pt-5">
            {checkbox("excludeSaleItems", "Not on items already on sale", "Leaves out products sold below their MRP, so discounts don't stack.")}
          </div>
        </Section>

        <Section icon={Users} title="Conditions" headingId="coupon-conditions-heading" description="What the order and the customer need.">
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
            {numberField(
              "minSpend",
              <>
                Minimum spend <span className="font-normal text-muted-foreground">(optional)</span>
              </>,
              {
                prefix: "₹",
                hint:
                  values.scope === "all" && !values.excludeSaleItems
                    ? "The items' total after discounts on MRP, before shipping."
                    : "Counted on the items it's for only, after discounts on MRP.",
              },
            )}
          </div>
          <div className="mt-5">
            {checkbox("firstOrderOnly", "First order only", "Only customers who haven't ordered before, not counting cancelled orders.")}
          </div>
        </Section>

        <Section icon={CalendarRange} title="Dates and limits" headingId="coupon-limits-heading" description="When it can be used, and how often.">
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
            <div>
              <label className={labelClass} htmlFor="coupon-startsAt">
                First day <span className="font-normal text-muted-foreground">(optional)</span>
              </label>
              <DateInput
                id="coupon-startsAt"
                className={inputClass}
                value={values.startsAt}
                aria-invalid={Boolean(fieldErrors.startsAt)}
                aria-describedby={describe("startsAt", "coupon-startsAt-hint")}
                onChange={(event) => update({ startsAt: event.target.value }, "startsAt")}
              />
              <p id="coupon-startsAt-hint" className={hintClass}>
                From midnight, India time. Empty: it starts now.
              </p>
              {errorFor("startsAt")}
            </div>
            <div>
              <label className={labelClass} htmlFor="coupon-endsAt">
                Last day <span className="font-normal text-muted-foreground">(optional)</span>
              </label>
              <DateInput
                id="coupon-endsAt"
                className={inputClass}
                value={values.endsAt}
                min={values.startsAt || undefined}
                aria-invalid={Boolean(fieldErrors.endsAt)}
                aria-describedby={describe("endsAt", "coupon-endsAt-hint")}
                onChange={(event) => update({ endsAt: event.target.value }, "endsAt")}
              />
              <p id="coupon-endsAt-hint" className={hintClass}>
                Through the end of the day. Empty: no end date.
              </p>
              {errorFor("endsAt")}
            </div>
            {numberField(
              "maxUses",
              <>
                Uses in all <span className="font-normal text-muted-foreground">(optional)</span>
              </>,
              { length: 7, hint: "Like 100 for the first 100 orders. Empty: no limit. Cancelled orders give their use back." },
            )}
            {numberField(
              "perCustomer",
              <>
                Uses per customer <span className="font-normal text-muted-foreground">(optional)</span>
              </>,
              { length: 3, hint: "1 lets each customer use it once. Empty: no limit." },
            )}
          </div>
        </Section>
      </div>

      {/* Stays in view while the form scrolls; on a short screen it scrolls by itself, so nothing in it is ever out of reach */}
      <div className="space-y-6 lg:sticky lg:top-below-header lg:max-h-[calc(100dvh-var(--header-height,0px)-3rem)] lg:overflow-y-auto lg:overscroll-contain">
        <Section icon={Eye} title="Status" headingId="coupon-status">
          <div className="space-y-5">
            {checkbox("active", "Can be used", "Untick to pause it. Carts that have it say it can't be used for now.")}
            {checkbox("listed", "Show in the cart's offers", "Customers see it in the cart and can apply it with a tap. Untick for a code you share yourself.")}
          </div>

          <div className="mt-6 border-t pt-5">
            <SubmitButton busy={busy} busyLabel="Saving…" disabled={!isNew && !changed} className={`${primaryButtonClass} w-full`}>
              {isNew ? "Add coupon" : "Save changes"}
            </SubmitButton>
            {error && (
              <p role="alert" className="mt-3 text-sm text-destructive">
                {error}
              </p>
            )}
            {notice && (
              <p role="status" className="mt-3 text-sm">
                {notice}
              </p>
            )}
            {!isNew && changed && !busy && <p className={`${hintClass} mt-3`}>You have changes that aren&apos;t saved.</p>}
          </div>
        </Section>

        <section aria-labelledby="coupon-preview" className="rounded-2xl border bg-card p-5">
          <h2 id="coupon-preview" className="text-sm font-bold tracking-wider text-muted-foreground uppercase">
            What customers see
          </h2>
          <div className="mt-3 rounded-xl border p-4">
            <span className="inline-flex rounded-md border border-dashed border-primary px-2 py-0.5 font-mono text-sm font-bold tracking-wider text-brand">
              {values.code || "CODE"}
            </span>
            <p className="mt-2 font-bold">{describable ? describeCoupon(rules) : "Fill in the discount to see it here"}</p>
            {values.description.trim() && <p className="mt-0.5 text-sm text-foreground/80">{values.description.trim()}</p>}
            {terms.length > 0 && (
              <ul className="mt-2 list-disc space-y-0.5 pl-5 text-xs text-muted-foreground">
                {terms.map((term) => (
                  <li key={term}>{term}</li>
                ))}
              </ul>
            )}
          </div>
        </section>
      </div>
    </form>
  );
}
