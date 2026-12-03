import mongoose, { Schema } from "mongoose";

const userAttendanceAccessSchema = new Schema({
  accessType: { type: String, enum: ["Attendance Management", "User Attendance"], required: true },
  accessMode: { type: String, enum: ["Designation Wise", "User Wise"], required: true },
  designationId: { type: Schema.Types.ObjectId, ref: "Designation", default: null },
  userId: { type: Schema.Types.ObjectId, ref: "User", default: null },
  allowedDesignationIds: [{ type: Schema.Types.ObjectId, ref: "Designation" }],
}, { timestamps: true });

userAttendanceAccessSchema.index({ accessType: 1, accessMode: 1, designationId: 1, userId: 1 }, { unique: true });

export const UserAttendanceAccess = mongoose.model("UserAttendanceAccess", userAttendanceAccessSchema);
