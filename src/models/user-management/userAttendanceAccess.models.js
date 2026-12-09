import mongoose, { Schema } from "mongoose";

const userAttendanceAccessSchema = new Schema({
  accessType: { type: String, enum: ["Attendance Management", "User Attendance"], required: true },
  accessMode: { type: String, enum: ["Role Wise", "User Wise", "Designation Wise"], required: true },
  // Role-based fields are used by the current attendance access configuration.
  roleId: { type: Schema.Types.ObjectId, ref: "Role", default: null },
  userId: { type: Schema.Types.ObjectId, ref: "User", default: null },
  allowedRoleIds: [{ type: Schema.Types.ObjectId, ref: "Role" }],
  // Legacy designation fields are retained so existing stored configurations remain readable.
  designationId: { type: Schema.Types.ObjectId, ref: "Designation", default: null },
  allowedDesignationIds: [{ type: Schema.Types.ObjectId, ref: "Designation" }],
}, { timestamps: true });

// Separate unique keys for role-wise and user-wise configurations.
userAttendanceAccessSchema.index(
  { accessType: 1, accessMode: 1, roleId: 1 },
  { unique: true, partialFilterExpression: { accessMode: "Role Wise" } }
);
userAttendanceAccessSchema.index(
  { accessType: 1, accessMode: 1, userId: 1 },
  { unique: true, partialFilterExpression: { accessMode: "User Wise" } }
);
userAttendanceAccessSchema.index(
  { accessType: 1, accessMode: 1, designationId: 1 },
  { unique: true, partialFilterExpression: { accessMode: "Designation Wise" } }
);

export const UserAttendanceAccess = mongoose.model("UserAttendanceAccess", userAttendanceAccessSchema);
