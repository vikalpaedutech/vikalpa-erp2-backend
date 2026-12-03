import mongoose, { Schema } from "mongoose";
const schema = new Schema({
  assetId: { type: String, unique: true, index: true },
  categoryId: { type: Schema.Types.ObjectId, ref: "InventoryCategory", required: true },
  itemId: { type: Schema.Types.ObjectId, ref: "InventoryItem", required: true, index: true },
  batchId: { type: Schema.Types.ObjectId, ref: "InventoryBatch", default: null, index: true },
  brand: { type: String, trim: true, default: "" },
  modelNumber: { type: String, trim: true, default: "" },
  serialNumber: { type: String, trim: true, uppercase: true, default: "" },
  description: { type: String, default: "" },
  purchaseDate: { type: Date, required: true },
  vendorName: { type: String, trim: true, default: "" },
  invoiceNumber: { type: String, default: "" },
  purchaseCost: { type: Number, min: 0, default: 0 },
  warrantyPeriodMonths: { type: Number, min: 0, default: 0 },
  warrantyExpiryDate: { type: Date, default: null },
  specifications: { type: Schema.Types.Mixed, default: {} },
  photographUrl: { type: String, default: "" },
  providedBy: { type: String, enum: ["VFT", "School", "Department", "HDFC", "DSE"], default: "VFT" },
  invoiceKey: { type: String, default: "" },
  invoiceUrl: { type: String, default: "" },
  qrCodeValue: { type: String, default: "" },
  barcodeValue: { type: String, default: "" },
  initialCondition: { type: String, enum: ["New", "Good", "Fair", "Damaged"], default: "New" },
  conditionRemarks: { type: String, default: "" },
  status: { type: String, enum: ["AVAILABLE", "ASSIGNED", "MAINTENANCE", "DAMAGED", "RETIRED"], default: "AVAILABLE", index: true },
  currentAssignmentId: { type: Schema.Types.ObjectId, ref: "InventoryAssignment", default: null },
  currentLocation: {
    type: { type: String, enum: ["CENTRAL_INVENTORY", "CENTER", "CLASSROOM", "INDIVIDUAL"], default: "CENTRAL_INVENTORY" },
    districtId: { type: Schema.Types.ObjectId, ref: "District", default: null },
    blockId: { type: Schema.Types.ObjectId, ref: "Block", default: null },
    centerId: { type: Schema.Types.ObjectId, ref: "Center", default: null },
    classId: { type: String, default: "" },
    userId: { type: Schema.Types.ObjectId, ref: "User", default: null },
  },
  registeredBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
}, { timestamps: true });
schema.pre("validate", function() {
  if (!this.assetId) this.assetId = `AST-${new Date().getFullYear()}-${new mongoose.Types.ObjectId().toString().slice(-8)}`;
  if (!this.qrCodeValue && this.assetId) this.qrCodeValue = this.assetId;
  if (!this.barcodeValue && this.assetId) this.barcodeValue = this.assetId;
  if (this.purchaseDate && this.warrantyPeriodMonths) {
    const expiry = new Date(this.purchaseDate); expiry.setMonth(expiry.getMonth() + this.warrantyPeriodMonths);
    this.warrantyExpiryDate = expiry;
  }
});
schema.index({ serialNumber: 1 }, { unique: true, partialFilterExpression: { serialNumber: { $type: "string", $gt: "" } } });
export const InventoryAsset = mongoose.model("InventoryAsset", schema);
