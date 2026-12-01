import { Router } from "express";

import {
  createUser,
  getAllUsers,
  getUserById,
  updateUser,
  deleteUser,
  searchUsers,
  toggleUserStatus,
} from "../../controllers/user-management/user.controllers.js";

import { verifyJWT } from "../../middlewares/auth.middlewares.js";
import { requirePermission } from "../../middlewares/permission.middlewares.js";
import {
  bulkOnboardUsers,
  downloadBulkUserOnboardingTemplate,
  downloadBulkUserOnboardingRequirements,
} from "../../controllers/user-management/bulkUserOnboarding.controllers.js";
import { uploadSpreadsheet, uploadOnboardingDocuments } from "../../middlewares/upload.middlewares.js";
import {
  getOnboardingOptions,
  sendOnboardingInvitation,
  getOnboardingInvitation,
  completeOnboarding,
  getEmployeeOnboardingList,
  deleteOnboardingEmployee,
} from "../../controllers/user-management/onboarding.controllers.js";

const router = Router();

// Keep exact/static onboarding routes before the dynamic /onboarding/:token route.
// Otherwise "employees" is interpreted as an invitation token and the list never loads.
router.get("/onboarding/options", verifyJWT, requirePermission("user.manage"), getOnboardingOptions);
router.get("/onboarding/employees", verifyJWT, requirePermission("user.manage"), getEmployeeOnboardingList);
router.delete("/onboarding/employees/:userId", verifyJWT, requirePermission("user.manage"), deleteOnboardingEmployee);
router.post("/onboarding/invitations", verifyJWT, requirePermission("user.manage"), sendOnboardingInvitation);

// Public endpoints used by invitees from their email invitation.
router.get("/onboarding/:token", getOnboardingInvitation);
router.post("/onboarding/:token/complete", uploadOnboardingDocuments.array("documents", 8), completeOnboarding);

router.use(verifyJWT);

// Bulk user onboarding
router.get(
  "/bulk-onboard/requirements",
  downloadBulkUserOnboardingRequirements
);

router.get(
  "/bulk-onboard/template",
  downloadBulkUserOnboardingTemplate
);

router.post(
  "/bulk-onboard",
  uploadSpreadsheet.single("file"),
  bulkOnboardUsers
);

/**
 * @route   POST /api/v1/user-management/users
 * @desc    Create a new user
 * @access  Protected
 */
router.route("/").post(createUser);

/**
 * @route   GET /api/v1/user-management/users
 * @desc    Get all users
 * @access  Protected
 */
router.route("/").get(getAllUsers);

/**
 * @route   GET /api/v1/user-management/users/search?q=
 * @desc    Search users
 * @access  Protected
 */
router.route("/search").get(searchUsers);

/**
 * @route   GET /api/v1/user-management/users/:userId
 * @desc    Get user by ID
 * @access  Protected
 */
router.route("/:userId").get(getUserById);

/**
 * @route   PATCH /api/v1/user-management/users/:userId
 * @desc    Update user
 * @access  Protected
 */
router.route("/:userId").patch(updateUser);

/**
 * @route   PATCH /api/v1/user-management/users/:userId/status
 * @desc    Activate / Deactivate user
 * @access  Protected
 */
router.route("/:userId/status").patch(toggleUserStatus);

/**
 * @route   DELETE /api/v1/user-management/users/:userId
 * @desc    Delete user
 * @access  Protected
 */
router.route("/:userId").delete(deleteUser);

export default router;