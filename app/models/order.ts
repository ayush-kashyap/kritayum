import "server-only";
import { deleteModel, Schema, model, models, type InferSchemaType } from "mongoose";
import { COUPON_KINDS } from "@/app/lib/coupon-rules";
import { PRINT_AREAS } from "@/app/lib/custom-print";
import {
  ORDER_STATUSES,
  PAYMENT_METHODS,
  REFUND_STATUSES,
  REQUEST_DETAILS_MAX,
  REQUEST_KINDS,
  REQUEST_NOTE_MAX,
  REQUEST_REASONS,
  REQUEST_STATUSES,
} from "@/app/lib/order-rules";
import { RETURN_POLICIES } from "@/app/lib/product-view";
import { SHIPMENT_MAX } from "@/app/lib/shipment";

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

// The customer's own design printed on an item, copied from their saved design when the order was
// placed, with what printing in each place cost then (see app/models/design.ts)
const orderDesignSchema = new Schema(
  {
    designId: { type: Schema.Types.ObjectId, required: true },
    prints: {
      type: [
        new Schema(
          {
            area: { type: String, enum: PRINT_AREAS, required: true },
            // Its file in the R2 bucket. Its address comes from the key wherever it's shown, so the
            // same order works with every environment's bucket address. url: only on orders placed
            // before that, and not read.
            key: { type: String, required: true },
            url: String,
            name: { type: String, required: true },
            width: { type: Number, required: true },
            height: { type: Number, required: true },
            // What printing here added to each piece, in rupees
            price: { type: Number, required: true, min: 0 },
            // Where the place was on the product's photo when it was bought (see PrintSpot in
            // custom-print.ts), for the preview. Left out when it wasn't marked.
            spot: {
              type: new Schema({ image: String, x: Number, y: Number, w: Number, h: Number }, { _id: false }),
              default: undefined,
            },
          },
          { _id: false },
        ),
      ],
      required: true,
    },
    note: String,
    // What printing added to each piece's price, in rupees: the prints' prices together
    extra: { type: Number, required: true, min: 0 },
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
    // The main photo's key in the R2 bucket, or a full address on orders placed before keys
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
    // For a custom print: the design printed on it. Its printing is in price and mrp.
    design: { type: orderDesignSchema, default: undefined },
  },
  { _id: false },
);

// A return or replacement the customer asked for, for one item (a product in one size). One per item.
const orderRequestSchema = new Schema(
  {
    product: { type: Schema.Types.ObjectId, ref: "Product", required: true },
    size: { type: String, required: true },
    // For a custom print, its design's id (the item's design.designId), as the same product and size
    // can be bought with more than one design
    design: Schema.Types.ObjectId,
    kind: { type: String, enum: REQUEST_KINDS, required: true },
    // How many of the pieces bought
    quantity: { type: Number, required: true, min: 1 },
    reason: { type: String, enum: Object.keys(REQUEST_REASONS), required: true },
    details: { type: String, trim: true, maxlength: REQUEST_DETAILS_MAX },
    // For a replacement: the size wanted, which may be the same
    newSize: String,
    status: { type: String, enum: REQUEST_STATUSES, required: true, default: "requested" },
    requestedAt: { type: Date, required: true },
    // The shop's note to the customer, and when it last changed the request
    note: { type: String, trim: true, maxlength: REQUEST_NOTE_MAX },
    updatedAt: Date,
    // A completed return's money back
    refund: {
      type: new Schema(
        {
          amount: { type: Number, required: true, min: 0 },
          status: { type: String, enum: REFUND_STATUSES, required: true },
          refundedAt: Date,
          razorpayRefundId: String,
        },
        { _id: false },
      ),
      default: undefined,
    },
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
    // Paying online, the order's pieces are held for it until holdUntil (see holdStock in orders.ts),
    // then given back (holdReleasedAt). replacedAt: the customer started another checkout instead,
    // so a payment that still comes for this one is refunded. lateClaimedAt: a payment that came
    // after the hold is being dealt with.
    holdUntil: Date,
    holdReleasedAt: Date,
    replacedAt: Date,
    lateClaimedAt: Date,
    // Payments made for an order that already had one, each refunded
    extraPayments: {
      type: [new Schema({ id: { type: String, required: true }, at: { type: Date, required: true }, refundId: String }, { _id: false })],
      default: undefined,
    },
  },
  { _id: false },
);

// The coupon the order used, as it was when the order was placed
const orderCouponSchema = new Schema(
  {
    // The coupon's id: its uses are counted by it, so a new coupon with the same code starts afresh
    couponId: { type: Schema.Types.ObjectId, ref: "Coupon", required: true },
    code: { type: String, required: true },
    kind: { type: String, enum: COUPON_KINDS, required: true },
    // What it offered, like "50% off, up to ₹300"
    summary: { type: String, required: true },
    // Taken off the order's total, in rupees
    discount: { type: Number, required: true, min: 0 },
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

// How it travels once it ships, as far as the shop filled it in (see app/lib/shipment.ts)
const shipmentSchema = new Schema(
  {
    courier: { type: String, trim: true, maxlength: SHIPMENT_MAX.courier },
    trackingNumber: { type: String, trim: true, maxlength: SHIPMENT_MAX.trackingNumber },
    trackingUrl: { type: String, trim: true, maxlength: SHIPMENT_MAX.trackingUrl },
  },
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
    // Razorpay's refund, when it was sent through Razorpay
    razorpayRefundId: String,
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
    // The coupon used, if any. Left out when none.
    coupon: { type: orderCouponSchema, default: undefined },
    // subtotal + delivery − the coupon's discount
    total: rupees,
    status: { type: String, enum: ORDER_STATUSES, required: true },
    payment: { type: paymentSchema, required: true },
    tracking: { type: trackingSchema, default: undefined },
    // The courier and tracking number; left out until the shop gives any
    shipment: { type: shipmentSchema, default: undefined },
    cancellation: { type: cancellationSchema, default: undefined },
    refund: { type: refundSchema, default: undefined },
    // When the customer last changed the delivery address (allowed until the order is packed)
    addressChangedAt: Date,
    // Returns and replacements asked for since
    requests: { type: [orderRequestSchema], default: [] },
    // The pieces this order took from the shop's stock, to give back if it's cancelled: only products
    // whose stock is counted. Taken when the order is placed, or paid for online; removed once given back.
    stockTaken: {
      type: [
        new Schema(
          { product: { type: Schema.Types.ObjectId, required: true }, size: { type: String, required: true }, quantity: { type: Number, required: true } },
          { _id: false },
        ),
      ],
      default: undefined,
    },
    // When the customer was emailed that the order is placed. Not set when the email failed, or for
    // orders placed before these emails.
    confirmationEmailedAt: Date,
    // Cancelled while on its way: its pieces go back to the stock once the parcel is back with the
    // shop, which the admin panel notes (see receiveParcel in admin-orders.ts)
    awaitingParcelBack: Boolean,
    // What the shop's team changed, oldest first: who and when (see recordChange in admin-orders.ts)
    history: {
      type: [
        new Schema(
          {
            at: { type: Date, required: true },
            by: { type: Schema.Types.ObjectId, ref: "User" },
            name: String,
            action: { type: String, required: true },
          },
          { _id: false },
        ),
      ],
      default: undefined,
    },
  },
  { timestamps: true },
);

orderSchema.index({ user: 1, checkoutKey: 1 }, { unique: true });
// A customer's orders, newest first
orderSchema.index({ user: 1, status: 1, createdAt: -1 });
// The admin panel's list, newest first, by status
orderSchema.index({ status: 1, createdAt: -1 });
// How many orders used a coupon
orderSchema.index({ "coupon.couponId": 1, status: 1 }, { partialFilterExpression: { "coupon.couponId": { $exists: true } } });
// Holds that have run out, for giving their pieces back
orderSchema.index({ "payment.holdUntil": 1 }, { partialFilterExpression: { status: "awaiting-payment" } });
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
