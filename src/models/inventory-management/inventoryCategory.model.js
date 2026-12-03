import mongoose, { Schema } from "mongoose";
const schema = new Schema({
  name: { type: String, required: true, trim: true },
  code: { type: String, required: true, trim: true, uppercase: true },
  description: { type: String, default: "" },
  parentCategoryId: { type: Schema.Types.ObjectId, ref: "InventoryCategory", default: null },
  isActive: { type: Boolean, default: true },
}, { timestamps: true });
schema.index({ code: 1 }, { unique: true });
schema.index({ name: 1 });
export const InventoryCategory = mongoose.model("InventoryCategory", schema);
