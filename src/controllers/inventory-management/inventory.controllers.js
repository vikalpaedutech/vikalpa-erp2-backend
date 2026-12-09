import mongoose from "mongoose";
import crypto from "crypto";
import XLSX from "xlsx";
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
  if (req.query.categoryId && ["items","assets"].includes(kind)) filter.categoryId = req.query.categoryId;
  if (req.query.itemId && ["templates","assets"].includes(kind)) filter.itemId = req.query.itemId;
  if (req.query.status && kind === "assets") filter.status = req.query.status;
  if (kind === "assets" && req.query.search) {
    const rawSearch = String(req.query.search).slice(0, 120);
    let regex;
    try { regex = new RegExp(rawSearch, "i"); }
    catch { return response(res, 400, null, "Invalid regular expression in search filter."); }
    const matchingItems = await InventoryItem.find({ name: regex }).select("_id");
    filter.$or = [{ assetId: regex }, { serialNumber: regex }, { brand: regex }, { modelNumber: regex }, { vendorName: regex }, { itemId: { $in: matchingItems.map(item => item._id) } }];
  }
  if (kind === "assets") {
    const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, Number.parseInt(req.query.limit, 10) || 100));
    const [items, total] = await Promise.all([
      config.model.find(filter).populate(config.populate || []).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit),
      config.model.countDocuments(filter),
    ]);
    return response(res, 200, { items, total, page, limit, totalPages: Math.ceil(total / limit) }, "assets fetched successfully");
  }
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



const workbookResponse = (res, workbook, filename) => {
  const buffer = XLSX.write(workbook, { type: "buffer", bookType: "xlsx" });
  res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
  res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
  return res.status(200).send(buffer);
};

export const downloadAssetBulkTemplate = async (req, res) => {
  const { categoryId, itemId } = req.query;
  if (!categoryId || !itemId) return response(res, 400, null, "Select Asset Category and Asset Name before downloading the template.");
  const [category, item, templates, batches] = await Promise.all([
    InventoryCategory.findById(categoryId), InventoryItem.findById(itemId).populate("categoryId", "name trackingType"),
    InventorySpecificationTemplate.find({ itemId, isActive: true }), InventoryBatch.find({}).sort({ createdAt: -1 }),
  ]);
  if (!category || !item || String(item.categoryId?._id || item.categoryId) !== String(category._id)) return response(res, 400, null, "Selected category and asset name are invalid.");
  const fields = templates.find(t => t.isActive !== false)?.fields || [];
  const columns = ["Category", "Asset Name", "Purchase Batch", "Brand", "Model Number", "Serial Number", "Description", "Purchase Date", "Vendor Name", "Invoice Number", "Purchase Cost", "Warranty Period (Months)", "Provided By", "Initial Condition", "Condition Remarks", ...fields.map(f => f.name)];
  const quantityType = String(item.trackingType || "").toUpperCase() === "QUANTITY";
  const count = quantityType ? Math.max(1, Number(item.quantity || item.totalQuantity || 1)) : 2;
  const format = [
    ["Bulk Asset Register Template", ...Array(columns.length-1).fill("")],
    ["Fill one row per physical asset. Category and Asset Name are prefilled.", ...Array(columns.length-1).fill("")],
    columns,
    ...Array.from({length:count}, () => [category.name, item.name, ...Array(columns.length-2).fill("")]),
  ];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(format), "Format");
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet([{ "Asset Category": category.name, "Asset Name": item.name, "Tracking Type": item.trackingType || "" }]), "Available Assets");
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(batches.map(x => ({ "Purchase Batch": x.batchId, "Purchase Date": x.purchaseDate, "Vendor Name": x.vendorName, "Invoice Number": x.invoiceNumber || "", "Total Quantity": x.totalQuantity }))), "Purchase Batches");
  return workbookResponse(res, wb, "bulk-asset-register-template.xlsx");
};

export const bulkRegisterAssets = async (req, res) => {
  if (!req.file) return response(res, 400, null, "Please upload an XLSX template.");
  try {
    const wb = XLSX.read(req.file.buffer, { type: "buffer", cellDates: true });
    const rows = XLSX.utils.sheet_to_json(wb.Sheets.Format, { range: 2, defval: "" });
    if (!rows.length) return response(res, 400, null, "The Format sheet has no asset rows.");
    const [categories, items, batches] = await Promise.all([InventoryCategory.find({}), InventoryItem.find({}).populate("categoryId", "name"), InventoryBatch.find({})]);
    const normalize = value => String(value || "").trim().toLowerCase();
    const created = [];
    const errors = [];
    for (let index = 0; index < rows.length; index++) {
      const row = rows[index];
      if (!Object.values(row).some(v => String(v ?? "").trim())) continue;
      const category = categories.find(x => normalize(x.name) === normalize(row["Category"] || row["Asset Category"]));
      const item = items.find(x => normalize(x.name) === normalize(row["Asset Name"]) && (!category || String(x.categoryId?._id || x.categoryId) === String(category._id)));
      const batch = batches.find(x => normalize(x.batchId) === normalize(row["Purchase Batch"]));
      if (!category || !item) {
        errors.push({ row: index + 4, message: !category ? "Unknown Asset Category" : "Unknown Asset Name" });
        continue;
      }
      let specifications = {};
      try { specifications = row["Specifications (JSON)"] ? JSON.parse(row["Specifications (JSON)"]) : Object.fromEntries(Object.entries(row).filter(([key]) => !["Category","Asset Name","Purchase Batch","Brand","Model Number","Serial Number","Description","Purchase Date","Vendor Name","Invoice Number","Purchase Cost","Warranty Period (Months)","Provided By","Initial Condition","Condition Remarks"].includes(key))); }
      catch { errors.push({ row: index + 4, message: "Specifications must be valid JSON" }); continue; }
      try {
        const asset = await InventoryAsset.create({
          categoryId: category._id, itemId: item._id, batchId: batch?._id || null,
          brand: row.Brand || "", modelNumber: row["Model Number"] || "", serialNumber: row["Serial Number"] || "",
          description: row.Description || "", purchaseDate: row["Purchase Date"] || row["Purchase Date (YYYY-MM-DD)"] || new Date(), vendorName: row["Vendor Name"] || "",
          invoiceNumber: row["Invoice Number"] || "", invoiceUrl: row["Invoice Document URL"] || "", purchaseCost: Number(row["Purchase Cost"] || 0),
          warrantyPeriodMonths: Number(row["Warranty Period (Months)"] || 0), specifications,
          photographUrl: row["Asset Photograph URL"] || "", providedBy: row["Provided By"] || "VFT",
          initialCondition: row["Initial Condition"] || "New", conditionRemarks: row["Condition Remarks"] || "",
          registeredBy: userIdFromRequest(req),
        });
        created.push(asset);
      } catch (error) { errors.push({ row: index + 4, message: error.message }); }
    }
    return response(res, errors.length ? 207 : 201, { created: created.length, errors }, `${created.length} asset(s) registered${errors.length ? " with row errors" : " successfully"}.`);
  } catch (error) { return response(res, 400, null, error.message || "Unable to read the uploaded workbook."); }
};

export const downloadAssignmentBulkTemplate = async (req, res) => {
  const { assignmentType = "CENTER", categoryId, itemId, centerId, classId } = req.query;
  const allCenters = String(req.query.allCenters || "").toLowerCase() === "true";
  if (!["CENTER", "INDIVIDUAL"].includes(assignmentType)) return response(res, 400, null, "Invalid assignment type.");
  const filter = {};
  if (categoryId) filter.categoryId = categoryId;
  if (itemId) filter.itemId = itemId;
  const assets = await InventoryAsset.find(filter).populate("categoryId", "name").populate("itemId", "name").populate("currentLocation.centerId", "centerName").populate("currentLocation.userId", "name userId").sort({ createdAt: -1 });
  let centers = [];
  if (assignmentType === "CENTER" && allCenters) {
    centers = await Center.find({ isCenterAvailable: true })
      .populate("districtId", "districtName")
      .populate("blockId", "blockName")
      .sort({ centerName: 1 });
    if (classId) centers = centers.filter(center => (center.availableClasses || []).map(String).includes(String(classId)));
  } else if (centerId) {
    const center = await Center.findById(centerId).populate("districtId", "districtName").populate("blockId", "blockName");
    if (center) centers = [center];
  }
  const typeName = assignmentType === "INDIVIDUAL" ? "Individual Employee" : (classId ? `Class ${classId}` : "Whole Center");
  const format = [
    [`Bulk ${assignmentType} Assignment Template`, "", "", "", "", "", ""],
    ["For All Center assignment, keep the Center _id with each Asset-Id row. Other destination details are prefilled.", "", "", "", "", "", "", ""],
    ["_id", "District", "Block", "Center", "Type", "Asset-Id", "Handover Person", "Remark"],
    ...(assignmentType === "CENTER"
      ? centers.map(center => [String(center._id), center.districtId?.districtName || "", center.blockId?.blockName || "", center.centerName || "", typeName, "", "", ""])
      : [["", "", "", "", typeName, "", "", ""]]),
  ];
  const availableRows = assets.map(a => ({
    "Asset ID": a.assetId, "Asset Category": a.categoryId?.name || "", "Asset Name": a.itemId?.name || "",
    "Brand": a.brand || "", "Model Number": a.modelNumber || "", "Serial Number": a.serialNumber || "",
    "Assigned Status": a.status === "AVAILABLE" ? "Available" : "Assigned",
    "Assigned To": a.status === "AVAILABLE" ? "" : (a.currentLocation?.centerId?.centerName || a.currentLocation?.userId?.name || a.currentLocation?.type || "Assigned"),
  }));
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(format), "Format");
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(availableRows), "Available Assets");
  return workbookResponse(res, wb, `bulk-${assignmentType.toLowerCase()}-assignment-template.xlsx`);
};

export const bulkCreateAssignments = async (req, res) => {
  if (!req.file) return response(res, 400, null, "Please upload the assignment template.");
  try {
    const wb = XLSX.read(req.file.buffer, { type: "buffer", cellDates: true });
    const rows = XLSX.utils.sheet_to_json(wb.Sheets.Format, { range: 2, defval: "" });
    const { assignmentType, centerId, classId, userId, assignmentDate, handoverPerson, remarks } = req.body;
    const allCenters = String(req.body.allCenters || "").toLowerCase() === "true";
    if (!["CENTER", "CLASS", "INDIVIDUAL"].includes(assignmentType)) return response(res, 400, null, "Select a valid assignment destination.");

    const populatedRows = rows.map((row, index) => ({
      row,
      rowNumber: index + 4,
      assetId: String(row["Asset-Id"] || row["Asset ID"] || "").trim(),
      rowCenterId: String(row["_id"] || row["Center ID"] || row["Center Id"] || "").trim(),
    })).filter(entry => entry.assetId);

    if (!populatedRows.length) return response(res, 400, null, "Add at least one Asset ID in the Format sheet.");
    const assetIds = populatedRows.map(entry => entry.assetId);
    if (new Set(assetIds).size !== assetIds.length) return response(res, 400, null, "An Asset ID is repeated in the Format sheet. Each asset can be assigned only once.");

    const resolvedUser = assignmentType === "INDIVIDUAL"
      ? await User.findById(userId).select("name userId")
      : null;
    if (assignmentType === "INDIVIDUAL" && !resolvedUser) return response(res, 400, null, "Select a valid employee.");

    const centerIds = allCenters
      ? [...new Set(populatedRows.map(entry => entry.rowCenterId).filter(Boolean))]
      : [centerId || populatedRows.find(entry => entry.rowCenterId)?.rowCenterId].filter(Boolean);

    if (assignmentType !== "INDIVIDUAL" && !centerIds.length) {
      return response(res, 400, null, "Center ID is missing. Please download the latest assignment template.");
    }
    if (allCenters && populatedRows.some(entry => !entry.rowCenterId)) {
      return response(res, 400, null, "Center _id is missing for one or more rows. Please use the latest template.");
    }
    const centers = centerIds.length
      ? await Center.find({ _id: { $in: centerIds } })
          .populate("districtId", "districtName")
          .populate("blockId", "blockName")
      : [];
    const centerMap = new Map(centers.map(center => [String(center._id), center]));
    if (assignmentType !== "INDIVIDUAL" && centers.length !== centerIds.length) {
      return response(res, 400, null, "One or more Center IDs in the template are invalid.");
    }
    if (assignmentType === "CLASS") {
      if (!classId) return response(res, 400, null, "Select a valid class.");
      const invalidCenter = centers.find(center => !(center.availableClasses || []).map(String).includes(String(classId)));
      if (invalidCenter) return response(res, 400, null, `Class ${classId} is not configured for Center ${invalidCenter.centerName}.`);
    }

    const assets = await InventoryAsset.find({ assetId: { $in: assetIds }, status: "AVAILABLE" }).populate("itemId", "name");
    const assetMap = new Map(assets.map(asset => [String(asset.assetId), asset]));
    const missingAssets = assetIds.filter(id => !assetMap.has(id));
    if (missingAssets.length) return response(res, 409, null, `One or more Asset IDs are invalid or no longer available: ${missingAssets.join(", ")}`);

    // For All Center, each populated workbook row is routed using its own Center _id.
    // For a single Center or Individual assignment, retain the existing one-destination workflow.
    const groups = new Map();
    for (const entry of populatedRows) {
      const destinationCenterId = assignmentType === "INDIVIDUAL"
        ? "INDIVIDUAL"
        : (allCenters ? entry.rowCenterId : (centerIds[0] || entry.rowCenterId));
      if (!destinationCenterId) return response(res, 400, null, `Center ID is missing at row ${entry.rowNumber}.`);
      if (!groups.has(destinationCenterId)) groups.set(destinationCenterId, []);
      groups.get(destinationCenterId).push(assetMap.get(entry.assetId));
    }

    const createdAssignments = [];
    let assignedCount = 0;
    for (const [destinationCenterId, groupAssets] of groups) {
      const center = destinationCenterId === "INDIVIDUAL" ? null : centerMap.get(String(destinationCenterId));
      const district = center?.districtId, block = center?.blockId;
      const assignment = await InventoryAssignment.create({
        assignmentType,
        destination: {
          districtId: district?._id || null, districtName: district?.districtName || "",
          blockId: block?._id || null, blockName: block?.blockName || "",
          centerId: center?._id || null, centerName: center?.centerName || "",
          classId: assignmentType === "CLASS" ? String(classId) : "",
          className: assignmentType === "CLASS" ? `Class ${classId}` : "",
        },
        assignedTo: assignmentType === "INDIVIDUAL" ? { userId: resolvedUser._id, name: resolvedUser.name || resolvedUser.userId } : { userId: null, name: "" },
        assignmentDate: assignmentDate || new Date(),
        handoverPerson: handoverPerson || "",
        assignedBy: userIdFromRequest(req),
        remarks: remarks || "",
      });

      const destinationType = assignmentType === "CLASS" ? "CLASSROOM" : assignmentType;
      const itemDocs = [];
      const transactionDocs = [];
      for (const asset of groupAssets) {
        itemDocs.push({
          assignmentId: assignment._id, assetId: asset._id, assetCode: asset.assetId,
          itemName: asset.itemId?.name || "", status: "ASSIGNED", assignedDate: assignment.assignmentDate,
        });
        const fromLocation = asset.currentLocation?.toObject?.() || asset.currentLocation || { type: "CENTRAL_INVENTORY" };
        const toLocation = {
          type: destinationType,
          districtId: district?._id || null, blockId: block?._id || null, centerId: center?._id || null,
          classId: assignmentType === "CLASS" ? String(classId) : "",
          userId: resolvedUser?._id || null, userName: resolvedUser?.name || "",
        };
        transactionDocs.push({
          assetId: asset._id, assetCode: asset.assetId, transactionType: "ASSIGN",
          fromLocation, toLocation, referenceId: assignment._id,
          transactionDate: assignment.assignmentDate, performedBy: userIdFromRequest(req),
          remarks: remarks || "",
        });
        asset.status = "ASSIGNED";
        asset.currentAssignmentId = assignment._id;
        asset.currentLocation = {
          type: destinationType, districtId: district?._id || null, blockId: block?._id || null,
          centerId: center?._id || null, classId: assignmentType === "CLASS" ? String(classId) : "",
          userId: resolvedUser?._id || null,
        };
        await asset.save();
      }
      await InventoryAssignmentItem.insertMany(itemDocs);
      await InventoryTransaction.insertMany(transactionDocs);
      createdAssignments.push(assignment);
      assignedCount += groupAssets.length;
    }
    return response(res, 201, { assignments: createdAssignments, assignmentCount: createdAssignments.length, assignedCount },
      `${assignedCount} asset(s) assigned successfully across ${createdAssignments.length} destination(s).`);
  } catch (error) {
    return response(res, 400, null, error.message || "Unable to process assignment workbook.");
  }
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
  const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, Number.parseInt(req.query.limit, 10) || 100));
  const filter = {};
  if (req.query.status) filter.status = req.query.status;
  if (req.query.assignmentType) filter.assignmentType = req.query.assignmentType;
  if (req.query.search) {
    let regex;
    try { regex = new RegExp(String(req.query.search).slice(0, 120), "i"); }
    catch { return assignmentResponse(res, 400, null, "Invalid regular expression in search filter."); }
    const matchingAssets = await InventoryAsset.find({ $or: [
      { assetId: regex }, { serialNumber: regex }, { brand: regex }, { modelNumber: regex },
    ] }).select("_id");
    const matchingItems = await InventoryItem.find({ name: regex }).select("_id");
    const itemAssets = matchingItems.length ? await InventoryAsset.find({ itemId: { $in: matchingItems.map(x => x._id) } }).select("_id") : [];
    const linkedIds = await InventoryAssignmentItem.find({ assetId: { $in: [...matchingAssets, ...itemAssets].map(x => x._id) } }).distinct("assignmentId");
    filter.$or = [
      { assignmentId: regex }, { assignmentType: regex },
      { "destination.districtName": regex }, { "destination.blockName": regex },
      { "destination.centerName": regex }, { "destination.className": regex },
      { _id: { $in: linkedIds } },
    ];
  }
  if (req.query.categoryId || req.query.itemId) {
    const assetFilter = {};
    if (req.query.categoryId) assetFilter.categoryId = req.query.categoryId;
    if (req.query.itemId) assetFilter.itemId = req.query.itemId;
    const matchingAssets = await InventoryAsset.find(assetFilter).select("_id");
    const linked = await InventoryAssignmentItem.find({ assetId: { $in: matchingAssets.map(a => a._id) } }).distinct("assignmentId");
    filter._id = { $in: linked };
  }
  const [docs, total] = await Promise.all([
    InventoryAssignment.find(filter)
      .populate("assignedBy", "name userId")
      .populate("assignedTo.userId", "name userId email")
      .populate("destination.districtId", "districtName")
      .populate("destination.blockId", "blockName")
      .populate("destination.centerId", "centerName")
      .sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit),
    InventoryAssignment.countDocuments(filter),
  ]);
  const ids = docs.map((d) => d._id);
  const items = await InventoryAssignmentItem.find({ assignmentId: { $in: ids } })
    .populate({ path: "assetId", populate: [{ path: "itemId", select: "name" }, { path: "categoryId", select: "name" }] });
  const grouped = new Map();
  for (const item of items) {
    const key = String(item.assignmentId);
    if (!grouped.has(key)) grouped.set(key, []);
    grouped.get(key).push(item);
  }
  const activeAssignments = await InventoryAssignment.find({ status: "ACTIVE" }).select("_id destination.centerId");
  const activeIds = activeAssignments.map(a => a._id);
  const activeItems = activeIds.length ? await InventoryAssignmentItem.find({ assignmentId: { $in: activeIds }, status: "ASSIGNED" }).select("assignmentId") : [];
  const centerByAssignment = new Map(activeAssignments.map(a => [String(a._id), String(a.destination?.centerId || "")]));
  const centerAssetCounts = {};
  for (const item of activeItems) {
    const centerKey = centerByAssignment.get(String(item.assignmentId));
    if (centerKey) centerAssetCounts[centerKey] = (centerAssetCounts[centerKey] || 0) + 1;
  }
  return assignmentResponse(res, 200, {
    items: docs.map((d) => ({ ...d.toObject(), items: grouped.get(String(d._id)) || [] })),
    total, page, limit, totalPages: Math.max(1, Math.ceil(total / limit)), centerAssetCounts,
  }, "Assignments fetched successfully");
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
