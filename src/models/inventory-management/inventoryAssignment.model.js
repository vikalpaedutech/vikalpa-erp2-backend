import mongoose, { Schema } from "mongoose";
const schema = new Schema({
  assignmentId: { type: String, unique: true, index: true },
  assignmentType: { type: String, enum: ["CENTER", "CLASS", "INDIVIDUAL"], required: true },
  destination: {
    districtId: { type: Schema.Types.ObjectId, ref: "District", default: null },
    districtName: { type: String, default: "" },
    blockId: { type: Schema.Types.ObjectId, ref: "Block", default: null },
    blockName: { type: String, default: "" },
    centerId: { type: Schema.Types.ObjectId, ref: "Center", default: null },
    centerName: { type: String, default: "" },
    classId: { type: String, default: "" },
    className: { type: String, default: "" },
  },
  assignedTo: { userId: { type: Schema.Types.ObjectId, ref: "User", default: null }, name: { type: String, default: "" } },
  handoverPerson: { type: String, default: "" },
  assignmentDate: { type: Date, default: Date.now },
  assignedBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
  remarks: { type: String, default: "" },
  status: { type: String, enum: ["ACTIVE", "CANCELLED"], default: "ACTIVE", index: true },
}, { timestamps: true });
schema.pre("validate", function () {
  if (!this.assignmentId) this.assignmentId = `ASN-${new Date(this.assignmentDate || Date.now()).getFullYear()}-${new mongoose.Types.ObjectId().toString().slice(-8)}`;
});
export const InventoryAssignment = mongoose.model("InventoryAssignment", schema);
