import { Schema, model } from "mongoose";

// A staff-set position for one student's report card in one term. It
// REPLACES the automatic position (rank of the student's average within the
// class); deleting this document brings the automatic position back.
const reportCardPositionSchema = new Schema(
  {
    student: { type: Schema.Types.ObjectId, ref: "Student", required: true },
    session: { type: Schema.Types.ObjectId, ref: "Session", required: true },
    term: { type: Schema.Types.ObjectId, ref: "Term", required: true },

    position: {
      type: Number,
      required: true,
      min: 1,
      max: 1000, // the school-wide cap (settings) is applied on top of this
      validate: { validator: Number.isInteger, message: "Position must be a whole number." },
    },

    updatedBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
  },
  { timestamps: true, versionKey: false },
);

reportCardPositionSchema.index(
  { student: 1, session: 1, term: 1 },
  { unique: true },
);

const ReportCardPosition = model("ReportCardPosition", reportCardPositionSchema);

export default ReportCardPosition;
