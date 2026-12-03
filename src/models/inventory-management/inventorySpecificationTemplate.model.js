import mongoose, { Schema } from "mongoose";
const fieldSchema = new Schema({
  name: { type: String, required: true, trim: true },
  key: { type: String, required: true, trim: true, lowercase: true },
  type: { type: String, enum: ["text", "number", "select", "textarea", "date", "boolean"], default: "text" },
  options: [{ type: String, trim: true }],
  required: { type: Boolean, default: false },
}, { _id: false });
const schema = new Schema({
  itemId: { type: Schema.Types.ObjectId, ref: "InventoryItem", required: true, unique: true, index: true },
  fields: { type: [fieldSchema], default: [] },
  isActive: { type: Boolean, default: true },
}, { timestamps: true });
export const InventorySpecificationTemplate = mongoose.model("InventorySpecificationTemplate", schema);
