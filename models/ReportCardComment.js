import { Schema, model } from "mongoose";

// A teacher's hand-written comment for one student's report card in one
// term. It REPLACES the automatic comment (picked from the school-wide
// commentBands setting by the student's average); deleting this document
// brings the automatic comment back.
const reportCardCommentSchema = new Schema(
  {
    student: {
      type: Schema.Types.ObjectId,
      ref: "Student",
      required: true,
    },

    session: {
      type: Schema.Types.ObjectId,
      ref: "Session",
      required: true,
    },

    term: {
      type: Schema.Types.ObjectId,
      ref: "Term",
      required: true,
    },

    comment: {
      type: String,
      required: true,
      trim: true,
      maxlength: 500,
    },

    updatedBy: {
      type: Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
  },
  {
    timestamps: true,
    versionKey: false,
  },
);

reportCardCommentSchema.index(
  { student: 1, session: 1, term: 1 },
  { unique: true },
);

const ReportCardComment = model("ReportCardComment", reportCardCommentSchema);

export default ReportCardComment;
