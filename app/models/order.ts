import "server-only";
import { deleteModel, Schema, model, models, type InferSchemaType } from "mongoose";
import {
  ORDER_STATUSES,
  PAYMENT_METHODS,
  REFUND_STATUSES,
  REQUEST_DETAILS_MAX,
  REQUEST_KINDS,
  REQUEST_REASONS,
  REQUEST_STATUSES,
} from "@/app/lib/order-rules";
import { RETURN_POLICIES } from "@/app/lib/product-view";

// The product's return policy as it was when the order was placed (see product-view.ts)
const orderReturnsSchema = new Schema(
  {
    policy: { type: String, enum: RETURN_POLICIES, required: true },
    // Days from delivery, for returns and exchanges
    days: Number,
    note: String,
  },
  { _id: false },
);

// A product bought in one size, as it was when the order was placed: later changes to the product,
// its price or its photos don't change the order
const orderItemSchema = new Schema(
  {
    product: { type: Schema.Types.ObjectId, ref: "Product", required: true },
    slug: { type: String, required: true },
    name: { type: String, required: true },
    colour: String,
    image: String,
    size: { type: String, required: true },
    quantity: { type: Number, required: true, min: 1 },
    // Per piece, in rupees
    price: { type: Number, required: true, min: 0 },
    mrp: { type: Number, required: true, min: 0 },
    // The product's shipping fee, in rupees, counted once in the order's delivery. Orders placed
    // before shipping fees have none.
    shippingFee: { type: Number, min: 0 },
    // How it can be sent back. Left out when the product had no policy, and on orders placed before
    // policies were copied: the order page then goes by the product's policy now.
    returns: { type: orderReturnsSchema, default: undefined },
  },
  { _id: false },
);

// A return or replacement the customer asked for, for one item (a product in one size). One per item.
const orderRequestSchema = new Schema(
  {
    product: { type: Schema.Types.ObjectId, ref: "Product", required: true },
    size: { type: String, required: true },
    kind: { type: String, enum: REQUEST_KINDS, required: true },
    // How many of the pieces bought
    quantity: { type: Number, required: true, min: 1 },
    reason: { type: String, enum: Object.keys(REQUEST_REASONS), required: true },
    details: { type: String, trim: true, maxlength: REQUEST_DETAILS_MAX },
    // For a replacement: the size wanted, which may be the same
    newSize: String,
    status: { type: String, enum: REQUEST_STATUSES, required: true, default: "requested" },
    requestedAt: { type: Date, required: true },
  },
  { _id: false },
);

// Where it's delivered, copied from the customer's saved address, so editing or removing that
// address afterwards doesn't move an order already placed
const orderAddressSchema = new Schema(
  {
    fullName: { type: String, required: true },
    phone: { type: String, required: true },
    line1: { type: String, required: true },
    line2: String,
    landmark: String,
    city: { type: String, required: true },
    state: { type: String, required: true },
    pincode: { type: String, required: true },
  },
  { _id: false },
);

// How it's paid for
const paymentSchema = new Schema(
  {
    method: { type: String, enum: PAYMENT_METHODS, required: true },
    // Paying online: Razorpay's order for the amount, and the payment once it's made
    razorpayOrderId: String,
    razorpayPaymentId: String,
    paidAt: Date,
  },
  { _id: false },
);

const rupees = { type: Number, required: true, min: 0 };

// When the shop moved the order to each step (see STEP_DATE_FIELDS in order-rules.ts). Moving it
// back clears the later steps' dates.
const trackingSchema = new Schema(
  { packedAt: Date, shippedAt: Date, outForDeliveryAt: Date, deliveredAt: Date },
  { _id: false },
);

// Who cancelled it, when and why, and what it cost the customer
const cancellationSchema = new Schema(
  {
    at: { type: Date, required: true },
    by: { type: String, enum: ["customer", "shop"], required: true },
    // A CANCEL_REASONS key when the customer cancelled; the shop's own words otherwise
    reason: { type: String, trim: true, maxlength: 300 },
    // In rupees, taken from the refund: only for orders paid online and cancelled once shipped
    charge: { type: Number, required: true, min: 0, default: 0 },
    // Where it was when cancelled
    statusBefore: { type: String, enum: ORDER_STATUSES },
  },
  { _id: false },
);

// What's owed back on a cancelled order paid online: the total less any charge. The shop refunds it
// (in Razorpay's dashboard for now) and marks it refunded in the admin panel.
const refundSchema = new Schema(
  {
    amount: { type: Number, required: true, min: 0 },
    status: { type: String, enum: REFUND_STATUSES, required: true },
    refundedAt: Date,
  },
  { _id: false },
);

const orderSchema = new Schema(
  {
    // What the customer and the shop call it, like KYM48302917 (see order-rules.ts)
    number: { type: String, required: true, unique: true },
    user: { type: Schema.Types.ObjectId, ref: "User", required: true },
    // Sent by the checkout page, so pressing the button twice, or a retried request, makes one order
    checkoutKey: { type: String, required: true },
    items: {
      type: [orderItemSchema],
      validate: { validator: (items: unknown[]) => items.length > 0, message: "An order needs at least one item" },
    },
    address: { type: orderAddressSchema, required: true },
    // In rupees, worked out from the cart when the order was placed
    totalMrp: rupees,
    discount: rupees,
    subtotal: rupees,
    // What shipping cost: each product's shipping fee, once (see shippingFor in cart-rules.ts)
    delivery: rupees,
    // The shipping fees waived because it was the customer's first order. Left out when none.
    shippingWaived: { type: Number, min: 0 },
    total: rupees,
    status: { type: String, enum: ORDER_STATUSES, required: true },
    payment: { type: paymentSchema, required: true },
    tracking: { type: trackingSchema, default: undefined },
    cancellation: { type: cancellationSchema, default: undefined },
    refund: { type: refundSchema, default: undefined },
    // When the customer last changed the delivery address (allowed until the order is packed)
    addressChangedAt: Date,
    // Returns and replacements asked for since
    requests: { type: [orderRequestSchema], default: [] },
    // When the customer was emailed that the order is placed. Not set when the email failed, or for
    // orders placed before these emails.
    confirmationEmailedAt: Date,
  },
  { timestamps: true },
);

orderSchema.index({ user: 1, checkoutKey: 1 }, { unique: true });
// A customer's orders, newest first
orderSchema.index({ user: 1, status: 1, createdAt: -1 });
// The admin panel's list, newest first, by status
orderSchema.index({ status: 1, createdAt: -1 });
// Razorpay's messages about a payment name its order
orderSchema.index(
  { "payment.razorpayOrderId": 1 },
  { unique: true, partialFilterExpression: { "payment.razorpayOrderId": { $type: "string" } } },
);

export type Order = InferSchemaType<typeof orderSchema>;

const createOrderModel = () => model("Order", orderSchema);

// Made once. In development a hot reload runs this file again, and the model is made afresh so
// schema changes apply: an old one would silently drop fields added since the server started.
if (models.Order && process.env.NODE_ENV !== "production") deleteModel("Order");
export const OrderModel = (models.Order as ReturnType<typeof createOrderModel> | undefined) ?? createOrderModel();
