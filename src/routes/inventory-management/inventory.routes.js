import { Router } from "express";
import { verifyJWT } from "../../middlewares/auth.middlewares.js";
import { requireAdmin } from "../../middlewares/permission.middlewares.js";
import {
  listInventory, createInventory, updateInventory, deleteInventory,
  uploadInventoryInvoice, getInventoryInvoiceUrl, getAssignmentOptions,
  listAssignments, createAssignment, cancelAssignment, listTransactions,
  downloadAssetBulkTemplate, bulkRegisterAssets, downloadAssignmentBulkTemplate, bulkCreateAssignments,
} from "../../controllers/inventory-management/inventory.controllers.js";
import { uploadInventoryInvoice as inventoryInvoiceUpload, uploadSpreadsheet } from "../../middlewares/upload.middlewares.js";
const router = Router();
router.use(verifyJWT);
router.get("/assignments/options", requireAdmin, getAssignmentOptions);
router.get("/bulk/assets/template", requireAdmin, downloadAssetBulkTemplate);
router.post("/bulk/assets", requireAdmin, uploadSpreadsheet.single("file"), bulkRegisterAssets);
router.get("/bulk/assignments/template", requireAdmin, downloadAssignmentBulkTemplate);
router.post("/bulk/assignments", requireAdmin, uploadSpreadsheet.single("file"), bulkCreateAssignments);
router.get("/assignments", requireAdmin, listAssignments);
router.post("/assignments", requireAdmin, createAssignment);
router.patch("/assignments/:id/cancel", requireAdmin, cancelAssignment);
router.get("/transactions", requireAdmin, listTransactions);
router.post("/assets/upload-invoice", inventoryInvoiceUpload.single("invoice"), uploadInventoryInvoice);
router.get("/assets/:id/invoice-url", getInventoryInvoiceUrl);
router.get("/:kind", listInventory);
router.post("/:kind", createInventory);
router.patch("/:kind/:id", updateInventory);
router.delete("/:kind/:id", deleteInventory);
export default router;
