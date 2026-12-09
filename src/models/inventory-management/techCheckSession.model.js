import mongoose, { Schema } from "mongoose";
const schema = new Schema({
  districtId: { type: Schema.Types.ObjectId, ref: "District", required: true, index: true },
  blockId: { type: Schema.Types.ObjectId, ref: "Block", required: true, index: true },
  centerId: { type: Schema.Types.ObjectId, ref: "Center", required: true, index: true },
  classId: { type: String, required: true, trim: true },
  checkDate: { type: Date, required: true, index: true },
  submittedBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
  submittedAt: { type: Date, default: null },
  status: { type: String, enum: ["DRAFT", "SUBMITTED"], default: "SUBMITTED", index: true },
}, { timestamps: true });
// No unique compound index: one session contains multiple asset records.
export const TechCheckSession = mongoose.model("TechCheckSession", schema);
