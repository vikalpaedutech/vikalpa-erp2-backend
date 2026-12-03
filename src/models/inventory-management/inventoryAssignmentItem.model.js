import mongoose, { Schema } from "mongoose";
const schema = new Schema({
  assignmentId: { type: Schema.Types.ObjectId, ref: "InventoryAssignment", required: true, index: true },
  assetId: { type: Schema.Types.ObjectId, ref: "InventoryAsset", required: true, index: true },
  assetCode: { type: String, default: "" },
  itemName: { type: String, default: "" },
  status: { type: String, enum: ["ASSIGNED", "RETURNED"], default: "ASSIGNED", index: true },
  remarks: { type: String, default: "" },
  assignedDate: { type: Date, default: Date.now },
  returnedDate: { type: Date, default: null },
}, { timestamps: true });
schema.index({ assignmentId: 1, assetId: 1 }, { unique: true });
export const InventoryAssignmentItem = mongoose.model("InventoryAssignmentItem", schema);
