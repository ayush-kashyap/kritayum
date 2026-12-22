import "server-only";
import { deleteModel, Schema, model, models, type InferSchemaType } from "mongoose";
import { CATEGORY_LIMITS, CATEGORY_SLUG, RESERVED_TOP_LEVEL_SLUGS } from "@/app/lib/category-tree";

// A category of the shop, and an entry in the header's menu. Top items have no parent; their
// children are the groups in the drop-down, and the groups' children are the categories in them.
const categorySchema = new Schema(
  {
    name: {
      type: String,
      required: [true, "Enter the category's name"],
      trim: true,
      maxlength: [CATEGORY_LIMITS.name, `Keep the name to ${CATEGORY_LIMITS.name} characters`],
    },
    // Its part of the page address: /women/western-wear/tops
    slug: {
      type: String,
      required: [true, "Enter the category's slug"],
      trim: true,
      lowercase: true,
      maxlength: [CATEGORY_LIMITS.slug, `Keep the slug to ${CATEGORY_LIMITS.slug} characters`],
      match: [CATEGORY_SLUG, "Use lowercase letters, digits and single hyphens, like western-wear"],
      validate: {
        // A top item can't take the address of one of the site's own pages
        validator(this: { parent?: unknown }, slug: string) {
          return Boolean(this.parent) || !RESERVED_TOP_LEVEL_SLUGS.has(slug);
        },
        message: "Another page of the site uses that address. Choose another slug.",
      },
    },
    parent: { type: Schema.Types.ObjectId, ref: "Category", default: null },
    // Its place among its siblings, lowest first
    order: { type: Number, default: 0 },
    // A hidden category, and everything under it, stays saved but leaves the menu and its pages
    visible: { type: Boolean, default: true },
    // For search engines
    description: {
      type: String,
      trim: true,
      maxlength: [CATEGORY_LIMITS.description, `Keep the description to ${CATEGORY_LIMITS.description} characters`],
    },
  },
  { timestamps: true },
);

// Two categories under one parent can't share a slug, or they'd share a page address
categorySchema.index({ parent: 1, slug: 1 }, { unique: true });

export type Category = InferSchemaType<typeof categorySchema>;

const createCategoryModel = () => model("Category", categorySchema);

// Made once. In development a hot reload runs this file again, and the model is made afresh so
// schema changes apply: an old one would silently drop fields added since the server started.
if (models.Category && process.env.NODE_ENV !== "production") deleteModel("Category");
export const CategoryModel =
  (models.Category as ReturnType<typeof createCategoryModel> | undefined) ?? createCategoryModel();
