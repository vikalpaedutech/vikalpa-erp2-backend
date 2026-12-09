import mongoose, { Schema } from "mongoose";
const schema = new Schema({
  sessionId: { type: Schema.Types.ObjectId, ref: "TechCheckSession", required: true, index: true },
  assetId: { type: Schema.Types.ObjectId, ref: "InventoryAsset", required: true, index: true },
  assetCode: { type: String, default: "" },
  itemName: { type: String, default: "" },
  healthStatus: { type: String, enum: ["WORKING", "NOT_WORKING", "NOT_AVAILABLE"], required: true },
  remarks: { type: String, default: "" },
  checkedBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
  checkedAt: { type: Date, default: Date.now },
}, { timestamps: true });
schema.index({ sessionId: 1, assetId: 1 }, { unique: true });
export const TechCheckRecord = mongoose.model("TechCheckRecord", schema);
