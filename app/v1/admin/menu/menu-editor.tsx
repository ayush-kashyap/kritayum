"use client";

import { useRouter } from "next/navigation";
import { ArrowDown, ArrowUp, ChevronRight, ExternalLink, Pencil, Plus } from "lucide-react";
import { Fragment, useEffect, useRef, useState, useTransition, type FormEvent, type ReactNode } from "react";
import {
  fieldErrorClass,
  hintClass,
  inputClass,
  labelClass,
  primaryButtonClass,
  secondaryButtonClass,
  textButtonClass,
} from "@/app/components/forms/styles";
import SubmitButton from "@/app/components/forms/submit-button";
import { GENERIC_ERROR, sendJson } from "@/app/lib/api-client";
import { CATEGORY_LIMITS, MAX_CATEGORY_DEPTH, type AdminMenu, type AdminMenuCategory } from "@/app/lib/category-tree";
import { slugFrom } from "@/app/lib/product-form";
import { StatusBadge } from "../admin-ui";

// What's open: a category's edit form, or the form for a new one under a parent (null: a top item)
type Open = { kind: "edit"; id: string } | { kind: "add"; parentId: string | null } | null;

// Stable across saves, as a category keeps its id; the built-in menu has only paths
const keyOf = (node: AdminMenuCategory) => node.id || node.path;

// The keys, once the built-in menu is saved, of the categories at these paths
function savedKeys(tree: AdminMenuCategory[], paths: Set<string>): string[] {
  return tree.flatMap((node) => [...(paths.has(node.path) ? [keyOf(node)] : []), ...savedKeys(node.children, paths)]);
}

// For focusNext: the first category's Edit button, whatever its id
const FIRST_EDIT = "first-edit";
const rowId = (node: AdminMenuCategory) => `menu-${keyOf(node).replace(/[^a-z0-9-]/gi, "-")}`;

// A path that can wrap after its slashes on a narrow screen
const wrappingPath = (path: string) =>
  path.split("/").map((part, index) => (
    <Fragment key={index}>
      {index > 0 && (
        <>
          /<wbr />
        </>
      )}
      {part}
    </Fragment>
  ));

const products = (count: number) => (count === 0 ? "No products" : count === 1 ? "1 product" : `${count} products`);

// The category at a path, with the ones leading to it (itself last)
function trailTo(tree: AdminMenuCategory[], path: string): AdminMenuCategory[] {
  for (const node of tree) {
    if (node.path === path) return [node];
    if (path.startsWith(`${node.path}/`)) {
      const rest = trailTo(node.children, path);
      if (rest.length > 0) return [node, ...rest];
    }
  }
  return [];
}

const iconButtonClass =
  "flex size-9 cursor-pointer items-center justify-center rounded-lg text-brand hover:bg-primary/10 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring aria-disabled:cursor-not-allowed aria-disabled:text-brand/30 aria-disabled:hover:bg-transparent";

// The admin panel's menu editor: the categories as a tree, each with buttons to move it, add a
// category under it, and edit (or hide, or delete) it. Opened at focusPath when given.
export default function MenuEditor({ menu, focusPath }: { menu: AdminMenu; focusPath: string | null }) {
  const router = useRouter();
  const [refreshing, startRefresh] = useTransition();
  const editable = menu.source === "saved";
  const focusTrail = focusPath ? trailTo(menu.tree, focusPath) : [];
  const focused = focusTrail.at(-1) ?? null;
  const [open, setOpenState] = useState<Open>(() => (editable && focused ? { kind: "edit", id: focused.id } : null));
  // Categories showing what's under them: at first, the ones leading to the category asked for
  const [expanded, setExpanded] = useState(() => new Set(focusTrail.slice(0, -1).map(keyOf)));
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // The element to focus once the menu shows what just happened, by id: a Move button whose row has
  // moved, or the Add button a closed form came from, which may only show again once it's closed
  const focusNext = useRef<string | null>(null);
  const [source, setSource] = useState(menu.source);

  // The built-in menu was just saved, so its categories have ids now: keep the same ones open, and
  // open the form for the category the admin came to edit
  if (menu.source !== source) {
    setSource(menu.source);
    setExpanded((current) => new Set(savedKeys(menu.tree, current)));
    if (menu.source === "saved" && focused) setOpenState({ kind: "edit", id: focused.id });
  }

  useEffect(() => {
    if (focused) document.getElementById(rowId(focused))?.scrollIntoView({ block: "center" });
    // Only on arrival
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // After every render, as a closed form's Add button can come back without the menu changing. It
  // waits for an element that isn't there yet, like the Edit buttons of a menu that's being saved.
  useEffect(() => {
    if (!focusNext.current || refreshing) return;
    const target =
      focusNext.current === FIRST_EDIT
        ? document.querySelector<HTMLElement>('[id^="menu-"][id$="-edit"]')
        : document.getElementById(focusNext.current);
    if (!target) return;
    target.focus();
    focusNext.current = null;
  });

  // Opening a form clears what's said about the last change
  function setOpen(next: Open) {
    setOpenState(next);
    if (next) {
      setNotice(null);
      setError(null);
    }
  }

  const refresh = () => startRefresh(() => router.refresh());

  function toggle(node: AdminMenuCategory, show?: boolean) {
    setExpanded((current) => {
      const next = new Set(current);
      if (show ?? !next.has(keyOf(node))) next.add(keyOf(node));
      else next.delete(keyOf(node));
      return next;
    });
  }

  function finish(message: string, focusId: string | null) {
    setOpen(null);
    setNotice(message);
    setError(null);
    focusNext.current = focusId;
    refresh();
  }

  async function saveBuiltIn() {
    setBusy(true);
    setError(null);
    const { status, data } = await sendJson("/api/admin/categories/built-in", "POST");
    setBusy(false);
    if (status !== 200) return setError(data.error ?? GENERIC_ERROR);
    setNotice("The menu is saved. You can change it now.");
    // The button goes once it's saved. A category the admin came to edit opens its form, which takes the focus.
    if (!focused) focusNext.current = FIRST_EDIT;
    refresh();
  }

  async function move(node: AdminMenuCategory, direction: "up" | "down") {
    setError(null);
    setNotice(null);
    const { status, data } = await sendJson(`/api/admin/categories/${node.id}`, "PATCH", { move: direction });
    if (status !== 200) return setError(data.error ?? GENERIC_ERROR);
    focusNext.current = `${rowId(node)}-${direction}`;
    refresh();
  }

  // One level of the tree, and the levels open under it. A function rather than a component, so
  // re-rendering the editor keeps what's typed in an open form.
  function renderRows({ nodes, depth, parentId, parentPath, parentShown, parentRowId }: {
    nodes: AdminMenuCategory[];
    depth: number;
    parentId: string | null;
    parentPath: string;
    parentShown: boolean;
    // The row of the category these are under, whose Add button the focus goes back to
    parentRowId: string | null;
  }): ReactNode {
    const adding = open?.kind === "add" && open.parentId === parentId;
    const addButtonId = parentRowId ? `${parentRowId}-add` : "menu-add-top";
    return (
      <>
        {nodes.length > 0 && (
          <ul className={depth === 1 ? "divide-y rounded-2xl border bg-card" : "ml-5 divide-y border-t border-l sm:ml-9"}>
            {nodes.map((node, index) => {
              const isOpen = expanded.has(keyOf(node));
              const editing = open?.kind === "edit" && open.id === node.id;
              const shown = parentShown && node.visible;
              const canHaveChildren = depth < MAX_CATEGORY_DEPTH;
              const id = rowId(node);
              return (
                <li key={keyOf(node)}>
                  <div
                    id={id}
                    className={`flex flex-wrap items-center gap-x-2 gap-y-1 py-2 pr-2 pl-1 sm:pr-3 ${
                      focused && node.path === focused.path ? "bg-primary/5" : ""
                    }`}
                  >
                    {node.children.length > 0 || (open?.kind === "add" && open.parentId === node.id) ? (
                      <button
                        type="button"
                        aria-expanded={isOpen}
                        aria-label={`${isOpen ? "Hide" : "Show"} what's under ${node.name}`}
                        onClick={() => toggle(node)}
                        className={iconButtonClass}
                      >
                        <ChevronRight className={`size-4 transition-transform ${isOpen ? "rotate-90" : ""}`} aria-hidden="true" />
                      </button>
                    ) : (
                      <span className="size-9 shrink-0" />
                    )}
                    <div className="min-w-0 flex-1 basis-40">
                      <p className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                        <span className="font-bold">{node.name}</span>
                        {!node.visible && <StatusBadge visible={false} />}
                      </p>
                      <p className="flex flex-wrap items-center gap-x-2 text-sm text-muted-foreground">
                        {shown ? (
                          // A new tab keeps an open form here
                          <a href={node.path} target="_blank" rel="noopener" className="hover:text-brand hover:underline">
                            {wrappingPath(node.path)}
                            <ExternalLink className="ml-1 inline size-3 align-[-0.0625rem]" aria-hidden="true" />
                            <span className="sr-only">(opens its page in a new tab)</span>
                          </a>
                        ) : (
                          <span>{wrappingPath(node.path)}</span>
                        )}
                        <span aria-hidden="true">·</span>
                        <span>{products(node.productCount)}</span>
                      </p>
                    </div>
                    {editable && (
                      <div className="ml-auto flex items-center">
                        <button
                          type="button"
                          id={`${id}-up`}
                          aria-label={`Move ${node.name} up`}
                          aria-disabled={index === 0}
                          onClick={() => index > 0 && move(node, "up")}
                          className={iconButtonClass}
                        >
                          <ArrowUp className="size-4" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          id={`${id}-down`}
                          aria-label={`Move ${node.name} down`}
                          aria-disabled={index === nodes.length - 1}
                          onClick={() => index < nodes.length - 1 && move(node, "down")}
                          className={iconButtonClass}
                        >
                          <ArrowDown className="size-4" aria-hidden="true" />
                        </button>
                        {canHaveChildren && (
                          <button
                            type="button"
                            id={`${id}-add`}
                            aria-label={`Add a category under ${node.name}`}
                            title={`Add a category under ${node.name}`}
                            onClick={() => {
                              setOpen({ kind: "add", parentId: node.id });
                              toggle(node, true);
                            }}
                            className={iconButtonClass}
                          >
                            <Plus className="size-4" aria-hidden="true" />
                          </button>
                        )}
                        <button
                          type="button"
                          id={`${id}-edit`}
                          aria-label={`Edit ${node.name}`}
                          aria-expanded={editing}
                          onClick={() => setOpen(editing ? null : { kind: "edit", id: node.id })}
                          className={iconButtonClass}
                        >
                          <Pencil className="size-4" aria-hidden="true" />
                        </button>
                      </div>
                    )}
                  </div>
                  {editing && (
                    <CategoryForm
                      node={node}
                      parentId={parentId}
                      parentPath={parentPath}
                      onCancel={() => {
                        setOpen(null);
                        focusNext.current = `${id}-edit`;
                      }}
                      onDone={(message, deleted) => finish(message, deleted ? addButtonId : `${id}-edit`)}
                    />
                  )}
                  {isOpen &&
                    renderRows({
                      nodes: node.children,
                      depth: depth + 1,
                      parentId: node.id,
                      parentPath: node.path,
                      parentShown: shown,
                      parentRowId: id,
                    })}
                </li>
              );
            })}
          </ul>
        )}
        {adding && (
          <div className={depth === 1 ? "mt-4" : "ml-5 border-l sm:ml-9"}>
            <CategoryForm
              parentId={parentId}
              parentPath={parentPath}
              onCancel={() => {
                setOpen(null);
                focusNext.current = addButtonId;
              }}
              onDone={(message) => finish(message, addButtonId)}
            />
          </div>
        )}
      </>
    );
  }

  return (
    <div>
      {notice && (
        <p role="status" className="mb-4 rounded-xl bg-primary/10 px-4 py-3 text-sm">
          {notice}
        </p>
      )}
      {error && (
        <p role="alert" className="mb-4 rounded-xl bg-destructive/10 px-4 py-3 text-sm text-destructive">
          {error}
        </p>
      )}

      {!editable && (
        <section aria-labelledby="built-in-menu" className="mb-6 rounded-2xl border border-dashed p-5 sm:p-6">
          <h2 id="built-in-menu" className="text-xl font-bold text-brand">
            The shop is using the built-in menu
          </h2>
          <p className="mt-2 max-w-prose text-muted-foreground">
            It comes with the site. To change it, first save it to the database. The shop looks the same until you
            make a change.
          </p>
          <button type="button" onClick={saveBuiltIn} disabled={busy || refreshing} className={`${primaryButtonClass} mt-4`}>
            {busy || refreshing ? "Saving…" : "Save the menu and start editing"}
          </button>
        </section>
      )}

      {renderRows({ nodes: menu.tree, depth: 1, parentId: null, parentPath: "", parentShown: true, parentRowId: null })}

      {editable && open?.kind !== "add" && (
        <button
          type="button"
          id="menu-add-top"
          onClick={() => setOpen({ kind: "add", parentId: null })}
          className={`${secondaryButtonClass} mt-4`}
        >
          <Plus className="size-5" aria-hidden="true" />
          Add a top item
        </button>
      )}
      {editable && (
        <p className={`${hintClass} mt-4 max-w-prose`}>
          Top items show in the header. Under them come groups, the headings in each drop-down, and under those the
          categories products are listed in. Changes show in the shop at once; a new category&apos;s page can take a
          minute to open.
        </p>
      )}
    </div>
  );
}

// Adds a category under parentId, or edits node when it's given
function CategoryForm({ node, parentId, parentPath, onCancel, onDone }: {
  node?: AdminMenuCategory;
  parentId: string | null;
  parentPath: string;
  onCancel: () => void;
  // deleted: the category is gone, so the focus can't go back to its row
  onDone: (message: string, deleted?: boolean) => void;
}) {
  const formId = node ? `edit-${node.id}` : `add-${parentId ?? "top"}`;
  const [name, setName] = useState(node?.name ?? "");
  const [slug, setSlug] = useState(node?.slug ?? "");
  // A new category's slug follows its name until someone types in it
  const [slugTyped, setSlugTyped] = useState(Boolean(node));
  const [description, setDescription] = useState(node?.description ?? "");
  const [visible, setVisible] = useState(node?.visible ?? true);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const nameInput = useRef<HTMLInputElement>(null);

  useEffect(() => nameInput.current?.focus(), []);

  const field = (key: string) => ({
    id: `${formId}-${key}`,
    "aria-invalid": Boolean(fieldErrors[key]),
    "aria-describedby": [fieldErrors[key] ? `${formId}-${key}-error` : null, `${formId}-${key}-hint`].filter(Boolean).join(" "),
  });
  const errorFor = (key: string) =>
    fieldErrors[key] && (
      <p id={`${formId}-${key}-error`} className={fieldErrorClass}>
        {fieldErrors[key]}
      </p>
    );

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    setFieldErrors({});
    const details = { name, slug, description: description.trim() || null, visible };
    const { status, data } = node
      ? await sendJson<{ movedProducts?: number }>(`/api/admin/categories/${node.id}`, "PATCH", details)
      : await sendJson<{ movedProducts?: number }>("/api/admin/categories", "POST", { parentId, ...details });
    setBusy(false);
    if (status === 200 || status === 201) {
      const moved = data.movedProducts ?? 0;
      return onDone(
        node
          ? `Saved ${name.trim()}.${moved > 0 ? ` ${moved === 1 ? "Its product moved" : `Its ${moved} products moved`} to the new address.` : ""}`
          : `Added ${name.trim()}.`,
      );
    }
    const fields = (data.fields ?? {}) as Record<string, string>;
    setFieldErrors(fields);
    setError(data.fields ? "Check the highlighted details." : (data.error ?? GENERIC_ERROR));
    const first = ["name", "slug", "description", "visible"].find((key) => fields[key]);
    if (first) document.getElementById(`${formId}-${first}`)?.focus();
  }

  async function onDelete() {
    if (!node) return;
    setBusy(true);
    setError(null);
    const { status, data } = await sendJson(`/api/admin/categories/${node.id}`, "DELETE");
    setBusy(false);
    if (status === 200) return onDone(`Deleted ${node.name}.`, true);
    setConfirmingDelete(false);
    setError(data.error ?? GENERIC_ERROR);
  }

  const address = `${parentPath}/${slug || "…"}`;
  const slugChanged = node && slug.trim().toLowerCase() !== node.slug;
  // What stops a category being deleted, if anything
  const deleteBlocker = !node
    ? null
    : node.children.length > 0
      ? "It has categories under it, so it can't be deleted until they are. You can hide it instead."
      : node.productCount > 0
        ? `${products(node.productCount)} ${node.productCount === 1 ? "is" : "are"} listed in it, so it can't be deleted until ${node.productCount === 1 ? "it's" : "they're"} moved to another category. You can hide it instead.`
        : null;

  return (
    <form
      onSubmit={onSubmit}
      noValidate
      aria-label={node ? `Edit ${node.name}` : "New category"}
      className="mx-2 mb-3 rounded-xl border bg-background p-4 sm:mx-3 sm:p-5"
    >
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div>
          <label className={labelClass} htmlFor={`${formId}-name`}>
            Name
          </label>
          <input
            ref={nameInput}
            {...field("name")}
            className={inputClass}
            maxLength={CATEGORY_LIMITS.name}
            value={name}
            onChange={(event) => {
              setName(event.target.value);
              if (!slugTyped) setSlug(slugFrom(event.target.value).slice(0, CATEGORY_LIMITS.slug));
            }}
          />
          <p id={`${formId}-name-hint`} className={hintClass}>
            As the menu shows it, like Western Wear.
          </p>
          {errorFor("name")}
        </div>
        <div>
          <label className={labelClass} htmlFor={`${formId}-slug`}>
            Slug
          </label>
          <input
            {...field("slug")}
            className={inputClass}
            maxLength={CATEGORY_LIMITS.slug}
            autoCapitalize="none"
            spellCheck={false}
            value={slug}
            onChange={(event) => {
              setSlugTyped(true);
              setSlug(event.target.value.toLowerCase());
            }}
          />
          <p id={`${formId}-slug-hint`} className={hintClass}>
            Its page&apos;s address: {wrappingPath(address)}
            {slugChanged && (node.children.length > 0 || node.productCount > 0) && (
              <span className="block">
                {[
                  node.children.length > 0 && "The categories under it move with it.",
                  node.productCount === 1 && "Its product moves with it.",
                  node.productCount > 1 && `Its ${node.productCount} products move with it.`,
                ]
                  .filter(Boolean)
                  .join(" ")}
              </span>
            )}
          </p>
          {errorFor("slug")}
        </div>
        <div className="sm:col-span-2">
          <label className={labelClass} htmlFor={`${formId}-description`}>
            Description <span className="font-normal text-muted-foreground">(optional)</span>
          </label>
          <textarea
            {...field("description")}
            rows={2}
            className={`${inputClass} h-auto py-3 leading-relaxed`}
            maxLength={CATEGORY_LIMITS.description}
            value={description}
            onChange={(event) => setDescription(event.target.value)}
          />
          <p id={`${formId}-description-hint`} className={hintClass}>
            What search engines show for its page. Pages without one get a general description.
          </p>
          {errorFor("description")}
        </div>
        <div className="flex items-start gap-3 sm:col-span-2">
          <input
            {...field("visible")}
            type="checkbox"
            className="mt-0.5 size-5 shrink-0 cursor-pointer accent-primary"
            checked={visible}
            onChange={(event) => setVisible(event.target.checked)}
          />
          <div>
            <label htmlFor={`${formId}-visible`} className="cursor-pointer font-bold">
              Show in the shop
            </label>
            <p id={`${formId}-visible-hint`} className={`${hintClass} mt-1`}>
              Hidden, it and everything under it leave the menu and their pages close. Products stay saved.
            </p>
            {errorFor("visible")}
          </div>
        </div>
      </div>

      {error && (
        <p role="alert" className="mt-4 text-sm text-destructive">
          {error}
        </p>
      )}

      <div className="mt-5 flex flex-wrap items-center gap-3">
        <SubmitButton busy={busy && !confirmingDelete} busyLabel="Saving…" disabled={busy}>
          {node ? "Save changes" : "Add category"}
        </SubmitButton>
        <button type="button" onClick={onCancel} className={secondaryButtonClass}>
          Cancel
        </button>
        {node && !deleteBlocker && !confirmingDelete && (
          <button type="button" onClick={() => setConfirmingDelete(true)} className={`${textButtonClass} ml-auto text-destructive`}>
            Delete category
          </button>
        )}
      </div>
      {node && confirmingDelete && (
        <div role="group" aria-label={`Delete ${node.name}?`} className="mt-4 rounded-xl border border-destructive/40 bg-destructive/5 p-4">
          <p className="text-sm">Delete {node.name} for good? This can&apos;t be undone.</p>
          <div className="mt-3 flex flex-wrap gap-3">
            <button
              type="button"
              onClick={onDelete}
              disabled={busy}
              className="flex h-10 cursor-pointer items-center rounded-xl bg-destructive px-4 text-sm font-bold text-destructive-foreground hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:opacity-60"
            >
              {busy ? "Deleting…" : "Delete"}
            </button>
            <button type="button" onClick={() => setConfirmingDelete(false)} className={`${textButtonClass} text-sm`}>
              Keep it
            </button>
          </div>
        </div>
      )}
      {deleteBlocker && <p className={`${hintClass} mt-4`}>{deleteBlocker}</p>}
    </form>
  );
}
