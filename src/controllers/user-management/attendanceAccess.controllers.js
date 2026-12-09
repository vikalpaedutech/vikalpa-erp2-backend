import mongoose from "mongoose";
import { UserAttendanceAccess } from "../../models/user-management/userAttendanceAccess.models.js";
import { Role } from "../../models/permissions-management/role.models.js";
import { User } from "../../models/user.models.js";
import { UserRole } from "../../models/user-management/userRole.models.js";
import { asyncHandler } from "../../utils/async-handler.js";
import { ApiError } from "../../utils/api-error.js";
import { getAccessBasedAttendance as getAttendanceData, getAllowedAttendanceTargetRoles } from "../../services/user-managment/attendanceAccess.services.js";

export const getAccessBasedUserAttendance = asyncHandler(async (req, res) => {
  const viewerId = req.user?._id;
  if (!viewerId) throw new ApiError(401, "Unauthorized user.");
  const { fromDate, toDate, attendanceType, status, attendanceSource } = req.query;
  const result = await getAttendanceData({ viewerId, fromDate, toDate, attendanceType, status, attendanceSource });
  return res.status(200).json({ success: true, message: "Access based user attendance fetched successfully.", data: result });
});

const validId = (id) => mongoose.Types.ObjectId.isValid(String(id || ""));

export const getUserAttendanceAccessConfig = asyncHandler(async (req, res) => {
  const { accessType = "User Attendance", accessMode = "Role Wise" } = req.query;
  const [roles, users, entries] = await Promise.all([
    Role.find({ isActive: true }).select("_id roleName roleCode").sort({ roleName: 1 }).lean(),
    User.find({ isActive: true }).select("_id name email userId").sort({ name: 1 }).lean(),
    UserAttendanceAccess.find({ accessType, accessMode })
      .populate("roleId", "roleName roleCode")
      .populate("userId", "name email userId")
      .populate("allowedRoleIds", "roleName roleCode")
      .lean(),
  ]);
  return res.json({ success: true, data: { roles, users, entries } });
});

export const saveUserAttendanceAccessConfig = asyncHandler(async (req, res) => {
  const { accessType, accessMode, entries = [] } = req.body || {};
  if (!["Attendance Management", "User Attendance"].includes(accessType)) throw new ApiError(400, "Invalid access type.");
  if (!["Role Wise", "User Wise"].includes(accessMode)) throw new ApiError(400, "Invalid access mode.");
  if (!Array.isArray(entries)) throw new ApiError(400, "Entries must be an array.");

  const normalized = entries.map((entry) => {
    const subjectId = accessMode === "Role Wise" ? entry.roleId : entry.userId;
    if (!validId(subjectId)) throw new ApiError(400, "Every access row must have a valid role or user.");
    const allowedRoleIds = [...new Set((entry.allowedRoleIds || []).map(String))];
    if (allowedRoleIds.some((id) => !validId(id))) throw new ApiError(400, "Invalid target role.");
    return {
      accessType, accessMode,
      roleId: accessMode === "Role Wise" ? subjectId : null,
      userId: accessMode === "User Wise" ? subjectId : null,
      allowedRoleIds,
    };
  });

  await UserAttendanceAccess.deleteMany({ accessType, accessMode });
  if (normalized.length) await UserAttendanceAccess.insertMany(normalized);
  return res.json({ success: true, message: "User attendance access saved successfully." });
});

export const getMyAllowedAttendanceDesignations = asyncHandler(async (req, res) => {
  const accessType = req.query.accessType === "Attendance Management" ? "Attendance Management" : "User Attendance";
  const allowedRoleIds = await getAllowedAttendanceTargetRoles(req.user?._id, accessType);
  const [userSpecific, viewerRoleMappings] = await Promise.all([
    UserAttendanceAccess.exists({ accessType, accessMode: "User Wise", userId: req.user?._id }),
    UserRole.find({ userId: req.user?._id, isActive: true }).select("roleId").lean(),
  ]);
  const roleSpecific = viewerRoleMappings.length
    ? await UserAttendanceAccess.exists({ accessType, accessMode: "Role Wise", roleId: { $in: viewerRoleMappings.map((x) => x.roleId) } })
    : false;
  return res.json({ success: true, data: { configured: Boolean(userSpecific || roleSpecific), allowedRoleIds } });
});
