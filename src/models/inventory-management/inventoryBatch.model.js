import mongoose, { Schema } from "mongoose";
const schema = new Schema({
  batchId: { type: String, unique: true, index: true },
  purchaseDate: { type: Date, required: true },
  vendorName: { type: String, required: true, trim: true },
  invoiceNumber: { type: String, trim: true, default: "" },
  invoiceUrl: { type: String, default: "" },
  totalQuantity: { type: Number, required: true, min: 1 },
  totalPurchaseAmount: { type: Number, min: 0, default: 0 },
  remarks: { type: String, default: "" },
  createdBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
}, { timestamps: true });
schema.pre("validate", function() {
  if (!this.batchId) this.batchId = `BATCH-${new Date(this.purchaseDate || Date.now()).getFullYear()}-${new mongoose.Types.ObjectId().toString().slice(-6)}`;
});
export const InventoryBatch = mongoose.model("InventoryBatch", schema);
