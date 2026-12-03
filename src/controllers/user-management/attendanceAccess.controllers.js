import mongoose from "mongoose";
import { UserAttendanceAccess } from "../../models/user-management/userAttendanceAccess.models.js";
import { Designation } from "../../models/program-management/designation.models.js";
import { User } from "../../models/user.models.js";
import { UserDesignation } from "../../models/user-management/userDesignation.models.js";
import { asyncHandler } from "../../utils/async-handler.js";
import { ApiError } from "../../utils/api-error.js";
import { getAccessBasedAttendance as getAttendanceData, getAllowedAttendanceTargetDesignations } from "../../services/user-managment/attendanceAccess.services.js";

export const getAccessBasedUserAttendance = asyncHandler(async (req, res) => {
  const viewerId = req.user?._id;
  if (!viewerId) throw new ApiError(401, "Unauthorized user.");
  const { fromDate, toDate, attendanceType, status, attendanceSource } = req.query;
  const result = await getAttendanceData({ viewerId, fromDate, toDate, attendanceType, status, attendanceSource });
  return res.status(200).json({ success: true, message: "Access based user attendance fetched successfully.", data: result });
});

const validId = (id) => mongoose.Types.ObjectId.isValid(String(id || ""));

export const getUserAttendanceAccessConfig = asyncHandler(async (req, res) => {
  const { accessType = "User Attendance", accessMode = "Designation Wise" } = req.query;
  const [designations, users, entries] = await Promise.all([
    Designation.find({ isActive: true }).select("_id designation designationCode").sort({ designation: 1 }).lean(),
    User.find({ isActive: true }).select("_id name email userId designationId").populate("designationId", "designation").sort({ name: 1 }).lean(),
    UserAttendanceAccess.find({ accessType, accessMode }).populate("designationId", "designation").populate("userId", "name email userId").populate("allowedDesignationIds", "designation").lean(),
  ]);
  return res.json({ success: true, data: { designations, users, entries } });
});

export const saveUserAttendanceAccessConfig = asyncHandler(async (req, res) => {
  const { accessType, accessMode, entries = [] } = req.body || {};
  if (!["Attendance Management", "User Attendance"].includes(accessType)) throw new ApiError(400, "Invalid access type.");
  if (!["Designation Wise", "User Wise"].includes(accessMode)) throw new ApiError(400, "Invalid access mode.");
  if (!Array.isArray(entries)) throw new ApiError(400, "Entries must be an array.");

  const normalized = entries.map((entry) => {
    const subjectId = accessMode === "Designation Wise" ? entry.designationId : entry.userId;
    if (!validId(subjectId)) throw new ApiError(400, "Every access row must have a valid designation or user.");
    const allowedDesignationIds = [...new Set((entry.allowedDesignationIds || []).map(String))];
    if (allowedDesignationIds.some((id) => !validId(id))) throw new ApiError(400, "Invalid target designation.");
    return {
      accessType, accessMode,
      designationId: accessMode === "Designation Wise" ? subjectId : null,
      userId: accessMode === "User Wise" ? subjectId : null,
      allowedDesignationIds,
    };
  });

  const Model = UserAttendanceAccess;
  await Model.deleteMany({ accessType, accessMode });
  if (normalized.length) await Model.insertMany(normalized);
  return res.json({ success: true, message: "User attendance access saved successfully." });
});

export const getMyAllowedAttendanceDesignations = asyncHandler(async (req, res) => {
  const accessType = req.query.accessType === "Attendance Management" ? "Attendance Management" : "User Attendance";
  const allowedDesignationIds = await getAllowedAttendanceTargetDesignations(req.user?._id, accessType);
  const [userSpecific, viewerMappings] = await Promise.all([
    UserAttendanceAccess.exists({ accessType, accessMode: "User Wise", userId: req.user?._id }),
    UserDesignation.find({ userId: req.user?._id, isActive: true }).select("designationId").lean(),
  ]);
  const designationSpecific = viewerMappings.length ? await UserAttendanceAccess.exists({ accessType, accessMode: "Designation Wise", designationId: { $in: viewerMappings.map((x) => x.designationId) } }) : false;
  return res.json({ success: true, data: { configured: Boolean(userSpecific || designationSpecific), allowedDesignationIds } });
});
