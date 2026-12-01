import mongoose, { Schema } from "mongoose";

const onboardingInvitationSchema = new Schema({
  name: { type: String, required: true, trim: true },
  email: { type: String, required: true, lowercase: true, trim: true, index: true },
  contact: { type: String, trim: true, default: "" },
  userId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
  departmentId: { type: Schema.Types.ObjectId, ref: "Department", required: true },
  designationId: { type: Schema.Types.ObjectId, ref: "Designation", required: true },
  roleId: { type: Schema.Types.ObjectId, ref: "Role", required: true },
  tokenHash: { type: String, required: true, select: false },
  expiresAt: { type: Date, required: true, index: true },
  status: { type: String, enum: ["Pending", "Completed", "Expired"], default: "Pending", index: true },
  invitedBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
  completedAt: { type: Date, default: null }
}, { timestamps: true, collection: "onboardingInvitations" });

onboardingInvitationSchema.index({ email: 1, status: 1 });
export const OnboardingInvitation = mongoose.models.OnboardingInvitation || mongoose.model("OnboardingInvitation", onboardingInvitationSchema);
