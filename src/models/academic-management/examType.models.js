import mongoose, { Schema } from "mongoose";

const examTypeSchema = new Schema(
  {
    examTypeName: {
      type: String,
      required: true,
      trim: true,
      unique: true,
      maxlength: 100,
    },
    isActive: {
      type: Boolean,
      default: true,
    },
    createdBy: {
      type: Schema.Types.ObjectId,
      ref: "User",
    },
  },
  { timestamps: true }
);

export const ExamType = mongoose.model("ExamType", examTypeSchema);
