import { Router } from "express";
import multer from "multer";
import { verifyJWT } from "../../middlewares/auth.middlewares.js";
import { requirePermission } from "../../middlewares/permission.middlewares.js";
import { createSuper100Selection,listSuper100Selections,getSuper100Selection,updateSuper100Selection,deactivateSuper100Selection,downloadSuper100Template,bulkUploadSuper100,exportSuper100Selections,listHS100SelectionDistricts,listHS100Selections,createHS100Selection,getHS100Selection,updateHS100Selection,exportHS100Selections,getHS100ApprovalSummary,listPendingHS100Updates,listPendingHS100NewEntries,approveHS100Update,approveAllHS100Updates,approveHS100NewEntry,approveAllHS100NewEntries } from "../../controllers/student-management/super100.controllers.js";
const router=Router();
const upload=multer({storage:multer.memoryStorage(),limits:{fileSize:10*1024*1024}});
const hs100PhotoUpload=multer({
  storage:multer.memoryStorage(),
  limits:{fileSize:5*1024*1024-1,files:1},
  fileFilter:(req,file,cb)=>["image/jpeg","image/png","image/webp"].includes(String(file.mimetype||"").toLowerCase())?cb(null,true):cb(new Error("Only JPG, PNG and WEBP images are allowed."),false),
});
router.use(verifyJWT);
router.get("/hs100-selection/approval-summary",requirePermission("super100.view"),getHS100ApprovalSummary);
router.get("/hs100-selection/pending-updates",requirePermission("super100.view"),listPendingHS100Updates);
router.get("/hs100-selection/new-entries",requirePermission("super100.view"),listPendingHS100NewEntries);
router.patch("/hs100-selection/approve-all-updates",requirePermission("super100.update"),approveAllHS100Updates);
router.patch("/hs100-selection/approve-all-new-entries",requirePermission("super100.update"),approveAllHS100NewEntries);
router.patch("/hs100-selection/:verifiedId/approve-update",requirePermission("super100.update"),approveHS100Update);
router.patch("/hs100-selection/:verifiedId/approve-new-entry",requirePermission("super100.update"),approveHS100NewEntry);
router.get("/hs100-selection/districts",requirePermission("super100.selection.view"),listHS100SelectionDistricts);
router.get("/hs100-selection",requirePermission("super100.selection.view"),listHS100Selections);
router.get("/hs100-selection/export",requirePermission("super100.selection.view"),exportHS100Selections);
router.post("/hs100-selection",requirePermission("super100.selection.create"),hs100PhotoUpload.single("photo"),createHS100Selection);
router.get("/hs100-selection/:id",requirePermission("super100.selection.view"),getHS100Selection);
router.patch("/hs100-selection/:id",requirePermission("super100.selection.update"),hs100PhotoUpload.single("photo"),updateHS100Selection);
router.get("/export",requirePermission("super100.view"),exportSuper100Selections);
router.get("/template",requirePermission("super100.view"),downloadSuper100Template);
router.get("/",requirePermission("super100.view"),listSuper100Selections);
router.post("/",requirePermission("super100.create"),createSuper100Selection);
router.post("/bulk-upload",requirePermission("super100.create"),upload.single("file"),bulkUploadSuper100);
router.get("/:id",requirePermission("super100.view"),getSuper100Selection);
router.patch("/:id",requirePermission("super100.update"),updateSuper100Selection);
router.patch("/:id/deactivate",requirePermission("super100.delete"),deactivateSuper100Selection);
export default router;
