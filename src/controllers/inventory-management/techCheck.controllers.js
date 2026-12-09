import mongoose from "mongoose";
import XLSX from "xlsx";
import { District } from "../../models/region-management/district.models.js";
import { Block } from "../../models/region-management/block.models.js";
import { Center } from "../../models/region-management/center.models.js";
import { InventoryAssignment } from "../../models/inventory-management/inventoryAssignment.model.js";
import { InventoryAssignmentItem } from "../../models/inventory-management/inventoryAssignmentItem.model.js";
import { InventoryAsset } from "../../models/inventory-management/inventoryAsset.model.js";
import { InventoryItem } from "../../models/inventory-management/inventoryItem.model.js";
import { InventoryCategory } from "../../models/inventory-management/inventoryCategory.model.js";
import { TechCheckSession } from "../../models/inventory-management/techCheckSession.model.js";
import { TechCheckRecord } from "../../models/inventory-management/techCheckRecord.model.js";

const send = (res, status, data, message) => res.status(status).json({ statusCode: status, data, message, success: status < 400 });
const userId = req => req.user?._id || req.user?.id || null;
const dateRange = value => { const d = new Date(`${value}T00:00:00.000Z`); if (Number.isNaN(d.getTime())) return null; return { $gte: d, $lt: new Date(d.getTime()+86400000) }; };

export const getTechCheckOptions = async (req,res) => {
  try {
    const [districts, blocks, centers] = await Promise.all([
      District.find({}).select("districtName").sort({districtName:1}),
      Block.find({}).select("blockName districtId").sort({blockName:1}),
      Center.find({isCenterAvailable:{$ne:false}}).select("centerName centerCode districtId blockId availableClasses").populate("districtId","districtName").populate("blockId","blockName").sort({centerName:1})
    ]);
    return send(res,200,{districts,blocks,centers},"Tech Check filters loaded.");
  } catch(e) { return send(res,500,null,e.message); }
};

export const getTechCheckAssets = async (req,res) => {
  try {
    const {centerId,districtId,blockId,classId,checkDate} = req.query;
    if (!classId) return send(res,400,null,"Select a Class.");
    if (centerId && !mongoose.Types.ObjectId.isValid(centerId)) return send(res,400,null,"Invalid Center.");
    const centerFilter = {isCenterAvailable:{$ne:false}};
    if (centerId) centerFilter._id = centerId;
    if (districtId) centerFilter.districtId = districtId;
    if (blockId) centerFilter.blockId = blockId;
    const search = String(req.query.search || "").trim().slice(0, 120);
    if (search) {
      let regex;
      try { regex = new RegExp(search, "i"); }
      catch { return send(res, 400, null, "Invalid regular expression in search filter."); }
      const [matchingDistricts, matchingBlocks] = await Promise.all([
        District.find({ districtName: regex }).select("_id"),
        Block.find({ blockName: regex }).select("_id"),
      ]);
      centerFilter.$or = [
        { centerName: regex }, { centerCode: regex },
        { districtId: { $in: matchingDistricts.map(x => x._id) } },
        { blockId: { $in: matchingBlocks.map(x => x._id) } },
      ];
    }
    const centers = await Center.find(centerFilter)
      .populate("districtId","districtName").populate("blockId","blockName")
      .sort({centerName:1});
    const cls = String(classId);
    const matchingCenters = centers.filter(c => (c.availableClasses||[]).map(String).includes(cls));
    const range = checkDate ? dateRange(checkDate) : null;
    const allGroups = await Promise.all(matchingCenters.map(async center => {
      const assignments = await InventoryAssignment.find({
        status:"ACTIVE", assignmentType:"CLASS", "destination.centerId":center._id,
        "destination.classId":cls
      }).select("_id");
      const assignmentIds = assignments.map(a=>a._id);
      const links = assignmentIds.length
        ? await InventoryAssignmentItem.find({assignmentId:{$in:assignmentIds},status:"ASSIGNED"}).select("assetId assetCode itemName")
        : [];
      const assetIds = [...new Set(links.map(x=>String(x.assetId)))];
      const assets = assetIds.length
        ? await InventoryAsset.find({_id:{$in:assetIds},status:"ASSIGNED"})
            .populate("itemId","name categoryId").populate({path:"categoryId",select:"name code"}).sort({createdAt:1})
        : [];
      const itAssets = assets.filter(a => /it|computer|laptop|desktop|mini.?pc|mic|microphone|keyboard|mouse|monitor|display|printer|projector|ups|router|webcam|headphone|speaker/i.test(`${a.categoryId?.name||""} ${a.itemId?.name||""}`));
      let session = null, records = [];
      if (range) {
        session = await TechCheckSession.findOne({centerId:center._id,classId:cls,checkDate:range});
        if (session) records = await TechCheckRecord.find({sessionId:session._id});
      }
      const recordMap = new Map(records.map(r=>[String(r.assetId),r]));
      return {
        center:{_id:center._id,centerName:center.centerName,district:center.districtId?.districtName||"",block:center.blockId?.blockName||""},
        classId:cls,session,
        assets:itAssets.map(a=>({assetId:a._id,assetCode:a.assetId,itemName:a.itemId?.name||"Asset",categoryName:a.categoryId?.name||"",healthStatus:recordMap.get(String(a._id))?.healthStatus||"",remarks:recordMap.get(String(a._id))?.remarks||""}))
      };
    }));
    const flattened = allGroups.flatMap(group => group.assets.map(asset => ({ group, asset })));
    const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
    const limit = Math.min(50, Math.max(1, Number.parseInt(req.query.limit, 10) || 50));
    const total = flattened.length;
    const pageRows = flattened.slice((page - 1) * limit, page * limit);
    const pageGroups = new Map();
    for (const row of pageRows) {
      const key = String(row.group.center._id);
      if (!pageGroups.has(key)) pageGroups.set(key, { ...row.group, assets: [] });
      pageGroups.get(key).assets.push(row.asset);
    }
    const groups = [...pageGroups.values()];
    return send(res,200,{groups,centersCount:groups.length,total,page,limit,totalPages:Math.max(1,Math.ceil(total/limit))},"Tech Check assets loaded.");
  } catch(e) { return send(res,500,null,e.message||"Unable to load Tech Check assets."); }
};

export const submitTechCheck = async (req,res) => {
  try {
    const {centerId,classId,checkDate,records} = req.body;
    if (!centerId || !mongoose.Types.ObjectId.isValid(centerId) || !classId || !checkDate || !Array.isArray(records) || !records.length)
      return send(res,400,null,"Center, Class, Date and asset statuses are required.");
    const range = dateRange(checkDate);
    if (!range) return send(res,400,null,"Invalid Tech Check date.");
    const center = await Center.findById(centerId);
    if (!center) return send(res,404,null,"Center not found.");
    if (!(center.availableClasses||[]).map(String).includes(String(classId))) return send(res,400,null,"Selected class is not configured for this Center.");
    let session = await TechCheckSession.findOne({ centerId, classId: String(classId), checkDate: range });
    if (!session) session = await TechCheckSession.create({
      centerId, classId: String(classId), checkDate: range.$gte,
      districtId: center.districtId, blockId: center.blockId,
      submittedBy: userId(req), submittedAt: new Date(), status: "SUBMITTED",
    });
    else {
      session.status = "SUBMITTED"; session.submittedBy = userId(req);
      session.submittedAt = new Date(); session.districtId = center.districtId;
      session.blockId = center.blockId; await session.save();
    }
    const ids = records.map(r=>r.assetId);
    if (ids.some(id=>!mongoose.Types.ObjectId.isValid(id))) return send(res,400,null,"Invalid asset reference.");
    const assigned = await InventoryAssignmentItem.find({assetId:{$in:ids},status:"ASSIGNED"}).populate({path:"assignmentId",match:{status:"ACTIVE",assignmentType:"CLASS","destination.centerId":center._id,"destination.classId":String(classId)}});
    const allowed = new Set(assigned.filter(x=>x.assignmentId).map(x=>String(x.assetId)));
    for (const r of records) {
      if (!allowed.has(String(r.assetId))) return send(res,400,null,`Asset ${r.assetCode||r.assetId} is not assigned to this Center/Class.`);
      if (!["WORKING","NOT_WORKING","NOT_AVAILABLE"].includes(r.healthStatus)) return send(res,400,null,"Choose a valid health status for every asset.");
    }
    await Promise.all(records.map(r=>TechCheckRecord.findOneAndUpdate(
      {sessionId:session._id,assetId:r.assetId},
      {$set:{assetCode:r.assetCode||"",itemName:r.itemName||"",healthStatus:r.healthStatus,remarks:r.remarks||"",checkedBy:userId(req),checkedAt:new Date()}},
      {new:true,upsert:true,setDefaultsOnInsert:true}
    )));
    return send(res,200,{sessionId:session._id,recordCount:records.length},"Tech Check submitted successfully.");
  } catch(e) { return send(res,500,null,e.message||"Unable to submit Tech Check."); }
};


export const saveTechCheckRecord = async (req, res) => {
  try {
    const { centerId, classId, checkDate, assetId, assetCode, itemName, healthStatus, remarks } = req.body;
    if (!centerId || !mongoose.Types.ObjectId.isValid(centerId) || !classId || !checkDate || !assetId || !mongoose.Types.ObjectId.isValid(assetId))
      return send(res, 400, null, "Center, Class, Date and Asset are required.");
    if (healthStatus && !["WORKING", "NOT_WORKING", "NOT_AVAILABLE"].includes(healthStatus))
      return send(res, 400, null, "Choose a valid health status.");
    const range = dateRange(checkDate);
    if (!range) return send(res, 400, null, "Invalid Tech Check date.");
    const center = await Center.findById(centerId);
    if (!center) return send(res, 404, null, "Center not found.");
    const assignment = await InventoryAssignmentItem.findOne({ assetId, status: "ASSIGNED" })
      .populate({ path: "assignmentId", match: { status: "ACTIVE", assignmentType: "CLASS", "destination.centerId": center._id, "destination.classId": String(classId) } });
    if (!assignment?.assignmentId) return send(res, 400, null, "This asset is not assigned to the selected Center/Class.");
    // A Tech Check session is considered submitted as soon as the first
    // individual asset status is saved. Do not create/leave a DRAFT session.
    if (!healthStatus) return send(res, 400, null, "Select a status before saving a remark.");
    // Persist the session as submitted on the first saved status.
    const savedAt = new Date();
    let session = await TechCheckSession.findOne({ centerId, classId: String(classId), checkDate: range });
    if (!session) {
      session = await TechCheckSession.create({
        centerId, classId: String(classId), checkDate: range.$gte,
        districtId: center.districtId, blockId: center.blockId,
        status: "SUBMITTED", submittedBy: userId(req), submittedAt: savedAt,
      });
    } else {
      session = await TechCheckSession.findByIdAndUpdate(session._id, { $set: {
        districtId: center.districtId, blockId: center.blockId,
        status: "SUBMITTED", submittedBy: userId(req), submittedAt: savedAt,
      } }, { new: true, runValidators: true });
    }
    const update = { assetCode: assetCode || "", itemName: itemName || "", remarks: remarks || "", healthStatus, checkedBy: userId(req), checkedAt: savedAt };
    const record = await TechCheckRecord.findOneAndUpdate(
      { sessionId: session._id, assetId },
      { $set: update },
      { new: true, upsert: true, setDefaultsOnInsert: true, runValidators: true }
    );
    return send(res, 200, { record }, "Tech Check saved.");
  } catch (e) { return send(res, 500, null, e.message || "Unable to save Tech Check."); }
};

export const getTechCheckReport = async (req, res) => {
  try {
    const date = req.query.date || new Date().toISOString().slice(0, 10);
    const range = dateRange(date);
    if (!range) return send(res, 400, null, "Invalid report date.");
    const sessions = await TechCheckSession.find({ checkDate: range })
      .populate("centerId", "centerName centerCode")
      .populate("districtId", "districtName")
      .populate("blockId", "blockName")
      .populate("submittedBy", "name userId")
      .sort({ updatedAt: -1 });
    const records = await TechCheckRecord.find({ sessionId: { $in: sessions.map(s => s._id) } })
      .populate("checkedBy", "name userId")
      .populate("assetId", "assetId serialNumber")
      .sort({ checkedAt: -1 });
    const sessionMap = new Map(sessions.map(s => [String(s._id), s]));
    const rows = records.map(r => {
      const session = sessionMap.get(String(r.sessionId));
      return {
        date, district: session?.districtId?.districtName || "", block: session?.blockId?.blockName || "",
        center: session?.centerId?.centerName || "", class: session?.classId || "",
        assetCode: r.assetCode || r.assetId?.assetId || "", itemName: r.itemName || "",
        status: r.healthStatus, remark: r.remarks || "",
        markedBy: r.checkedBy?.name || r.checkedBy?.userId || "",
        markedAt: r.checkedAt || r.updatedAt,
      };
    });
    if (String(req.query.export || "").toLowerCase() === "xlsx") {
      const worksheet = XLSX.utils.json_to_sheet(rows.map(r => ({
        Date: r.date, District: r.district, Block: r.block, Center: r.center, Class: r.class,
        "Asset ID": r.assetCode, "Asset Name": r.itemName, Status: r.status, Remark: r.remark,
        "Marked By": r.markedBy, "Marked At": r.markedAt ? new Date(r.markedAt).toLocaleString("en-IN") : "",
      })));
      const workbook = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(workbook, worksheet, "Tech Check Report");
      const buffer = XLSX.write(workbook, { type: "buffer", bookType: "xlsx" });
      res.setHeader("Content-Disposition", `attachment; filename="tech-check-report-${date}.xlsx"`);
      res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
      return res.status(200).send(buffer);
    }
    return send(res, 200, { rows, total: rows.length, date }, "Tech Check report loaded.");
  } catch (e) { return send(res, 500, null, e.message || "Unable to load Tech Check report."); }
};
