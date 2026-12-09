import mongoose from "mongoose";
import { ExamType } from "../../models/academic-management/examType.models.js";
import { Exam } from "../../models/academic-management/exam.models.js";
import { asyncHandler } from "../../utils/async-handler.js";
import { ApiError } from "../../utils/api-error.js";
import { ApiResponse } from "../../utils/api-response.js";

export const createExamType = asyncHandler(async (req, res) => {
  const examTypeName = String(req.body.examTypeName || "").trim();
  if (!examTypeName) throw new ApiError(400, "Exam type name is required");
  const existing = await ExamType.findOne({ examTypeName: { $regex: `^${examTypeName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, $options: "i" } });
  if (existing) throw new ApiError(409, "This exam type already exists");
  const examType = await ExamType.create({ examTypeName, createdBy: req.user?._id || req.user?.id });
  return res.status(201).json(new ApiResponse(201, { examType }, "Exam type created successfully"));
});

export const getExamTypes = asyncHandler(async (req, res) => {
  // Seed the exam types that were previously hard-coded in the forms.
  // This runs only for a brand-new/empty master collection.
  if (await ExamType.countDocuments() === 0) {
    const defaults = ["SAT", "UT", "Half Yearly", "Annual", "Practice Test", "Olympiad", "Focus 400 Test"];
    await ExamType.bulkWrite(defaults.map((examTypeName) => ({
      updateOne: {
        filter: { examTypeName },
        update: { $setOnInsert: { examTypeName, isActive: true } },
        upsert: true,
      },
    })));
  }
  const filter = {};
  if (req.query.isActive === "true") filter.isActive = true;
  if (req.query.isActive === "false") filter.isActive = false;
  if (req.query.includeInactive !== "true" && req.query.isActive === undefined) filter.isActive = true;
  const examTypes = await ExamType.find(filter).sort({ examTypeName: 1 }).lean();
  return res.status(200).json(new ApiResponse(200, { examTypes }, "Exam types fetched successfully"));
});

export const updateExamType = asyncHandler(async (req, res) => {
  const { examTypeId } = req.params;
  if (!mongoose.Types.ObjectId.isValid(examTypeId)) throw new ApiError(400, "Invalid exam type ID");
  const examType = await ExamType.findById(examTypeId);
  if (!examType) throw new ApiError(404, "Exam type not found");
  if (req.body.examTypeName !== undefined) {
    const name = String(req.body.examTypeName).trim();
    if (!name) throw new ApiError(400, "Exam type name cannot be empty");
    const duplicate = await ExamType.findOne({ _id: { $ne: examTypeId }, examTypeName: { $regex: `^${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, $options: "i" } });
    if (duplicate) throw new ApiError(409, "This exam type already exists");
    const previousName = examType.examTypeName;
    examType.examTypeName = name;
    if (previousName !== name) {
      await Exam.updateMany({ examType: previousName }, { $set: { examType: name } });
    }
  }
  if (req.body.isActive !== undefined) examType.isActive = Boolean(req.body.isActive);
  await examType.save();
  return res.status(200).json(new ApiResponse(200, { examType }, "Exam type updated successfully"));
});

export const deleteExamType = asyncHandler(async (req, res) => {
  const { examTypeId } = req.params;
  if (!mongoose.Types.ObjectId.isValid(examTypeId)) throw new ApiError(400, "Invalid exam type ID");
  const examType = await ExamType.findById(examTypeId);
  if (!examType) throw new ApiError(404, "Exam type not found");
  await examType.deleteOne();
  return res.status(200).json(new ApiResponse(200, null, "Exam type deleted successfully"));
});
