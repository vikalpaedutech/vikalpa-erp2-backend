import XLSX from "xlsx";
import { Super100Selection } from "../../models/student-management/super100selections.models.js";
import { asyncHandler } from "../../utils/async-handler.js";
import { ApiError } from "../../utils/api-error.js";
import { HS100SelectionVerified } from "../../models/student-management/hs100selectionsVerified.models.js";
import { UserRegionAccess } from "../../models/user-management/userRegionAccess.models.js";
import { District } from "../../models/region-management/district.models.js";
import { Block } from "../../models/region-management/block.models.js";
import { Center } from "../../models/region-management/center.models.js";
import { UserRole } from "../../models/user-management/userRole.models.js";
import { isAdminUser } from "../../utils/dashboard-access.utils.js";
import crypto from "crypto";
import { uploadToSpaces, deleteFromSpaces, getSignedUrlForSpacesKey } from "../../utils/space.utils.js";

const fields = ["unqId","srn","rollnumber","batch","student","father","districtName","blockName","village","category","gender","parentProfession","parentIncome","placementDone","placementDetails","admissionYear","packagesInLpa","collegeType","collegeStatus","course","collegeName","branch","schoolName10th","fatherContact","personalContact","whatsapp","alterNateContact"];
const clean = (v) => v === null || v === undefined ? "" : String(v).trim();
const normalize = (row) => {
  const data = {};
  fields.forEach((key) => data[key] = clean(row[key]));
  const placement = String(data.placementDone).toLowerCase();
  data.placementDone = ["true","1","yes","y"].includes(placement);
  if (!data.unqId) data.unqId = `S100-${Date.now()}-${Math.random().toString(36).slice(2,8)}`;
  return data;
};

export const createSuper100Selection = asyncHandler(async (req,res) => {
  const data = normalize(req.body || {});
  const created = await Super100Selection.create(data);
  res.status(201).json({ success:true, message:"Student added successfully", data:created });
});

export const listSuper100Selections = asyncHandler(async (req,res) => {
  const page = Math.max(1, Number(req.query.page) || 1);
  const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 20));
  const search = clean(req.query.search);
  const filter = {};
  if (req.query.status === "active") filter.isActive = true;
  if (req.query.status === "inactive") filter.isActive = false;
  if (search) {
    const rx = new RegExp(search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
    filter.$or = ["student","father","srn","rollnumber","districtName","collegeName"].map((k)=>({[k]:rx}));
  }
  const [data,total] = await Promise.all([
    Super100Selection.find(filter).sort({createdAt:-1}).skip((page-1)*limit).limit(limit).lean(),
    Super100Selection.countDocuments(filter)
  ]);
  res.json({success:true,data,pagination:{page,limit,total,totalPages:Math.ceil(total/limit)}});
});

export const getSuper100Selection = asyncHandler(async(req,res)=>{
  const data=await Super100Selection.findById(req.params.id);
  if(!data) throw new ApiError(404,"Student record not found");
  res.json({success:true,data});
});

export const updateSuper100Selection = asyncHandler(async(req,res)=>{
  const update={};
  fields.forEach((key)=>{ if(Object.prototype.hasOwnProperty.call(req.body||{},key)) update[key]=key==="placementDone" ? ["true","1","yes","y"].includes(String(req.body[key]).toLowerCase()) : clean(req.body[key]); });
  const data=await Super100Selection.findByIdAndUpdate(req.params.id,{$set:update},{new:true,runValidators:true});
  if(!data) throw new ApiError(404,"Student record not found");
  res.json({success:true,message:"Student updated successfully",data});
});

export const deactivateSuper100Selection = asyncHandler(async(req,res)=>{
  const remark=clean(req.body?.remark);
  if(!remark) throw new ApiError(400,"Remark is required to deactivate a student");
  const data=await Super100Selection.findByIdAndUpdate(req.params.id,{$set:{isActive:false,inactiveRemark:remark,inactiveAt:new Date()}},{new:true});
  if(!data) throw new ApiError(404,"Student record not found");
  res.json({success:true,message:"Student marked inactive",data});
});

export const downloadSuper100Template = asyncHandler(async(req,res)=>{
  const headers=fields;
  const sample=Object.fromEntries(fields.map((f)=>[f, f==="placementDone" ? "false" : ""]));
  sample.student="Example Student"; sample.srn="SAMPLE-SRN"; sample.batch="2026";
  const ws=XLSX.utils.aoa_to_sheet([headers,Object.values(sample)]);
  ws["!cols"]=headers.map(()=>({wch:20}));
  const wb=XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb,ws,"Super100 Students");
  const buffer=XLSX.write(wb,{type:"buffer",bookType:"xlsx"});
  res.setHeader("Content-Disposition",'attachment; filename="super100-students-template.xlsx"');
  res.type("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet").send(buffer);
});

export const exportSuper100Selections = asyncHandler(async (req,res) => {
  const rows = await Super100Selection.find({}).sort({createdAt:-1}).lean();
  const exportFields = [...fields, "isActive", "inactiveRemark", "createdAt", "updatedAt"];
  const data = rows.map((row) => Object.fromEntries(exportFields.map((key) => [key, row[key] ?? ""])));
  const ws = XLSX.utils.json_to_sheet(data, { header: exportFields });
  ws["!cols"] = exportFields.map((key) => ({ wch: Math.max(14, key.length + 2) }));
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Super100 Students");
  const buffer = XLSX.write(wb, { type: "buffer", bookType: "xlsx" });
  res.setHeader("Content-Disposition", 'attachment; filename="super100-all-students.xlsx"');
  res.type("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet").send(buffer);
});

export const bulkUploadSuper100 = asyncHandler(async(req,res)=>{
  if(!req.file) throw new ApiError(400,"Please upload an Excel or CSV file");
  const wb=XLSX.read(req.file.buffer,{type:"buffer"});
  const sheet=wb.Sheets[wb.SheetNames[0]];
  const rows=XLSX.utils.sheet_to_json(sheet,{defval:"",raw:false});
  const results={successCount:0,updatedCount:0,createdCount:0,failedCount:0,errors:[]};
  for(let i=0;i<rows.length;i++){
    const row=rows[i];
    try{
      const data=normalize(row);
      const suppliedId=clean(row.unqId);
      if(suppliedId){
        // Existing Unique ID means update this record instead of creating a duplicate.
        // Blank spreadsheet cells are treated as "no change", preserving existing values.
        const update={};
        fields.forEach((key)=>{
          const raw=row[key];
          if(raw!==undefined && raw!==null && String(raw).trim()!==""){
            update[key]=key==="placementDone"
              ? ["true","1","yes","y"].includes(String(raw).trim().toLowerCase())
              : clean(raw);
          }
        });
        const existing=await Super100Selection.findOne({unqId:suppliedId}).select("_id");
        if(existing){
          await Super100Selection.updateOne({_id:existing._id},{$set:update});
          results.successCount++;
          results.updatedCount++;
        }else{
          await Super100Selection.create(data);
          results.successCount++;
          results.createdCount++;
        }
      }else{
        await Super100Selection.create(data);
        results.successCount++;
        results.createdCount++;
      }
    }catch(error){
      results.failedCount++;
      results.errors.push({row:i+2,student:clean(row.student),srn:clean(row.srn),reason:error.code===11000?"Duplicate unqId":error.message});
    }
  }
  res.status(200).json({success:true,message:"Bulk upload processed",...results});
});


const isHS100SelectionAdmin = async (req) => {
  // User documents in this ERP do not store roleCode/roleName directly.
  // Resolve the active role through the UserRole -> Role mapping as well.
  if (isAdminUser(req)) return true;
  const assignedRoles = await UserRole.find({
    userId: req.user._id,
    isActive: true,
  }).populate({ path: "roleId", select: "roleName roleCode" }).lean();

  return assignedRoles.some(({ roleId }) => {
    const code = String(roleId?.roleCode || "").trim().toLowerCase();
    const name = String(roleId?.roleName || "").trim().toLowerCase();
    return code === "admin" || code === "administrator" ||
      name === "admin" || name === "administrator";
  });
};

const normalizeDistrictKey = (value) => clean(value).toLocaleLowerCase();
const hasAllowedDistrict = (allowedDistricts = [], districtName) => {
  const districtKey = normalizeDistrictKey(districtName);
  return Boolean(districtKey) && allowedDistricts.some(
    (allowedName) => normalizeDistrictKey(allowedName) === districtKey
  );
};

const uniqueDistrictNames = (names) => {
  const seen = new Set();
  return names.reduce((result, value) => {
    const name = clean(value);
    const key = normalizeDistrictKey(name);
    if (name && !seen.has(key)) {
      seen.add(key);
      result.push(name);
    }
    return result;
  }, []);
};

const getAllowedDistrictNames = async (req) => {
  if (await isHS100SelectionAdmin(req)) {
    return uniqueDistrictNames(await District.distinct("districtName"));
  }

  const access = await UserRegionAccess.find({ userId: req.user._id }).lean();
  if (access.some((a) => a.scope === "global")) {
    return uniqueDistrictNames(await District.distinct("districtName"));
  }

  const districtIds = access.filter((a) => a.scope === "district" && a.districtId).map((a) => a.districtId);
  const blockIds = access.filter((a) => a.scope === "block" && a.blockId).map((a) => a.blockId);
  const centerIds = access.filter((a) => a.scope === "center" && a.centerId).map((a) => a.centerId);
  if (blockIds.length) {
    const blocks = await Block.find({ _id: { $in: blockIds } }).select("districtId").lean();
    districtIds.push(...blocks.map((b) => b.districtId));
  }
  if (centerIds.length) {
    const centers = await Center.find({ _id: { $in: centerIds } }).select("districtId").lean();
    districtIds.push(...centers.map((c) => c.districtId));
  }
  if (!districtIds.length) return [];
  return uniqueDistrictNames(
    await District.find({ _id: { $in: districtIds } }).distinct("districtName")
  );
};

const districtNameRegexes = (districtNames = []) => uniqueDistrictNames(districtNames)
  .map((name) => new RegExp(`^${name.replace(/[.*+?^${}()|[\\]\\]/g, "\\$&")}$`, "i"));

export const listHS100SelectionDistricts = asyncHandler(async (req, res) => {
  const districts = await getAllowedDistrictNames(req);
  res.json({ success: true, data: districts.sort((a,b) => a.localeCompare(b)) });
});

export const listHS100Selections = asyncHandler(async (req, res) => {
  const page = Math.max(1, Number(req.query.page) || 1);
  const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 20));
  const admin = await isHS100SelectionAdmin(req);
  const allowedDistricts = await getAllowedDistrictNames(req);
  const sourceScope = admin ? {} : { districtName: { $in: districtNameRegexes(allowedDistricts) } };

  // Fetch source students first, then overlay verified records. The verified
  // document is authoritative for every field that has been edited.
  const source = await Super100Selection.find(sourceScope).sort({ student: 1 }).lean();
  const sourceIds = source.map((r) => r._id);
  const [overrides, added] = await Promise.all([
    sourceIds.length
      ? HS100SelectionVerified.find({ sourceId: { $in: sourceIds } }).lean()
      : Promise.resolve([]),
    HS100SelectionVerified.find({
      ...sourceScope,
      $or: [{ sourceId: null }, { sourceId: { $exists: false } }],
    }).lean(),
  ]);

  const overrideBySource = new Map(overrides.map((r) => [String(r.sourceId), r]));
  let merged = [
    ...source.map((r) => ({
      ...r,
      ...(overrideBySource.get(String(r._id)) || {}),
      _id: r._id,
      sourceId: r._id,
    })),
    ...added,
  ];

  // Enforce region access against the effective (verified) district.
  if (!admin) {
    const allowedDistrictKeys = new Set(allowedDistricts.map(normalizeDistrictKey));
    merged = merged.filter((r) => allowedDistrictKeys.has(normalizeDistrictKey(r.districtName)));
  }

  // Summary is based on the complete accessible dataset, independent of filters.
  const summary = {
    total: merged.length,
    collegeTypes: Object.entries(merged.reduce((counts, row) => {
      const type = clean(row.collegeType) || "Not Specified";
      counts[type] = (counts[type] || 0) + 1;
      return counts;
    }, {})).map(([collegeType, count]) => ({ collegeType, count }))
      .sort((a, b) => a.collegeType.localeCompare(b.collegeType)),
  };

  // Apply filters after merging so changed verified values are used for
  // district, college type and search as well as for the displayed card.
  const selectedDistrict = clean(req.query.district);
  if (selectedDistrict) merged = merged.filter((r) => normalizeDistrictKey(r.districtName) === normalizeDistrictKey(selectedDistrict));
  const selectedCollegeType = clean(req.query.collegeType);
  if (selectedCollegeType) merged = merged.filter((r) => clean(r.collegeType) === selectedCollegeType);
  const selectedBatch = clean(req.query.batch);
  if (selectedBatch) merged = merged.filter((r) => clean(r.batch) === selectedBatch);
  const selectedAdmissionYear = clean(req.query.admissionYear);
  if (selectedAdmissionYear) merged = merged.filter((r) =>
    clean(r.admissionYear).replace(/\\.0$/, "") === selectedAdmissionYear.replace(/\\.0$/, "")
  );
  const search = clean(req.query.search);
  if (search) {
    const rx = new RegExp(search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
    const searchable = ["student", "father", "srn", "rollnumber", "districtName", "collegeName", "collegeType", "unqId"];
    merged = merged.filter((r) => searchable.some((key) => rx.test(clean(r[key]))));
  }

  merged.sort((a, b) => clean(a.student).localeCompare(clean(b.student)));
  const collegeTypes = [...new Set(merged.map((r) => clean(r.collegeType)).filter(Boolean))].sort();
  const start = (page - 1) * limit;
  res.json({
    success: true,
    data: merged.slice(start, start + limit),
    collegeTypes,
    summary,
    pagination: {
      page,
      limit,
      total: merged.length,
      totalPages: Math.max(1, Math.ceil(merged.length / limit)),
    },
  });
});


export const exportHS100Selections = asyncHandler(async (req, res) => {
  const admin = await isHS100SelectionAdmin(req);
  const allowedDistricts = await getAllowedDistrictNames(req);
  const sourceScope = admin ? {} : { districtName: { $in: districtNameRegexes(allowedDistricts) } };
  const source = await Super100Selection.find(sourceScope).lean();
  const ids = source.map((r) => r._id);
  const [overrides, added] = await Promise.all([
    ids.length ? HS100SelectionVerified.find({ sourceId: { $in: ids } }).lean() : [],
    HS100SelectionVerified.find({ ...sourceScope, $or: [{ sourceId: null }, { sourceId: { $exists: false } }] }).lean(),
  ]);
  const bySource = new Map(overrides.map((r) => [String(r.sourceId), r]));
  const sourceById = new Map(source.map((r) => [String(r._id), r]));
  let rows = [...source.map((r) => ({ ...r, ...(bySource.get(String(r._id)) || {}), _id: r._id })), ...added];

  if (!admin) {
    const allowedDistrictKeys = new Set(allowedDistricts.map(normalizeDistrictKey));
    rows = rows.filter((r) => allowedDistrictKeys.has(normalizeDistrictKey(r.districtName)));
  }

  const filters = ["district", "batch", "admissionYear", "collegeType"];
  for (const key of filters) {
    const value = clean(req.query[key]);
    if (value) {
      const field = key === "district" ? "districtName" : key;
      rows = rows.filter((r) => key === "district"
        ? normalizeDistrictKey(r[field]) === normalizeDistrictKey(value)
        : clean(r[field]) === value);
    }
  }

  const search = clean(req.query.search);
  if (search) {
    const rx = new RegExp(search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
    rows = rows.filter((r) => ["student", "father", "srn", "rollnumber", "districtName", "collegeName", "unqId"].some((k) => rx.test(clean(r[k]))));
  }

  // Sheet 1 preserves the existing export (including verified values) and adds
  // the source document _id plus the linked verified document's sourceId.
  const exportFields = ["_id", ...fields, "sourceId", "photo", "photoKey", "photoFileName", "callingStatus", "callingSubStatus", "callingNotes", "callingLogs", "updatedBy", "createdAt", "updatedAt"];
  const data = await Promise.all(rows.map(async (r) => {
    let photoLink = r.photo?.url || "";
    if (r.photo?.key) {
      try { photoLink = await getSignedUrlForSpacesKey(r.photo.key, 7 * 24 * 60 * 60); } catch { /* keep stored URL as fallback */ }
    }
    return Object.fromEntries(exportFields.map((key) => [
      key,
      key === "_id" || key === "updatedBy" || key === "sourceId" ? String(r[key] || "") :
      key === "photo" ? photoLink :
      key === "photoKey" ? (r.photo?.key || "") :
      key === "photoFileName" ? (r.photo?.fileName || "") :
      key === "callingLogs" ? (r.callingLogs || []).map((x) => `${x.callingStatus} / ${x.callingSubStatus} / ${x.notes} / ${x.calledAt || ""}`).join(" | ") :
      r[key] ?? "",
    ]));
  }));

  // Sheet 2 compares every original Super100Selection schema field against
  // its corresponding value in hs100selectionsVerified. Updated columns remain
  // blank unless the verified value is genuinely different from the original.
  const comparisonFields = Object.keys(Super100Selection.schema.paths).filter((key) => key !== "_id");
  const comparisonHeaders = ["_id", "sourceId", ...comparisonFields.flatMap((key) => [key, `updated-${key}`])];
  const comparable = (value) => {
    if (value === undefined || value === null) return "";
    if (value instanceof Date) return value.toISOString();
    if (typeof value === "object" && value?._bsontype === "ObjectId") return String(value);
    if (typeof value === "object") return JSON.stringify(value);
    return String(value);
  };

  const newEntryRows = rows.filter((row) => !sourceById.has(String(row._id)));

  // Sheet 2 contains only records linked to an original Super100Selection.
  // New entries are separated into their own sheet below.
  const comparisonRows = rows
    .filter((row) => sourceById.has(String(row._id)))
    .map((row) => {
      const original = sourceById.get(String(row._id));
      const verified = bySource.get(String(original._id));
      const result = {
        _id: String(original._id),
        sourceId: verified?.sourceId ? String(verified.sourceId) : "",
      };
      for (const key of comparisonFields) {
        const originalValue = original[key] ?? "";
        const updatedValue = verified?.[key];
        result[key] = originalValue;
        result[`updated-${key}`] =
          verified && comparable(updatedValue) !== comparable(originalValue)
            ? updatedValue ?? ""
            : "";
      }
      return result;
    });

  // Sheet 3 contains verified-only new entries, with all original schema
  // fields populated from the submitted record and missing values left blank.
  const newEntryHeaders = ["_id", ...comparisonFields];
  const newEntryData = newEntryRows.map((row) => Object.fromEntries(
    newEntryHeaders.map((key) => [
      key,
      key === "_id"
        ? String(row[key] || "")
        : row[key] === undefined || row[key] === null
          ? ""
          : row[key] instanceof Date
            ? row[key].toISOString()
            : typeof row[key] === "object" && row[key]?._bsontype === "ObjectId"
              ? String(row[key])
              : typeof row[key] === "object"
                ? JSON.stringify(row[key])
                : row[key],
    ])
  ));

  // Sheet 4 summarizes original populated values in Super100Selection and
  // how many linked records have a changed value per field. Counts use the
  // same filtered source records included in this export.
  const exportedSourceIds = new Set(
    rows
      .filter((row) => row.sourceId || sourceById.has(String(row._id)))
      .map((row) => String(row.sourceId || row._id))
      .filter((id) => sourceById.has(id))
  );
  const originalRowsForSummary = source.filter((row) => exportedSourceIds.has(String(row._id)));
  const hasCountableOriginalValue = (value) => {
    if (value === undefined || value === null) return false;
    if (typeof value === "string") {
      const normalized = value.trim();
      return normalized !== "" && normalized.toLowerCase() !== "na";
    }
    return true;
  };
  const summaryRows = comparisonFields.map((key) => ({
    Field: key,
    "Original Count": originalRowsForSummary.filter((row) => hasCountableOriginalValue(row[key])).length,
    "Updated Count": comparisonRows.filter((row) => {
      const value = row[`updated-${key}`];
      return value !== undefined && value !== null && value !== "";
    }).length,
  }));
  summaryRows.push({
    Field: "New Entries",
    "Original Count": "",
    "Updated Count": newEntryRows.length,
  });

  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.json_to_sheet(data, { header: exportFields });
  ws["!cols"] = exportFields.map((key) => ({ wch: Math.min(40, Math.max(16, key.length + 2)) }));
  XLSX.utils.book_append_sheet(wb, ws, "HS100 Selection");

  const comparisonWs = XLSX.utils.json_to_sheet(comparisonRows, { header: comparisonHeaders });
  comparisonWs["!cols"] = comparisonHeaders.map((key) => ({ wch: Math.min(32, Math.max(16, key.length + 2)) }));
  XLSX.utils.book_append_sheet(wb, comparisonWs, "Comparison Report");

  const newEntryWs = XLSX.utils.json_to_sheet(newEntryData, { header: newEntryHeaders });
  newEntryWs["!cols"] = newEntryHeaders.map((key) => ({ wch: Math.min(32, Math.max(16, key.length + 2)) }));
  XLSX.utils.book_append_sheet(wb, newEntryWs, "New Entries");

  const summaryWs = XLSX.utils.json_to_sheet(summaryRows, { header: ["Field", "Original Count", "Updated Count"] });
  summaryWs["!cols"] = [{ wch: 28 }, { wch: 18 }, { wch: 18 }];
  XLSX.utils.book_append_sheet(wb, summaryWs, "Update Summary");

  const buffer = XLSX.write(wb, { type: "buffer", bookType: "xlsx" });
  res.setHeader("Content-Disposition", 'attachment; filename="hs100-selection-report.xlsx"');
  res.type("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet").send(buffer);
});

const buildHS100UniqueId = (studentName, fatherName, now = new Date()) => {
  const compactName = (value) => clean(value).replace(/[^a-z0-9]/gi, "");
  const namePart = `${compactName(studentName)}${compactName(fatherName)}` || "HS100Student";
  const yyyy = now.getFullYear();
  const mm = String(now.getMonth() + 1).padStart(2, "0");
  const dd = String(now.getDate()).padStart(2, "0");
  const hh = String(now.getHours()).padStart(2, "0");
  const min = String(now.getMinutes()).padStart(2, "0");
  const sec = String(now.getSeconds()).padStart(2, "0");
  const ms = String(now.getMilliseconds()).padStart(3, "0");
  return `${namePart}-${yyyy}${mm}${dd}-${hh}${min}${sec}${ms}`;
};

export const createHS100Selection = asyncHandler(async (req, res) => {
  const admin = await isHS100SelectionAdmin(req);
  const allowedDistricts = await getAllowedDistrictNames(req);
  const data = normalize(req.body || {});
  if (!admin && data.districtName && !hasAllowedDistrict(allowedDistricts, data.districtName)) throw new ApiError(403, "You do not have access to this district");

  // Unique ID is generated on the server; ignore any value sent by the client.
  const baseUniqueId = buildHS100UniqueId(data.student, data.father);
  let generatedUniqueId = baseUniqueId;
  let suffix = 1;
  while (await HS100SelectionVerified.exists({ unqId: generatedUniqueId })) {
    suffix += 1;
    generatedUniqueId = `${baseUniqueId}-${suffix}`;
  }
  data.unqId = generatedUniqueId;

  const source = data.srn ? await Super100Selection.findOne({ srn: data.srn, districtName: data.districtName }).lean() : null;
  let photo = undefined;
  if (req.file) {
    const ext = (req.file.originalname || "").split(".").pop().toLowerCase().replace(/[^a-z0-9]/g, "") || "jpg";
    photo = await uploadToSpaces({ file: req.file, folder: "hs100-selection-photos", fileName: `${crypto.randomUUID()}.${ext}` });
  }
  const saved = await HS100SelectionVerified.create({ ...data, ...(photo ? { photo } : {}), sourceId: source?._id || null, verifiedBy: req.user._id, updatedBy: req.user._id });
  res.status(201).json({ success: true, message: "HS100 selection added to verified collection", data: saved });
});


export const getHS100Selection = asyncHandler(async (req, res) => {
  const source = await Super100Selection.findById(req.params.id).lean();
  const verified = await HS100SelectionVerified.findOne({ sourceId: req.params.id }).lean();
  const added = source ? null : await HS100SelectionVerified.findById(req.params.id).lean();
  const record = source ? { ...source, ...(verified || {}), _id: source._id, sourceId: source._id } : added;
  if (!record) throw new ApiError(404, "HS100 selection not found");
  const allowed = await getAllowedDistrictNames(req);
  if (!(await isHS100SelectionAdmin(req)) && !hasAllowedDistrict(allowed, record.districtName)) throw new ApiError(403, "You do not have access to this student");
  if (record.photo?.key) record.photo.previewUrl = await getSignedUrlForSpacesKey(record.photo.key, 3600);
  res.json({ success: true, data: record });
});

export const updateHS100Selection = asyncHandler(async (req, res) => {
  const admin = await isHS100SelectionAdmin(req);
  const allowedDistricts = await getAllowedDistrictNames(req);
  const sourceId = req.params.id;
  const source = await Super100Selection.findById(sourceId).lean();
  const existingVerified = source ? null : await HS100SelectionVerified.findById(sourceId);
  const districtName = source?.districtName || existingVerified?.districtName;
  if (!districtName || (!admin && !hasAllowedDistrict(allowedDistricts, districtName))) throw new ApiError(404, "Student not found in your accessible districts");
  const update = {};
  fields.forEach((key) => {
    if (Object.prototype.hasOwnProperty.call(req.body || {}, key)) {
      update[key] = key === "placementDone"
        ? ["true","1","yes","y"].includes(String(req.body[key]).toLowerCase())
        : clean(req.body[key]);
    }
  });
  if (update.districtName && !admin && !hasAllowedDistrict(allowedDistricts, update.districtName)) throw new ApiError(403, "You do not have access to the selected district");
  let callPayload = req.body?.callingLog;
  if (typeof callPayload === "string") {
    try { callPayload = JSON.parse(callPayload); } catch { callPayload = null; }
  }
  const callEntry = callPayload && ["Connected", "Not Connected"].includes(callPayload.callingStatus)
    ? {
        callingStatus: callPayload.callingStatus,
        callingSubStatus: clean(callPayload.callingSubStatus),
        notes: clean(callPayload.notes),
        calledBy: req.user._id,
        calledAt: new Date(),
      }
    : null;
  let uploadedPhoto = null;
  if (req.file) {
    const ext = (req.file.originalname || "").split(".").pop().toLowerCase().replace(/[^a-z0-9]/g, "") || "jpg";
    uploadedPhoto = await uploadToSpaces({ file: req.file, folder: "hs100-selection-photos", fileName: `${crypto.randomUUID()}.${ext}` });
  }
  const removePhoto = ["true", "1"].includes(String(req.body?.removePhoto || "").toLowerCase());
  if (existingVerified) {
    if (uploadedPhoto) {
      if (existingVerified.photo?.key) await deleteFromSpaces(existingVerified.photo.key);
      existingVerified.photo = uploadedPhoto;
    } else if (removePhoto && existingVerified.photo?.key) {
      await deleteFromSpaces(existingVerified.photo.key);
      existingVerified.photo = { key: "", url: "", fileName: "" };
    }
    Object.assign(existingVerified, update, { verifiedBy: req.user._id, updatedBy: req.user._id });
    if (Object.keys(update).length) {
      existingVerified.approvedAt = null;
      existingVerified.approvedBy = null;
      existingVerified.approvalRemark = "";
    }
    if (callEntry) {
      existingVerified.callingLogs.push(callEntry);
      existingVerified.callingStatus = callEntry.callingStatus;
      existingVerified.callingSubStatus = callEntry.callingSubStatus;
      existingVerified.callingNotes = callEntry.notes;
    }
    const saved = await existingVerified.save();
    return res.json({ success: true, message: "HS100 selection updated in verified collection", data: saved });
  }
  // Do not pass source timestamps into $setOnInsert: Mongoose timestamps
  // manages updatedAt itself, and MongoDB rejects the same path in two operators.
  const {
    _id: sourceDocumentId,
    createdAt: sourceCreatedAt,
    updatedAt: sourceUpdatedAt,
    __v: sourceVersion,
    ...sourceSnapshot
  } = source;
  const setFields = {
    ...update,
    verifiedBy: req.user._id,
    updatedBy: req.user._id,
    ...(Object.keys(update).length ? { approvedAt: null, approvedBy: null, approvalRemark: "" } : {}),
    ...(callEntry ? {
      callingStatus: callEntry.callingStatus,
      callingSubStatus: callEntry.callingSubStatus,
      callingNotes: callEntry.notes,
    } : {}),
    ...(uploadedPhoto ? { photo: uploadedPhoto } : {}),
    ...(removePhoto ? { photo: { key: "", url: "", fileName: "" } } : {}),
  };
  // A source field must not appear in both $set and $setOnInsert.
  // The form submits most editable fields in $set, so strip those keys from
  // the insert snapshot to prevent MongoDB path-conflict errors (e.g. unqId).
  const insertSnapshot = Object.fromEntries(
    Object.entries(sourceSnapshot).filter(([key]) => !Object.prototype.hasOwnProperty.call(setFields, key))
  );
  const updateOperations = {
    $set: setFields,
    $setOnInsert: { ...insertSnapshot, sourceId: source._id },
    ...(callEntry ? { $push: { callingLogs: callEntry } } : {}),
  };
  const saved = await HS100SelectionVerified.findOneAndUpdate(
    { sourceId: source._id },
    updateOperations,
    { new: true, upsert: true, setDefaultsOnInsert: true }
  );
  res.json({ success: true, message: "HS100 selection saved to verified collection", data: saved });
});


const getPendingHS100Changes = async () => {
  const [sources, verified] = await Promise.all([
    Super100Selection.find({}).lean(),
    HS100SelectionVerified.find({ approvedAt: null }).lean(),
  ]);
  const sourceById = new Map(sources.map((row) => [String(row._id), row]));
  const pending = [];
  for (const record of verified) {
    if (!record.sourceId) continue;
    const original = sourceById.get(String(record.sourceId));
    if (!original) continue;
    const changedFields = fields.filter((key) => {
      const a = original[key] ?? "";
      const b = record[key] ?? "";
      return String(a) !== String(b);
    });
    if (changedFields.length) pending.push({ verifiedId: String(record._id), sourceId: String(record.sourceId), student: record.student || original.student || "", srn: record.srn || original.srn || "", districtName: record.districtName || original.districtName || "", changedFields });
  }
  return { pending, sources, verified };
};

export const getHS100ApprovalSummary = asyncHandler(async (req, res) => {
  const { pending, sources, verified } = await getPendingHS100Changes();
  const allowed = await getAllowedDistrictNames(req);
  const admin = await isHS100SelectionAdmin(req);
  const sourceById = new Map(sources.map((row) => [String(row._id), row]));
  const visiblePending = pending.filter((item) => admin || hasAllowedDistrict(allowed, sourceById.get(item.sourceId)?.districtName));
  const newEntries = verified.filter((r) => !r.sourceId && !r.approvedAt && (admin || hasAllowedDistrict(allowed, r.districtName)));
  res.json({ success: true, updateCount: visiblePending.length, newEntryCount: newEntries.length, pendingSourceIds: visiblePending.map((r) => r.sourceId) });
});

export const listPendingHS100Updates = asyncHandler(async (req, res) => {
  const { pending, sources, verified } = await getPendingHS100Changes();
  const sourceById = new Map(sources.map((r) => [String(r._id), r]));
  const verifiedById = new Map(verified.map((r) => [String(r._id), r]));
  const allowed = await getAllowedDistrictNames(req);
  const admin = await isHS100SelectionAdmin(req);
  const rows = pending.filter((p) => {
    const source = sourceById.get(p.sourceId);
    return admin || hasAllowedDistrict(allowed, source?.districtName);
  }).map((p) => ({ ...p, original: sourceById.get(p.sourceId), updated: verifiedById.get(p.verifiedId) }));
  res.json({ success: true, data: rows });
});

export const listPendingHS100NewEntries = asyncHandler(async (req, res) => {
  const [rows, allowed, admin] = await Promise.all([
    HS100SelectionVerified.find({ sourceId: null, approvedAt: null }).sort({ createdAt: -1 }).lean(),
    getAllowedDistrictNames(req),
    isHS100SelectionAdmin(req),
  ]);
  const data = rows.filter((r) => admin || hasAllowedDistrict(allowed, r.districtName));
  res.json({ success: true, data });
});

export const approveHS100Update = asyncHandler(async (req, res) => {
  const { verifiedId } = req.params;
  const verified = await HS100SelectionVerified.findById(verifiedId);
  if (!verified || !verified.sourceId || verified.approvedAt) throw new ApiError(404, "Pending update not found");
  const source = await Super100Selection.findById(verified.sourceId);
  if (!source) throw new ApiError(404, "Original student not found");
  const allowed = await getAllowedDistrictNames(req);
  if (!(await isHS100SelectionAdmin(req)) && !hasAllowedDistrict(allowed, source.districtName)) throw new ApiError(403, "You do not have access to this student");
  const changed = {};
  fields.forEach((key) => {
    const oldValue = source[key] ?? "";
    const newValue = verified[key] ?? "";
    if (String(oldValue) !== String(newValue)) changed[key] = verified[key];
  });
  Object.assign(source, changed);
  source.dataUpdatedBy = { userId: req.user._id, updatedAt: new Date(), remark: clean(req.body?.remark) };
  await source.save();
  verified.approvedAt = new Date();
  verified.approvedBy = req.user._id;
  verified.approvalRemark = clean(req.body?.remark);
  await verified.save();
  res.json({ success: true, message: "Update approved and applied to Super100 selection", data: source, updatedFields: Object.keys(changed) });
});

export const approveAllHS100Updates = asyncHandler(async (req, res) => {
  const { pending } = await getPendingHS100Changes();
  let approvedCount = 0, failed = [];
  for (const item of pending) {
    try {
      const verified = await HS100SelectionVerified.findById(item.verifiedId);
      const source = await Super100Selection.findById(item.sourceId);
      if (!verified || !source || verified.approvedAt) continue;
      const allowed = await getAllowedDistrictNames(req);
      if (!(await isHS100SelectionAdmin(req)) && !hasAllowedDistrict(allowed, source.districtName)) continue;
      fields.forEach((key) => { if (String(source[key] ?? "") !== String(verified[key] ?? "")) source[key] = verified[key]; });
      source.dataUpdatedBy = { userId: req.user._id, updatedAt: new Date(), remark: clean(req.body?.remark) };
      await source.save();
      verified.approvedAt = new Date(); verified.approvedBy = req.user._id; verified.approvalRemark = clean(req.body?.remark);
      await verified.save(); approvedCount++;
    } catch (error) { failed.push({ verifiedId: item.verifiedId, reason: error.message }); }
  }
  res.json({ success: true, approvedCount, failed });
});

export const approveHS100NewEntry = asyncHandler(async (req, res) => {
  const verified = await HS100SelectionVerified.findById(req.params.verifiedId);
  if (!verified || verified.sourceId || verified.approvedAt) throw new ApiError(404, "Pending new entry not found");
  const allowed = await getAllowedDistrictNames(req);
  if (!(await isHS100SelectionAdmin(req)) && !hasAllowedDistrict(allowed, verified.districtName)) throw new ApiError(403, "You do not have access to this student");
  const data = {};
  fields.forEach((key) => { data[key] = verified[key] ?? (key === "placementDone" ? false : ""); });
  data.dataUpdatedBy = { userId: req.user._id, updatedAt: new Date(), remark: clean(req.body?.remark) };
  const created = await Super100Selection.create(data);
  verified.sourceId = created._id;
  verified.approvedAt = new Date(); verified.approvedBy = req.user._id; verified.approvalRemark = clean(req.body?.remark);
  await verified.save();
  res.status(201).json({ success: true, data: created });
});

export const approveAllHS100NewEntries = asyncHandler(async (req, res) => {
  const rows = await HS100SelectionVerified.find({ sourceId: null, approvedAt: null }).lean();
  let addedCount = 0, failed = [];
  const allowed = await getAllowedDistrictNames(req);
  const admin = await isHS100SelectionAdmin(req);
  for (const row of rows) {
    try {
      if (!admin && !hasAllowedDistrict(allowed, row.districtName)) continue;
      const data = {};
      fields.forEach((key) => { data[key] = row[key] ?? (key === "placementDone" ? false : ""); });
      data.dataUpdatedBy = { userId: req.user._id, updatedAt: new Date(), remark: clean(req.body?.remark) };
      const created = await Super100Selection.create(data);
      await HS100SelectionVerified.updateOne({ _id: row._id, sourceId: null }, { $set: { sourceId: created._id, approvedAt: new Date(), approvedBy: req.user._id, approvalRemark: clean(req.body?.remark) } });
      addedCount++;
    } catch (error) { failed.push({ verifiedId: String(row._id), reason: error.message }); }
  }
  res.json({ success: true, addedCount, failed });
});
