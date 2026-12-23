import "server-only";
import { deleteModel, Schema, model, models, type InferSchemaType } from "mongoose";
import { DESIGN_NOTE_MAX, MAX_DESIGN_BYTES, MAX_FILE_NAME, PRINT_AREAS } from "@/app/lib/custom-print";

// One uploaded image in one place. The file is in the R2 bucket under key; the rest is what the
// shop read from the file itself when the design was saved, not what the browser said.
const printSchema = new Schema(
  {
    area: { type: String, enum: PRINT_AREAS, required: true },
    key: { type: String, required: true, maxlength: 200 },
    // The file's name on the customer's device, so they recognise it
    name: { type: String, required: true, trim: true, maxlength: MAX_FILE_NAME },
    type: { type: String, required: true },
    bytes: { type: Number, required: true, min: 1, max: MAX_DESIGN_BYTES },
    width: { type: Number, required: true, min: 1 },
    height: { type: Number, required: true, min: 1 },
  },
  { _id: false },
);

// A customer's design for one product: an image for each place it's printed, and their note to the
// shop. Saved when it's added to their cart, and never changed afterwards, so the cart and the order
// that buys it always mean the same design. Orders keep their own copy (see app/models/order.ts).
const designSchema = new Schema(
  {
    user: { type: Schema.Types.ObjectId, required: true, index: true },
    product: { type: Schema.Types.ObjectId, required: true },
    prints: {
      type: [printSchema],
      validate: {
        validator: (prints: { area: string }[]) => prints.length > 0 && new Set(prints.map(({ area }) => area)).size === prints.length,
        message: "Add a design for at least one place, each once",
      },
    },
    note: { type: String, trim: true, maxlength: DESIGN_NOTE_MAX },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

export type Design = InferSchemaType<typeof designSchema>;

const createDesignModel = () => model("Design", designSchema);

// Made once. In development a hot reload runs this file again, and the model is made afresh so
// schema changes apply: an old one would silently drop fields added since the server started.
if (models.Design && process.env.NODE_ENV !== "production") deleteModel("Design");
export const DesignModel = (models.Design as ReturnType<typeof createDesignModel> | undefined) ?? createDesignModel();
