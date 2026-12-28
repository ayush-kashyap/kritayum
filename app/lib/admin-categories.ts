import "server-only";
import { revalidateTag } from "next/cache";
import { Error as MongooseError, Types } from "mongoose";
import { fieldErrorsFrom, fieldErrorsResponse } from "@/app/lib/admin";
import { isDuplicateKeyError, requireDatabase } from "@/app/lib/db";
import { CategoryModel } from "@/app/models/category";
import { CouponModel } from "@/app/models/coupon";
import { ProductModel } from "@/app/models/product";
import { CATEGORIES_TAG } from "./categories";
import { MAX_CATEGORY_DEPTH, type AdminMenu, type AdminMenuCategory } from "./category-tree";
import { DEFAULT_CATEGORIES, type CategorySeed } from "./default-categories";
import { showProductChangesNow } from "./products";

// The shop's menu as the admin panel's menu editor reads and changes it

type Row = {
  _id: Types.ObjectId;
  name: string;
  slug: string;
  parent: Types.ObjectId | null;
  order: number;
  visible: boolean;
  description?: string | null;
};

// Shows a change in the shop's menu, category pages and home page at once
function showMenuChangesNow() {
  revalidateTag(CATEGORIES_TAG, { expire: 0 });
}

const byOrder = (a: Row, b: Row) => a.order - b.order || a.name.localeCompare(b.name);

const readRows = () =>
  CategoryModel.find({}).select({ name: 1, slug: 1, parent: 1, order: 1, visible: 1, description: 1 }).lean<Row[]>();

const escapeRegex = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
// The products listed at a path or anywhere under it
const underPath = (path: string) => ({ category: { $regex: `^${escapeRegex(path)}(?:/|$)` } });

// Products per category path, hidden ones included
async function productCounts() {
  const groups = await ProductModel.aggregate<{ _id: string | null; count: number }>([
    { $group: { _id: "$category", count: { $sum: 1 } } },
  ]);
  return groups.flatMap(({ _id, count }) => (_id ? [[_id, count] as const] : []));
}

function countUnder(counts: (readonly [string, number])[], path: string) {
  return counts.reduce((sum, [category, count]) => (category === path || category.startsWith(`${path}/`) ? sum + count : sum), 0);
}

export async function readAdminMenu(): Promise<AdminMenu> {
  await requireDatabase();
  const [rows, counts] = await Promise.all([readRows(), productCounts()]);
  if (rows.length === 0) {
    const fromSeeds = (seeds: CategorySeed[], parentPath: string, depth: number): AdminMenuCategory[] =>
      seeds.map((seed) => {
        const path = `${parentPath}/${seed.slug}`;
        return {
          id: "",
          name: seed.name,
          slug: seed.slug,
          path,
          description: seed.description ?? "",
          visible: true,
          productCount: countUnder(counts, path),
          children: seed.children && depth < MAX_CATEGORY_DEPTH ? fromSeeds(seed.children, path, depth + 1) : [],
        };
      });
    return { source: "built-in", tree: fromSeeds(DEFAULT_CATEGORIES, "", 1) };
  }
  const byParent = new Map<string, Row[]>();
  for (const row of rows) {
    const key = row.parent ? String(row.parent) : "";
    byParent.set(key, [...(byParent.get(key) ?? []), row]);
  }
  const build = (parentKey: string, parentPath: string, depth: number): AdminMenuCategory[] =>
    (byParent.get(parentKey) ?? []).sort(byOrder).map((row) => {
      const path = `${parentPath}/${row.slug}`;
      return {
        id: String(row._id),
        name: row.name,
        slug: row.slug,
        path,
        description: row.description ?? "",
        visible: row.visible,
        productCount: countUnder(counts, path),
        children: depth < MAX_CATEGORY_DEPTH ? build(String(row._id), path, depth + 1) : [],
      };
    });
  return { source: "saved", tree: build("", "", 1) };
}

// Copies the built-in menu into the database, so it can be changed. Does nothing once a menu is saved.
export async function saveBuiltInMenu() {
  await requireDatabase();
  if (await CategoryModel.exists({})) return;
  // Ids made here, so the whole menu goes in with one request
  const docs: Record<string, unknown>[] = [];
  const add = (seeds: CategorySeed[], parent: Types.ObjectId | null) =>
    seeds.forEach((seed, order) => {
      const _id = new Types.ObjectId();
      docs.push({ _id, name: seed.name, slug: seed.slug, parent, order, visible: true, description: seed.description });
      if (seed.children) add(seed.children, _id);
    });
  add(DEFAULT_CATEGORIES, null);
  try {
    await CategoryModel.insertMany(docs, { ordered: true });
  } catch (error) {
    // Saved by another request a moment ago
    if (!isDuplicateKeyError(error)) throw error;
  }
  showMenuChangesNow();
}

// A category's place in the menu: its address, and how many levels down it is (1 for a top item)
function placeOf(rows: Row[], id: string) {
  const byId = new Map(rows.map((row) => [String(row._id), row]));
  const slugs: string[] = [];
  let row = byId.get(id);
  if (!row) return null;
  while (row) {
    slugs.unshift(row.slug);
    row = row.parent ? byId.get(String(row.parent)) : undefined;
  }
  return { path: `/${slugs.join("/")}`, depth: slugs.length };
}

export const SLUG_TAKEN = "Another category in the same place already uses this slug. Choose another.";

// Whether another category under the same parent has this slug (the database's index checks too)
const slugTaken = (rows: Row[], parent: string | null, slug: string | undefined, except?: string) =>
  slug !== undefined &&
  rows.some(
    (row) =>
      String(row.parent ?? "") === (parent ?? "") && row.slug === slug.trim().toLowerCase() && String(row._id) !== except,
  );

export function categoryNotFoundResponse() {
  return Response.json({ error: "This category no longer exists. Reload the page.", reason: "not-found" }, { status: 404 });
}

function conflictResponse(error: string) {
  return Response.json({ error, reason: "conflict" }, { status: 409 });
}

// The details a category form sends, checked for type. The category's own rules check the rest.
export function readCategoryInput(body: Record<string, unknown>) {
  const values: { name?: string; slug?: string; description?: string | null; visible?: boolean } = {};
  const fields: Record<string, string> = {};
  if ("name" in body) {
    if (typeof body.name === "string") values.name = body.name;
    else fields.name = "Enter the category's name";
  }
  if ("slug" in body) {
    if (typeof body.slug === "string") values.slug = body.slug;
    else fields.slug = "Enter the category's slug";
  }
  if ("description" in body) {
    if (body.description === null || typeof body.description === "string") values.description = body.description?.trim() || null;
    else fields.description = "Enter the description as text";
  }
  if ("visible" in body) {
    if (typeof body.visible === "boolean") values.visible = body.visible;
    else fields.visible = "Choose whether it shows in the shop";
  }
  return { values, fields };
}

// Adds a category at the end of its parent's, or at the end of the top items when parentId is null
export async function addCategory(parentId: string | null, input: ReturnType<typeof readCategoryInput>) {
  await requireDatabase();
  const rows = await readRows();
  if (rows.length === 0) return conflictResponse("Save the menu first, then add to it.");
  let parentPath = "";
  if (parentId !== null) {
    const place = Types.ObjectId.isValid(parentId) ? placeOf(rows, parentId) : null;
    if (!place) return categoryNotFoundResponse();
    if (place.depth >= MAX_CATEGORY_DEPTH) {
      return conflictResponse(`The menu goes ${MAX_CATEGORY_DEPTH} levels deep, so this category can't have categories under it.`);
    }
    parentPath = place.path;
  }
  const siblings = rows.filter((row) => String(row.parent ?? "") === (parentId ?? ""));
  const category = new CategoryModel({
    ...input.values,
    description: input.values.description ?? undefined,
    parent: parentId,
    order: siblings.reduce((highest, row) => Math.max(highest, row.order), -1) + 1,
  });
  // Every problem at once: the category's own rules, a slug already used here, and the request's types
  let problems: Record<string, string> = {};
  try {
    await category.validate();
  } catch (error) {
    if (!(error instanceof MongooseError.ValidationError)) throw error;
    problems = fieldErrorsFrom(error);
  }
  if (!problems.slug && slugTaken(rows, parentId, input.values.slug)) problems.slug = SLUG_TAKEN;
  if (Object.keys(input.fields).length > 0 || Object.keys(problems).length > 0) {
    return fieldErrorsResponse({ ...problems, ...input.fields });
  }
  try {
    await category.save();
  } catch (error) {
    if (isDuplicateKeyError(error)) return fieldErrorsResponse({ slug: SLUG_TAKEN });
    throw error;
  }
  showMenuChangesNow();
  return Response.json({ id: String(category._id), path: `${parentPath}/${category.slug}` }, { status: 201 });
}

// Changes a category's details. A new slug changes its address and its categories' addresses, and
// the products listed there, and coupons for those categories, move with it.
export async function updateCategory(id: string, input: ReturnType<typeof readCategoryInput>) {
  if (Object.keys(input.fields).length > 0) return fieldErrorsResponse(input.fields);
  await requireDatabase();
  const category = Types.ObjectId.isValid(id) ? await CategoryModel.findById(id) : null;
  if (!category) return categoryNotFoundResponse();
  const rows = await readRows();
  const oldPath = placeOf(rows, id)?.path;
  if (slugTaken(rows, category.parent ? String(category.parent) : null, input.values.slug, id)) {
    return fieldErrorsResponse({ slug: SLUG_TAKEN });
  }
  for (const [key, value] of Object.entries(input.values)) category.set(key, value ?? undefined);
  try {
    await category.save();
  } catch (error) {
    if (isDuplicateKeyError(error)) return fieldErrorsResponse({ slug: SLUG_TAKEN });
    throw error;
  }
  // The same place, under its new slug
  const newPath = oldPath && `${oldPath.slice(0, oldPath.lastIndexOf("/") + 1)}${category.slug}`;
  let moved = 0;
  if (oldPath && newPath && oldPath !== newPath) {
    const products = await ProductModel.find(underPath(oldPath)).select({ category: 1 }).lean<{ _id: unknown; category: string }[]>();
    if (products.length > 0) {
      await ProductModel.bulkWrite(
        products.map(({ _id, category: path }) => ({
          updateOne: { filter: { _id }, update: { $set: { category: newPath + path.slice(oldPath.length) } } },
        })),
      );
      moved = products.length;
      showProductChangesNow();
    }
    await moveCouponCategories(oldPath, newPath);
  }
  showMenuChangesNow();
  return Response.json({ id, path: newPath ?? null, movedProducts: moved });
}

// Points coupons for the category at oldPath, or anywhere under it, at the same place under newPath
async function moveCouponCategories(oldPath: string, newPath: string) {
  const under = new RegExp(`^${escapeRegex(oldPath)}(?:/|$)`);
  const coupons = await CouponModel.find({ categories: under }).select({ categories: 1 }).lean<{ _id: unknown; categories: string[] }[]>();
  if (coupons.length === 0) return;
  await CouponModel.bulkWrite(
    coupons.map(({ _id, categories }) => ({
      updateOne: {
        filter: { _id },
        update: { $set: { categories: [...new Set(categories.map((path) => (under.test(path) ? newPath + path.slice(oldPath.length) : path)))] } },
      },
    })),
  );
}

// Moves a category one place up or down among its siblings
export async function moveCategory(id: string, direction: "up" | "down") {
  await requireDatabase();
  const rows = await readRows();
  const row = rows.find((candidate) => String(candidate._id) === id);
  if (!row) return categoryNotFoundResponse();
  const siblings = rows.filter((candidate) => String(candidate.parent ?? "") === String(row.parent ?? "")).sort(byOrder);
  const from = siblings.indexOf(row);
  const to = direction === "up" ? from - 1 : from + 1;
  if (to < 0 || to >= siblings.length) return Response.json({ id });
  [siblings[from], siblings[to]] = [siblings[to], siblings[from]];
  // Numbered afresh, so categories saved with the same number get an order of their own
  await CategoryModel.bulkWrite(
    siblings.map((sibling, order) => ({ updateOne: { filter: { _id: sibling._id }, update: { $set: { order } } } })),
  );
  showMenuChangesNow();
  return Response.json({ id });
}

// Deletes a category with nothing under it: no categories, and no products listed in it, hidden
// products included. Anything else can be hidden instead.
export async function deleteCategory(id: string) {
  await requireDatabase();
  const rows = await readRows();
  const place = Types.ObjectId.isValid(id) ? placeOf(rows, id) : null;
  if (!place) return categoryNotFoundResponse();
  if (rows.some((row) => String(row.parent ?? "") === id)) {
    return conflictResponse("It has categories under it. Delete those first, or hide this one instead.");
  }
  const products = await ProductModel.countDocuments(underPath(place.path));
  if (products > 0) {
    return conflictResponse(
      `${products === 1 ? "1 product is" : `${products} products are`} listed in it. Move ${products === 1 ? "it" : "them"} to another category first, or hide this one instead.`,
    );
  }
  await CategoryModel.deleteOne({ _id: id });
  showMenuChangesNow();
  return Response.json({ deleted: true });
}
