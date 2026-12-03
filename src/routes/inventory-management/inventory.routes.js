import { Router } from "express";
import { verifyJWT } from "../../middlewares/auth.middlewares.js";
import { requireAdmin } from "../../middlewares/permission.middlewares.js";
import {
  listInventory, createInventory, updateInventory, deleteInventory,
  uploadInventoryInvoice, getInventoryInvoiceUrl, getAssignmentOptions,
  listAssignments, createAssignment, cancelAssignment, listTransactions,
} from "../../controllers/inventory-management/inventory.controllers.js";
import { uploadInventoryInvoice as inventoryInvoiceUpload } from "../../middlewares/upload.middlewares.js";
const router = Router();
router.use(verifyJWT);
router.get("/assignments/options", requireAdmin, getAssignmentOptions);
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
