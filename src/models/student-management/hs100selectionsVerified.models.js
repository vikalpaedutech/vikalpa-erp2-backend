import mongoose from "mongoose";
import { Super100Selection } from "./super100selections.models.js";

// Separate collection: HS100 Selection edits are stored here, never in the source collection.
const verifiedSchema = Super100Selection.schema.clone();
verifiedSchema.add({
  sourceId: { type: mongoose.Schema.Types.ObjectId, default: null, index: true },
  photo: {
    key: { type: String, default: "" },
    url: { type: String, default: "" },
    fileName: { type: String, default: "" },
  },
  verifiedBy: { type: mongoose.Schema.Types.ObjectId, default: null },
  updatedBy: { type: mongoose.Schema.Types.ObjectId, default: null },
  approvedAt: { type: Date, default: null },
  approvedBy: { type: mongoose.Schema.Types.ObjectId, default: null },
  approvalRemark: { type: String, default: "" },
  callingStatus: { type: String, enum: ["", "Connected", "Not Connected"], default: "" },
  callingSubStatus: { type: String, enum: ["", "Detail Updated", "Other", "Call Not Picked", "Wrong Number"], default: "" },
  callingNotes: { type: String, default: "" },
  callingLogs: [{
    callingStatus: { type: String, enum: ["Connected", "Not Connected"], required: true },
    callingSubStatus: { type: String, enum: ["Detail Updated", "Other", "Call Not Picked", "Wrong Number"], required: true },
    notes: { type: String, default: "" },
    calledBy: { type: mongoose.Schema.Types.ObjectId, default: null },
    calledAt: { type: Date, default: Date.now }
  }],
});
verifiedSchema.set("collection", "hs100selectionsVerified");
verifiedSchema.index({ districtName: 1, collegeType: 1, student: 1 });
export const HS100SelectionVerified =
  mongoose.models.HS100SelectionVerified ||
  mongoose.model("HS100SelectionVerified", verifiedSchema, "hs100selectionsVerified");
