import crypto from "crypto";
import mongoose from "mongoose";
import { User } from "../../models/user.models.js";
import { Department } from "../../models/program-management/department.models.js";
import { Designation } from "../../models/program-management/designation.models.js";
import { Role } from "../../models/permissions-management/role.models.js";
import { UserRole } from "../../models/user-management/userRole.models.js";
import { UserDesignation } from "../../models/user-management/userDesignation.models.js";
import { UserRegionAccess } from "../../models/user-management/userRegionAccess.models.js";
import { UserAccess } from "../../models/user-management/userAccess.models.js";
import { UserPermission } from "../../models/user-management/userPermission.models.js";
import { asyncHandler } from "../../utils/async-handler.js";
import { ApiError } from "../../utils/api-error.js";
import { ApiResponse } from "../../utils/api-response.js";
import { sendEmail, onboardingInvitationMailgenContent } from "../../utils/mail.js";

const frontendBaseUrl = () => {
  const configured = process.env.FRONTEND_URL || process.env.APP_FRONTEND_URL;
  if (configured) return configured.replace(/\/+$/, "");
  if (process.env.NODE_ENV === "production") return "https://erp.buniyaadhry.com";
  return "http://localhost:5173";
};

export const getOnboardingOptions = asyncHandler(async (req, res) => {
  const [departments, designations, roles] = await Promise.all([
    Department.find({ isActive: true }).sort({ departmentName: 1 }).select("departmentName departmentCode"),
    Designation.find({ isActive: true }).sort({ designation: 1 }).select("departmentId designation designationCode"),
    Role.find({ isActive: true }).sort({ roleName: 1 }).select("roleName roleCode"),
  ]);
  return res.status(200).json(new ApiResponse(200, { departments, designations, roles }, "Onboarding options fetched."));
});


export const getEmployeeOnboardingList = asyncHandler(async (req, res) => {
  const {
    departmentId, designationId, roleId, status, search,
    page = 1, limit = 50,
  } = req.query;

  const pageNumber = Math.max(Number.parseInt(page, 10) || 1, 1);
  const limitNumber = Math.min(Math.max(Number.parseInt(limit, 10) || 50, 1), 100);
  const term = String(search || "").trim();

  // Include every account in Users, not only accounts created by the onboarding flow.
  // Older users may keep designation/role assignments in mapping collections.
  const users = await User.find({})
    .select("userId name email contact isActive onboardingStatus departmentId designationId joiningDate createdAt +employeeDocuments")
    .populate("departmentId", "departmentName")
    .populate({ path: "designationId", select: "designation departmentId", populate: { path: "departmentId", select: "departmentName" } })
    .sort({ createdAt: -1 })
    .lean();

  const userIds = users.map((u) => u._id);
  const [roleMappings, designationMappings] = await Promise.all([
    UserRole.find({ userId: { $in: userIds }, isActive: true })
      .populate("roleId", "roleName roleCode").lean(),
    UserDesignation.find({ userId: { $in: userIds }, isActive: true })
      .populate({ path: "designationId", select: "designation departmentId", populate: { path: "departmentId", select: "departmentName" } })
      .lean(),
  ]);

  const roleByUser = new Map();
  roleMappings.forEach((mapping) => {
    if (mapping.roleId && !roleByUser.has(String(mapping.userId))) {
      roleByUser.set(String(mapping.userId), mapping.roleId);
    }
  });
  const designationByUser = new Map();
  designationMappings
    .sort((a, b) => Number(Boolean(b.isPrimary)) - Number(Boolean(a.isPrimary)))
    .forEach((mapping) => {
      if (mapping.designationId && !designationByUser.has(String(mapping.userId))) {
        designationByUser.set(String(mapping.userId), mapping.designationId);
      }
    });

  let rows = users.map((user) => {
    const mappedDesignation = designationByUser.get(String(user._id));
    const designation = user.designationId || mappedDesignation || null;
    const department = user.departmentId || designation?.departmentId || null;
    const docs = user.employeeDocuments || {};
    const requiredKeys = ["aadhaar", "pan"];
    const uploaded = Object.keys(docs).filter((key) => docs[key]?.fileName);
    return {
      ...user,
      departmentId: department,
      designationId: designation,
      role: roleByUser.get(String(user._id)) || null,
      onboardingStatus: user.onboardingStatus || (user.isActive ? "completed" : "invited"),
      documents: {
        uploaded,
        pending: requiredKeys.filter((key) => !docs[key]?.fileName),
        totalUploaded: uploaded.length,
      },
    };
  });

  if (departmentId && mongoose.Types.ObjectId.isValid(departmentId)) {
    rows = rows.filter((u) => String(u.departmentId?._id || "") === String(departmentId));
  }
  if (designationId && mongoose.Types.ObjectId.isValid(designationId)) {
    rows = rows.filter((u) => String(u.designationId?._id || "") === String(designationId));
  }
  if (roleId && mongoose.Types.ObjectId.isValid(roleId)) {
    rows = rows.filter((u) => String(u.role?._id || "") === String(roleId));
  }
  if (status === "invited" || status === "completed") {
    rows = rows.filter((u) => u.onboardingStatus === status);
  }
  if (term) {
    const normalizedTerm = term.toLowerCase();
    rows = rows.filter((u) =>
      [u.name, u.email, u.contact, u.userId]
        .some((value) => String(value || "").toLowerCase().includes(normalizedTerm))
    );
  }

  const totalUsers = rows.length;
  const totalPages = Math.ceil(totalUsers / limitNumber);
  const paginatedRows = rows.slice((pageNumber - 1) * limitNumber, pageNumber * limitNumber);

  return res.status(200).json(new ApiResponse(200, {
    employees: paginatedRows,
    pagination: {
      totalUsers,
      currentPage: pageNumber,
      totalPages,
      limit: limitNumber,
    },
  }, "Employee onboarding records fetched."));
});

export const deleteOnboardingEmployee = asyncHandler(async (req, res) => {
  const { userId } = req.params;
  if (!mongoose.Types.ObjectId.isValid(userId)) throw new ApiError(400, "Invalid user ID");
  const user = await User.findById(userId);
  if (!user) throw new ApiError(404, "Employee not found");

  // Remove user-specific access/assignment mappings only. Shared master records
  // (Department, Designation and Role) and historical attendance/leave records remain intact.
  await Promise.all([
    UserRole.deleteMany({ userId }),
    UserDesignation.deleteMany({ userId }),
    UserRegionAccess.deleteMany({ userId }),
    UserAccess.deleteMany({ userId }),
    UserPermission.deleteMany({ userId }),
  ]);
  await User.deleteOne({ _id: userId });
  return res.status(200).json(new ApiResponse(200, null, "Employee and associated access mappings deleted."));
});

export const sendOnboardingInvitation = asyncHandler(async (req, res) => {
  const { name = "", email, contact = "", departmentId, designationId, roleId, joiningDate = null } = req.body;
  if (!email || !departmentId || !designationId || !roleId) {
    throw new ApiError(400, "Email, department, designation and role are required.");
  }
  const normalizedEmail = String(email).trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) throw new ApiError(400, "Enter a valid email address.");
  if (![departmentId, designationId, roleId].every(mongoose.Types.ObjectId.isValid)) throw new ApiError(400, "Invalid department, designation or role.");

  const [existing, department, designation, role] = await Promise.all([
    User.findOne({ email: normalizedEmail }),
    Department.findOne({ _id: departmentId, isActive: true }),
    Designation.findOne({ _id: designationId, departmentId, isActive: true }),
    Role.findOne({ _id: roleId, isActive: true })
  ]);
  if (existing) throw new ApiError(409, "A user with this email already exists.");
  if (!department) throw new ApiError(404, "Active department not found.");
  if (!designation) throw new ApiError(404, "Active designation not found for selected department.");
  if (!role) throw new ApiError(404, "Active role not found.");

  const rawToken = crypto.randomBytes(32).toString("hex");
  const tokenHash = crypto.createHash("sha256").update(rawToken).digest("hex");
  const expiry = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
  const user = await User.create({
    userId: `EMP-${Date.now()}-${crypto.randomBytes(3).toString("hex").toUpperCase()}`,
    name: String(name).trim(),
    email: normalizedEmail,
    contact: String(contact).trim(),
    departmentId,
    designationId,
    joiningDate: joiningDate ? new Date(joiningDate) : undefined,
    onboardingStatus: "invited",
    invitationToken: tokenHash,
    invitationExpiry: expiry,
    isActive: false,
    password: crypto.randomBytes(32).toString("hex"),
  });
  try {
    await UserRole.create({ userId: user._id, roleId });
    await UserDesignation.create({ userId: user._id, designationId, isPrimary: true });
    const link = `${frontendBaseUrl()}/onboarding/${rawToken}`;
    await sendEmail({
      email: normalizedEmail,
      subject: "Complete your Vikalpa ERP onboarding",
      mailgenContent: onboardingInvitationMailgenContent(name || normalizedEmail, link)
    });
  } catch (error) {
    await UserRole.deleteMany({ userId: user._id });
    await UserDesignation.deleteMany({ userId: user._id });
    await User.deleteOne({ _id: user._id });
    throw error;
  }
  return res.status(201).json(new ApiResponse(201, { email: normalizedEmail, expiresAt: expiry }, "Onboarding invitation sent successfully."));
});

export const getOnboardingInvitation = asyncHandler(async (req, res) => {
  const tokenHash = crypto.createHash("sha256").update(req.params.token).digest("hex");
  const user = await User.findOne({ invitationToken: tokenHash, invitationExpiry: { $gt: new Date() }, onboardingStatus: "invited" })
    .populate("departmentId", "departmentName").populate("designationId", "designation");
  if (!user) throw new ApiError(404, "This invitation link is invalid, expired or already used.");
  return res.status(200).json(new ApiResponse(200, {
    name: user.name, email: user.email, contact: user.contact,
    department: user.departmentId?.departmentName || "",
    designation: user.designationId?.designation || ""
  }, "Invitation verified."));
});

export const completeOnboarding = asyncHandler(async (req, res) => {
  const tokenHash = crypto.createHash("sha256").update(req.params.token).digest("hex");
  const user = await User.findOne({ invitationToken: tokenHash, invitationExpiry: { $gt: new Date() }, onboardingStatus: "invited" }).select("+invitationToken +invitationExpiry");
  if (!user) throw new ApiError(404, "This invitation link is invalid, expired or already used.");

  const parse = (value, fallback) => {
    if (value === undefined || value === "") return fallback;
    try { return typeof value === "string" ? JSON.parse(value) : value; } catch { throw new ApiError(400, "Invalid onboarding form data."); }
  };
  const { name, contact, password, aadhaarNumber, panNumber } = req.body;
  const personalDetails = parse(req.body.personalDetails, {});
  const bankDetails = parse(req.body.bankDetails, {});
  const requiredValues = {
    name, contact,
    dob: personalDetails.dob,
    gender: personalDetails.gender,
    emergencyContact: personalDetails.emergencyContact,
    address: personalDetails.address,
    bankName: bankDetails.bankName,
    accountHolderName: bankDetails.accountHolderName,
    accountNumber: bankDetails.accountNumber,
    ifsc: bankDetails.ifsc,
    branch: bankDetails.branch,
  };
  const missingField = Object.entries(requiredValues).find(([, value]) => !String(value || "").trim());
  if (missingField) throw new ApiError(400, `${missingField[0]} is required.`);
  if (!password || !/^\d{4,8}$/.test(password)) {
    throw new ApiError(400, "Password must contain 4 to 8 digits only.");
  }
  if (!/^\d{12}$/.test(String(aadhaarNumber || "").trim())) {
    throw new ApiError(400, "Aadhaar number must be exactly 12 digits.");
  }
  if (!/^[A-Z]{5}\d{4}[A-Z]$/.test(String(panNumber || "").trim().toUpperCase())) {
    throw new ApiError(400, "Enter a valid 10-character PAN number.");
  }
  const fileMap = {};
  for (const file of (req.files || [])) {
    const documentKey = String(file.originalname || "document").split("__")[0] || "document";
    fileMap[documentKey] = {
      fileName: file.originalname,
      mimeType: file.mimetype,
      data: `data:${file.mimetype};base64,${file.buffer.toString("base64")}`
    };
  }
  if (!fileMap.aadhaar || !fileMap.pan) {
    throw new ApiError(400, "Aadhaar and PAN document uploads are required.");
  }
  user.name = name.trim();
  user.contact = String(contact || "").trim();
  user.aadhaarNumber = String(aadhaarNumber).trim();
  user.panNumber = String(panNumber).trim().toUpperCase();
  user.personalDetails = personalDetails;
  user.bankDetails = bankDetails;
  user.educationDetails = parse(req.body.educationDetails, []);
  user.previousEmployment = parse(req.body.previousEmployment, []);
  user.employeeDocuments = fileMap;
  user.password = password;
  user.isActive = true;
  user.isEmailVerified = true;
  user.onboardingStatus = "completed";
  user.invitationToken = undefined;
  user.invitationExpiry = undefined;
  await user.save();
  return res.status(200).json(new ApiResponse(200, { email: user.email }, "Onboarding completed. You can now log in."));
});
