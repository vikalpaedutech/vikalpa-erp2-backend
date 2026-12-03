import mongoose from "mongoose";
import crypto from "crypto";
import path from "path";
import { uploadToSpaces, getSignedUrlForSpacesKey } from "../../utils/space.utils.js";
import { InventoryCategory } from "../../models/inventory-management/inventoryCategory.model.js";
import { InventoryItem } from "../../models/inventory-management/inventoryItem.model.js";
import { InventorySpecificationTemplate } from "../../models/inventory-management/inventorySpecificationTemplate.model.js";
import { InventoryBatch } from "../../models/inventory-management/inventoryBatch.model.js";
import { InventoryAsset } from "../../models/inventory-management/inventoryAsset.model.js";
import { InventoryAssignment } from "../../models/inventory-management/inventoryAssignment.model.js";
import { InventoryAssignmentItem } from "../../models/inventory-management/inventoryAssignmentItem.model.js";
import { InventoryTransaction } from "../../models/inventory-management/inventoryTransaction.model.js";
import { District } from "../../models/region-management/district.models.js";
import { Block } from "../../models/region-management/block.models.js";
import { Center } from "../../models/region-management/center.models.js";
import { User } from "../../models/user.models.js";

const configs = {
  categories: { model: InventoryCategory, populate: "parentCategoryId" },
  items: { model: InventoryItem, populate: "categoryId" },
  templates: { model: InventorySpecificationTemplate, populate: { path: "itemId", populate: { path: "categoryId" } } },
  batches: { model: InventoryBatch },
  assets: { model: InventoryAsset, populate: ["categoryId", "itemId", "batchId"] },
};
const safeFields = {
  categories: ["name","code","description","parentCategoryId","isActive"],
  items: ["name","categoryId","brand","modelNumber","description","trackingType","unitOfMeasurement","isActive"],
  templates: ["itemId","fields","isActive"],
  batches: ["purchaseDate","vendorName","invoiceNumber","invoiceUrl","totalQuantity","totalPurchaseAmount","remarks"],
  assets: ["categoryId","itemId","batchId","brand","modelNumber","serialNumber","description","purchaseDate","vendorName","invoiceNumber","purchaseCost","warrantyPeriodMonths","specifications","photographUrl","providedBy","invoiceKey","invoiceUrl","initialCondition","conditionRemarks","status"],
};
const payloadFor = (kind, body) => Object.fromEntries(safeFields[kind].filter((key) => body[key] !== undefined).map((key) => [key, body[key]]));
const response = (res, status, data, message) => res.status(status).json({ statusCode: status, data, message, success: status < 400 });

export const listInventory = async (req,res) => {
  const { kind } = req.params; const config = configs[kind];
  if (!config) return response(res,404,null,"Inventory resource not found");
  const filter = {};
  if (req.query.categoryId && kind === "items") filter.categoryId = req.query.categoryId;
  if (req.query.itemId && ["templates","assets"].includes(kind)) filter.itemId = req.query.itemId;
  if (req.query.status && kind === "assets") filter.status = req.query.status;
  const docs = await config.model.find(filter).populate(config.populate || []).sort({ createdAt: -1 }).limit(1000);
  return response(res,200,docs,`${kind} fetched successfully`);
};

export const createInventory = async (req,res) => {
  const { kind } = req.params; const config = configs[kind];
  if (!config) return response(res,404,null,"Inventory resource not found");
  const payload = payloadFor(kind, req.body);
  if (kind === "categories" && (!payload.name || !payload.code)) return response(res,400,null,"Category name and code are required");
  if (kind === "items" && (!payload.name || !payload.categoryId)) return response(res,400,null,"Item name and category are required");
  if (kind === "templates" && (!payload.itemId || !Array.isArray(payload.fields))) return response(res,400,null,"Item and specification fields are required");
  if (kind === "batches" && (!payload.purchaseDate || !payload.vendorName || !payload.totalQuantity)) return response(res,400,null,"Purchase date, vendor and quantity are required");
  if (kind === "assets" && (!payload.categoryId || !payload.itemId || !payload.purchaseDate)) return response(res,400,null,"Category, item and purchase date are required");
  if (kind === "assets") payload.registeredBy = req.user?._id || req.user?.id || null;
  const doc = await config.model.create(payload);
  await doc.populate(config.populate || []);
  return response(res,201,doc,`${kind} created successfully`);
};

export const updateInventory = async (req,res) => {
  const { kind, id } = req.params; const config = configs[kind];
  if (!config) return response(res,404,null,"Inventory resource not found");
  if (!mongoose.Types.ObjectId.isValid(id)) return response(res,400,null,"Invalid record ID");
  const doc = await config.model.findByIdAndUpdate(id, { $set: payloadFor(kind,req.body) }, { new:true, runValidators:true }).populate(config.populate || []);
  if (!doc) return response(res,404,null,"Inventory record not found");
  return response(res,200,doc,`${kind} updated successfully`);
};

export const deleteInventory = async (req,res) => {
  const { kind, id } = req.params; const config = configs[kind];
  if (!config) return response(res,404,null,"Inventory resource not found");
  if (!mongoose.Types.ObjectId.isValid(id)) return response(res,400,null,"Invalid record ID");
  if (kind === "categories" && await InventoryItem.exists({ categoryId:id })) return response(res,409,null,"Category is in use by inventory items");
  if (kind === "items" && (await InventoryAsset.exists({ itemId:id }) || await InventorySpecificationTemplate.exists({ itemId:id }))) return response(res,409,null,"Item is in use and cannot be deleted");
  if (kind === "batches" && await InventoryAsset.exists({ batchId:id })) return response(res,409,null,"Batch contains registered assets and cannot be deleted");
  const doc = await config.model.findByIdAndDelete(id);
  if (!doc) return response(res,404,null,"Inventory record not found");
  return response(res,200,null,`${kind} deleted successfully`);
};


export const uploadInventoryInvoice = async (req, res) => {
  if (!req.file) return response(res, 400, null, "Please select a PDF or image invoice.");
  try {
    const ext = path.extname(req.file.originalname || "").toLowerCase() || ".bin";
    const fileName = `${Date.now()}-${crypto.randomBytes(6).toString("hex")}${ext}`;
    const uploaded = await uploadToSpaces({ file: req.file, folder: "inventory-invoices", fileName });
    return response(res, 201, { invoiceKey: uploaded.key, invoiceUrl: uploaded.url, fileName: uploaded.fileName }, "Invoice uploaded successfully");
  } catch (error) {
    return response(res, 500, null, error.message || "Unable to upload invoice.");
  }
};

export const getInventoryInvoiceUrl = async (req, res) => {
  try {
    const asset = await InventoryAsset.findById(req.params.id).select("invoiceKey invoiceUrl");
    if (!asset) return response(res, 404, null, "Asset not found.");
    if (!asset.invoiceKey) return response(res, 404, null, "No invoice is attached to this asset.");
    const url = await getSignedUrlForSpacesKey(asset.invoiceKey, 3600);
    return response(res, 200, { url }, "Invoice link generated successfully");
  } catch (error) {
    return response(res, 500, null, error.message || "Unable to open invoice.");
  }
};


const assignmentResponse = (res, status, data, message) => response(res, status, data, message);
const userIdFromRequest = (req) => req.user?._id || req.user?.id || null;

export const getAssignmentOptions = async (req, res) => {
  const [districts, assets, users, centers, categories, items] = await Promise.all([
    District.find({}).select("districtName").sort({ districtName: 1 }),
    InventoryAsset.find({ status: "AVAILABLE" }).populate("itemId", "name").populate("categoryId", "name").sort({ createdAt: -1 }).limit(5000),
    User.find({ isActive: true }).select("name email userId").sort({ name: 1 }).limit(5000),
    Center.find({ isCenterAvailable: true })
      .populate("districtId", "districtName")
      .populate("blockId", "blockName")
      .sort({ centerName: 1 }).limit(2000),
    InventoryCategory.find({ isActive: true }).sort({ name: 1 }),
    InventoryItem.find({ isActive: true }).populate("categoryId", "name").sort({ name: 1 }),
  ]);
  return assignmentResponse(res, 200, { districts, assets, users, centers, categories, items }, "Assignment options fetched successfully");
};

export const listAssignments = async (req, res) => {
  const docs = await InventoryAssignment.find({})
    .populate("assignedBy", "name userId")
    .populate("assignedTo.userId", "name userId email")
    .populate("destination.districtId", "districtName")
    .populate("destination.blockId", "blockName")
    .populate("destination.centerId", "centerName")
    .sort({ createdAt: -1 }).limit(1000);
  const ids = docs.map((d) => d._id);
  const items = await InventoryAssignmentItem.find({ assignmentId: { $in: ids } }).populate({ path: "assetId", populate: [{ path: "itemId", select: "name" }, { path: "categoryId", select: "name" }] });
  const grouped = new Map();
  for (const item of items) {
    const key = String(item.assignmentId);
    if (!grouped.has(key)) grouped.set(key, []);
    grouped.get(key).push(item);
  }
  return assignmentResponse(res, 200, docs.map((d) => ({ ...d.toObject(), items: grouped.get(String(d._id)) || [] })), "Assignments fetched successfully");
};

export const createAssignment = async (req, res) => {
  const { assignmentType, districtId, blockId, centerId, classId, userId, handoverPerson, assignmentDate, remarks, assetIds } = req.body;
  if (!["CENTER", "CLASS", "INDIVIDUAL"].includes(assignmentType)) return assignmentResponse(res, 400, null, "Select a valid assignment type.");
  if (!Array.isArray(assetIds) || !assetIds.length) return assignmentResponse(res, 400, null, "Select at least one available asset.");
  if (["CENTER", "CLASS"].includes(assignmentType) && (!districtId || !blockId || !centerId)) return assignmentResponse(res, 400, null, "District, Block and Center are required.");
  if (assignmentType === "CLASS" && !classId) return assignmentResponse(res, 400, null, "Select a class.");
  if (assignmentType === "INDIVIDUAL" && !userId) return assignmentResponse(res, 400, null, "Select an employee.");
  const [district, block, center, user] = await Promise.all([
    districtId ? District.findById(districtId) : null,
    blockId ? Block.findById(blockId) : null,
    centerId ? Center.findById(centerId) : null,
    userId ? User.findById(userId).select("name userId") : null,
  ]);
  if (districtId && !district) return assignmentResponse(res, 404, null, "District not found.");
  if (blockId && !block) return assignmentResponse(res, 404, null, "Block not found.");
  if (centerId && !center) return assignmentResponse(res, 404, null, "Center not found.");
  if (userId && !user) return assignmentResponse(res, 404, null, "Employee not found.");
  if (center && String(center.blockId) !== String(blockId)) return assignmentResponse(res, 400, null, "Selected Center does not belong to the selected Block.");
  if (block && String(block.districtId) !== String(districtId)) return assignmentResponse(res, 400, null, "Selected Block does not belong to the selected District.");
  if (assignmentType === "CLASS" && !(center.availableClasses || []).map(String).includes(String(classId))) return assignmentResponse(res, 400, null, "Selected class is not configured for this Center.");
  const assets = await InventoryAsset.find({ _id: { $in: assetIds }, status: "AVAILABLE" }).populate("itemId", "name");
  if (assets.length !== new Set(assetIds.map(String)).size) return assignmentResponse(res, 409, null, "One or more selected assets are no longer available. Refresh and try again.");
  const destinationType = assignmentType === "CLASS" ? "CLASSROOM" : assignmentType;
  const destination = {
    districtId: district?._id || null, districtName: district?.districtName || "",
    blockId: block?._id || null, blockName: block?.blockName || "",
    centerId: center?._id || null, centerName: center?.centerName || "",
    classId: assignmentType === "CLASS" ? String(classId) : "",
    className: assignmentType === "CLASS" ? `Class ${classId}` : "",
  };
  if (assignmentType === "INDIVIDUAL" && center) {
    destination.classId = ""; destination.className = "";
  }
  const assignedTo = assignmentType === "INDIVIDUAL" ? { userId: user._id, name: user.name || user.userId || "" } : { userId: null, name: "" };
  const assignment = await InventoryAssignment.create({
    assignmentType, destination, assignedTo, handoverPerson: handoverPerson || "",
    assignmentDate: assignmentDate || new Date(), assignedBy: userIdFromRequest(req), remarks: remarks || "",
  });
  const itemDocs = [];
  const transactionDocs = [];
  for (const asset of assets) {
    itemDocs.push({ assignmentId: assignment._id, assetId: asset._id, assetCode: asset.assetId, itemName: asset.itemId?.name || "", status: "ASSIGNED", assignedDate: assignment.assignmentDate });
    const fromLocation = asset.currentLocation?.type ? asset.currentLocation.toObject?.() || asset.currentLocation : { type: "CENTRAL_INVENTORY" };
    const toLocation = {
      type: destinationType, ...destination,
      userId: user?._id || null, userName: user?.name || "",
    };
    transactionDocs.push({
      assetId: asset._id, assetCode: asset.assetId, transactionType: "ASSIGN",
      fromLocation, toLocation, referenceId: assignment._id,
      transactionDate: assignment.assignmentDate, performedBy: userIdFromRequest(req), remarks: remarks || "",
    });
    asset.status = "ASSIGNED";
    asset.currentAssignmentId = assignment._id;
    asset.currentLocation = {
      type: destinationType, districtId: destination.districtId, blockId: destination.blockId,
      centerId: destination.centerId, classId: destination.classId, userId: user?._id || null,
    };
    await asset.save();
  }
  await InventoryAssignmentItem.insertMany(itemDocs);
  await InventoryTransaction.insertMany(transactionDocs);
  await assignment.populate([{ path: "assignedBy", select: "name userId" }, { path: "assignedTo.userId", select: "name userId" }]);
  return assignmentResponse(res, 201, assignment, "Assets assigned successfully.");
};

export const cancelAssignment = async (req, res) => {
  const assignment = await InventoryAssignment.findById(req.params.id);
  if (!assignment) return assignmentResponse(res, 404, null, "Assignment not found.");
  if (assignment.status === "CANCELLED") return assignmentResponse(res, 409, null, "Assignment is already cancelled.");
  const items = await InventoryAssignmentItem.find({ assignmentId: assignment._id, status: "ASSIGNED" }).populate("assetId");
  for (const item of items) {
    const asset = item.assetId;
    if (asset) {
      const fromLocation = asset.currentLocation?.toObject?.() || asset.currentLocation || { type: "CENTRAL_INVENTORY" };
      asset.status = "AVAILABLE";
      asset.currentAssignmentId = null;
      asset.currentLocation = { type: "CENTRAL_INVENTORY" };
      await asset.save();
      await InventoryTransaction.create({
        assetId: asset._id, assetCode: asset.assetId, transactionType: "CANCEL",
        fromLocation, toLocation: { type: "CENTRAL_INVENTORY" }, referenceId: assignment._id,
        performedBy: userIdFromRequest(req), remarks: "Assignment cancelled; asset returned to Central Inventory.",
      });
    }
    item.status = "RETURNED"; item.returnedDate = new Date(); await item.save();
  }
  assignment.status = "CANCELLED"; await assignment.save();
  return assignmentResponse(res, 200, assignment, "Assignment cancelled. Assets returned to Central Inventory.");
};

export const listTransactions = async (req, res) => {
  const filter = {};
  if (req.query.assetId) filter.assetId = req.query.assetId;
  if (req.query.transactionType) filter.transactionType = req.query.transactionType;
  const docs = await InventoryTransaction.find(filter).populate("assetId", "assetId").populate("performedBy", "name userId").populate("referenceId", "assignmentId").sort({ transactionDate: -1 }).limit(2000);
  return assignmentResponse(res, 200, docs, "Inventory transactions fetched successfully");
};
