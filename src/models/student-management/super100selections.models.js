import mongoose, { Schema } from "mongoose";

const super100SelectionSchema = new Schema({
  unqId: { type: String, trim: true, unique: true, sparse: true },
  srn: { type: String, trim: true, default: "" },
  rollnumber: { type: String, trim: true, default: "" },
  batch: { type: String, trim: true, default: "" },
  student: { type: String, trim: true, default: "" },
  father: { type: String, trim: true, default: "" },
  districtName: { type: String, trim: true, default: "" },
  blockName: { type: String, trim: true, default: "" },
  village: { type: String, trim: true, default: "" },
  category: { type: String, trim: true, default: "" },
  gender: { type: String, trim: true, default: "" },
  parentProfession: { type: String, trim: true, default: "" },
  parentIncome: { type: String, trim: true, default: "" },
  placementDone: { type: Boolean, default: false },
  placementDetails: { type: String, trim: true, default: "" },
  admissionYear: { type: String, trim: true, default: "" },
  packagesInLpa: { type: String, trim: true, default: "" },
  collegeType: { type: String, trim: true, default: "" },
  collegeStatus: { type: String, trim: true, default: "" },
  course: { type: String, trim: true, default: "" },
  collegeName: { type: String, trim: true, default: "" },
  branch: { type: String, trim: true, default: "" },
  schoolName10th: { type: String, trim: true, default: "" },
  fatherContact: { type: String, trim: true, default: "" },
  personalContact: { type: String, trim: true, default: "" },
  whatsapp: { type: String, trim: true, default: "" },
  alterNateContact: { type: String, trim: true, default: "" },
  isActive: { type: Boolean, default: true },
  inactiveRemark: { type: String, trim: true, default: "" },
  inactiveAt: { type: Date, default: null },
  dataUpdatedBy: { userId: { type: Schema.Types.ObjectId, ref: "User", default: null }, updatedAt: { type: Date, default: null }, remark: { type: String, trim: true, default: "" } },
}, { timestamps: true });

super100SelectionSchema.index({ isActive: 1, student: 1, srn: 1 });
export const Super100Selection = mongoose.model("Super100Selection", super100SelectionSchema);
