import mongoose, { Schema } from "mongoose";
const schema = new Schema({
  name: { type: String, required: true, trim: true },
  categoryId: { type: Schema.Types.ObjectId, ref: "InventoryCategory", required: true, index: true },
  brand: { type: String, trim: true, default: "" },
  modelNumber: { type: String, trim: true, default: "" },
  description: { type: String, default: "" },
  trackingType: { type: String, enum: ["INDIVIDUAL", "QUANTITY"], default: "INDIVIDUAL" },
  unitOfMeasurement: { type: String, default: "Piece" },
  isActive: { type: Boolean, default: true },
}, { timestamps: true });
schema.index({ categoryId: 1, name: 1, brand: 1, modelNumber: 1 });
export const InventoryItem = mongoose.model("InventoryItem", schema);
