import "server-only";
import { deleteModel, Schema, model, models } from "mongoose";
import { MAX_CART_ITEMS, MAX_QUANTITY } from "@/app/lib/cart-rules";

const cartItemSchema = new Schema(
  {
    product: { type: Schema.Types.ObjectId, required: true },
    size: { type: String, required: true, trim: true, maxlength: 30 },
    quantity: { type: Number, required: true, min: 1, max: MAX_QUANTITY },
    // The customer's own design for a custom print (see app/models/design.ts); left out for a plain piece
    design: { type: Schema.Types.ObjectId },
  },
  { _id: false },
);

// A signed-in customer's cart, kept with their account so it's there on every device.
// Guests' carts are kept in their browser instead (see app/lib/cart.ts).
const cartSchema = new Schema(
  {
    user: { type: Schema.Types.ObjectId, required: true, unique: true },
    // Newest first
    items: {
      type: [cartItemSchema],
      default: [],
      validate: {
        validator: (items: unknown[]) => items.length <= MAX_CART_ITEMS,
        message: `A cart holds up to ${MAX_CART_ITEMS} items`,
      },
    },
    // The coupon code the customer applied. It stays while the cart changes, and comes off once an
    // order uses it; the cart works out again each time whether it can still be used.
    coupon: { type: String, trim: true, maxlength: 20 },
  },
  // Two changes saved at the same moment can't undo each other: the second is retried
  { timestamps: true, optimisticConcurrency: true },
);

const createCartModel = () => model("Cart", cartSchema);

// Made once. In development a hot reload runs this file again, and the model is made afresh so
// schema changes apply: an old one would silently drop fields added since the server started.
if (models.Cart && process.env.NODE_ENV !== "production") deleteModel("Cart");
export const CartModel = (models.Cart as ReturnType<typeof createCartModel> | undefined) ?? createCartModel();
