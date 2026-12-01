import XLSX from "xlsx";
import { Super100Selection } from "../../models/student-management/super100selections.models.js";
import { asyncHandler } from "../../utils/async-handler.js";
import { ApiError } from "../../utils/api-error.js";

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
