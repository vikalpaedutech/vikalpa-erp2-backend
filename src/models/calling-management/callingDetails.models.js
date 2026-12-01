import mongoose, { Schema } from "mongoose";

const callingDetailsSchema = new Schema(
  {
    callingTypeId: {
      type: Schema.Types.ObjectId,
      ref: "CallingType",
    //   required: true,
      default: null,
    },

    enrollmentId: {
      type: Schema.Types.ObjectId,
      ref: "StudentEnrollment",
      default: null,
    },

    studentId: {
      type: Schema.Types.ObjectId,
      ref: "Student",
      default: null,
    },

    // Generic identifier used by miscellaneous calling workflows.
    uniqueDataId: {
      type: String,
      trim: true,
      default: null,
    },

    // Dynamic caller-facing fields configured through Key1/KeyValue1 ... Key10/KeyValue10.
    keyValuePairs: {
      type: [{
        key: { type: String, trim: true },
        value: { type: Schema.Types.Mixed },
      }],
      default: [],
    },

    // Optional attachment slots configured by KeyAttachementValue1-5 in bulk upload.
    // A blank label means that no attachment is requested for that slot.
    keyAttachments: {
      type: [{
        slot: { type: Number, min: 1, max: 5 },
        label: { type: String, trim: true },
        file: {
          url: { type: String, default: null },
          publicId: { type: String, default: null },
          fileName: { type: String, default: null },
          mimeType: { type: String, default: null },
          uploadedAt: { type: Date, default: null },
        },
      }],
      default: [],
    },

    calledDistrict: {
    type: String,
    trim: true,
    default: null,
},

calledBlock: {
    type: String,
    trim: true,
    default: null,
},

calledCenter: {
    type: String,
    trim: true,
    default: null,
},

    assignedTo: [
      {
        type: Schema.Types.ObjectId,
        ref: "User",
      },
    ],

    calledTo: {
      type: String,
      trim: true,
      required: true,
    },

    father: {
      type: String,
      trim: true,
    },

    contact1: {
      type: String,
      trim: true,
    },

    contact2: {
      type: String,
      trim: true,
    },

    contact3: {
      type: String,
      trim: true,
    },

    callingStatus: {
      type: String,
      trim: true,
    },

    remark: {
      type: String,
      trim: true,
    },

    comment: {
      type: String,
      trim: true,
    },

    additionalInformation1: {
      type: Schema.Types.Mixed,
      default: null,
    },

    additionalInformation2: {
      type: Schema.Types.Mixed,
      default: null,
    },

    additionalInformation3: {
      type: Schema.Types.Mixed,
      default: null,
    },

    additionalInformation4: {
      type: Schema.Types.Mixed,
      default: null,
    },

    additionalInformation5: {
      type: Schema.Types.Mixed,
      default: null,
    },

    additionalInformation6: {
      type: Schema.Types.Mixed,
      default: null,
    },

    additionalInformation7: {
      type: Schema.Types.Mixed,
      default: null,
    },

    additionalInformation8: {
      type: Schema.Types.Mixed,
      default: null,
    },

    additionalInformation9: {
      type: Schema.Types.Mixed,
      default: null,
    },

    additionalInformation10: {
      type: Schema.Types.Mixed,
      default: null,
    },

    additionalInfo: {
      type: Schema.Types.Mixed,
      default: null,
    },

    callingData: {
      type: Schema.Types.Mixed,
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

callingDetailsSchema.index({
  callingTypeId: 1,
});

callingDetailsSchema.index({
  studentId: 1,
});

callingDetailsSchema.index({
  enrollmentId: 1,
});

callingDetailsSchema.index({
  assignedTo: 1,
});

callingDetailsSchema.index({
  calledDistrict: 1,
  calledBlock: 1,
  calledCenter: 1,
});


callingDetailsSchema.index({ enrollmentId: 1, updatedAt: -1, createdAt: -1 });

export const CallingDetails = mongoose.model(
  "CallingDetails",
  callingDetailsSchema
);