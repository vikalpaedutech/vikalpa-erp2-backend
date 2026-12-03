import mongoose, { Schema } from "mongoose";
const locationSchema = new Schema({
  type: { type: String, enum: ["CENTRAL_INVENTORY", "CENTER", "CLASSROOM", "INDIVIDUAL"], default: "CENTRAL_INVENTORY" },
  districtId: { type: Schema.Types.ObjectId, ref: "District", default: null },
  districtName: { type: String, default: "" },
  blockId: { type: Schema.Types.ObjectId, ref: "Block", default: null },
  blockName: { type: String, default: "" },
  centerId: { type: Schema.Types.ObjectId, ref: "Center", default: null },
  centerName: { type: String, default: "" },
  classId: { type: String, default: "" },
  className: { type: String, default: "" },
  userId: { type: Schema.Types.ObjectId, ref: "User", default: null },
  userName: { type: String, default: "" },
}, { _id: false });
const schema = new Schema({
  transactionId: { type: String, unique: true, index: true },
  assetId: { type: Schema.Types.ObjectId, ref: "InventoryAsset", required: true, index: true },
  assetCode: { type: String, default: "" },
  transactionType: { type: String, enum: ["ASSIGN", "RETURN", "TRANSFER", "CANCEL"], required: true },
  fromLocation: { type: locationSchema, default: () => ({ type: "CENTRAL_INVENTORY" }) },
  toLocation: { type: locationSchema, default: () => ({ type: "CENTRAL_INVENTORY" }) },
  referenceId: { type: Schema.Types.ObjectId, ref: "InventoryAssignment", default: null },
  transactionDate: { type: Date, default: Date.now },
  performedBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
  remarks: { type: String, default: "" },
}, { timestamps: true });
schema.pre("validate", function () {
  if (!this.transactionId) this.transactionId = `TRX-${new Date(this.transactionDate || Date.now()).getFullYear()}-${new mongoose.Types.ObjectId().toString().slice(-8)}`;
});
export const InventoryTransaction = mongoose.model("InventoryTransaction", schema);
