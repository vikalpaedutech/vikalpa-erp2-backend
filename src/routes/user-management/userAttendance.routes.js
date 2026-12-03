import { Router } from "express";
import multer from "multer";
import { downloadBulkAttendanceTemplate, uploadBulkAttendance } from "../../controllers/user-management/bulkAttendance.controllers.js";
const bulkUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 10 * 1024 * 1024 } });

import {
  createUserAttendance,
  getUserAttendance,
  getUserAttendanceById,
  updateUserAttendance,
  checkoutUserAttendance,
  getMyUserAttendance,
  getAttendanceLeaveOptions,
  markAttendanceLeave,
  removeAdminMarkedLeaveAttendance,
} from "../../controllers/user-management/userAttendance.controllers.js";

import {
  getAccessBasedUserAttendance,
  getUserAttendanceAccessConfig,
  saveUserAttendanceAccessConfig,
  getMyAllowedAttendanceDesignations,
} from "../../controllers/user-management/attendanceAccess.controllers.js";
import { requirePermission } from "../../middlewares/permission.middlewares.js";

import { verifyJWT } from "../../middlewares/auth.middlewares.js";
import { uploadImage } from "../../middlewares/upload.middlewares.js";

const router = Router();

router.use(verifyJWT);

router.get("/leave-options/:userId", getAttendanceLeaveOptions);
router.post("/mark-leave", markAttendanceLeave);
router.delete("/:id/admin-leave", removeAdminMarkedLeaveAttendance);
router.get("/bulk/template", downloadBulkAttendanceTemplate);
router.post("/bulk", bulkUpload.single("file"), uploadBulkAttendance);

// ============================================================
// CREATE ATTENDANCE
// ============================================================

router.post(
  "/",
  uploadImage.single("photo"),
  createUserAttendance
);

// ============================================================
// GET ACCESS BASED ATTENDANCE
// ============================================================

router.get("/access-management/allowed-designations", getMyAllowedAttendanceDesignations);
router.get("/access-management/config", requirePermission("attendance.manage"), getUserAttendanceAccessConfig);
router.put("/access-management/config", requirePermission("attendance.manage"), saveUserAttendanceAccessConfig);

router.get(
  "/access-based",
  getAccessBasedUserAttendance
);

// ============================================================
// GET MY ATTENDANCE
// ============================================================

router.get(
  "/me",
  getMyUserAttendance
);

// ============================================================
// GET ATTENDANCE LIST
// ============================================================

router.get(
  "/",
  getUserAttendance
);

// ============================================================
// GET ATTENDANCE BY ID
// ============================================================

router.get(
  "/:id",
  getUserAttendanceById
);

// ============================================================
// UPDATE ATTENDANCE
// ============================================================

router.patch(
  "/:id/checkout",
  checkoutUserAttendance
);

router.patch(
  "/:id",
  uploadImage.single("photo"),
  updateUserAttendance
);

export default router;