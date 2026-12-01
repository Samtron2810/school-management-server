import Teacher from "../models/Teacher.js";
import Subject from "../models/Subject.js";
import SchoolClass from "../models/SchoolClass.js";
import TeacherAssignment from "../models/TeacherAssignment.js";
import ClassSubject from "../models/ClassSubject.js";
import Assessment from "../models/Assessment.js";
import Attendance from "../models/Attendance.js";
import ApiError from "../utils/ApiError.js";
import findDocumentOrFail from "../utils/findDocumentOrFail.js";
import { getCurrentAcademicContext } from "../utils/academicContext.js";
import { getClassRoster } from "../utils/classRoster.js";
import withTransaction from "../utils/withTransaction.js";
import { formatFullName } from "../utils/nameSort.js";

const createTeacherAssignment = async (data) => {
  const { session, term } = await getCurrentAcademicContext();

  const teacher = await Teacher.findById(data.teacher);
  if (!teacher) {
    throw new ApiError(404, "Teacher not found.");
  }

  const subject = await Subject.findById(data.subject);
  if (!subject) {
    throw new ApiError(404, "Subject not found.");
  }

  const schoolClass = await SchoolClass.findById(data.schoolClass);
  if (!schoolClass) {
    throw new ApiError(404, "Class not found.");
  }

  const classSubject = await ClassSubject.findOne({
    schoolClass: schoolClass._id,
    subject: subject._id,
  });
  if (!classSubject) {
    throw new ApiError(
      400,
      "This subject is not assigned to the selected class.",
    );
  }

  const existingAssignment = await TeacherAssignment.findOne({
    subject: subject._id,
    schoolClass: schoolClass._id,
    session: session._id,
    term: term._id,
  });

  if (existingAssignment) {
    throw new ApiError(
      400,
      "This subject has already been assigned to a teacher for this class in the current term.",
    );
  }

  return await TeacherAssignment.create({
    teacher: teacher._id,
    subject: subject._id,
    schoolClass: schoolClass._id,
    session: session._id,
    term: term._id,
  });
};

const populateAssignment = (query) =>
  query
    .populate({
      path: "teacher",
      populate: {
        path: "user",
        select: "firstName lastName otherName",
      },
    })
    .populate("subject", "name code")
    .populate("schoolClass")
    .populate("session", "name")
    .populate("term", "name");

// GET /teacher-assignments
//   ?class=<id> ?teacher=<id> ?subject=<id> ?session=<id> ?term=<id>
// Any combination narrows the list; with none it returns every assignment.
const getTeacherAssignments = async (query = {}) => {
  const filter = {};
  for (const key of ["teacher", "subject", "session", "term"]) {
    if (typeof query[key] === "string" && query[key]) filter[key] = query[key];
  }
  if (typeof query.class === "string" && query.class) {
    filter.schoolClass = query.class;
  }

  return await populateAssignment(TeacherAssignment.find(filter)).sort({
    createdAt: -1,
  });
};

const getTeacherAssignment = async (assignmentId) => {
  const assignment = await populateAssignment(
    TeacherAssignment.findById(assignmentId),
  );

  if (!assignment) {
    throw new ApiError(404, "Teacher assignment not found.");
  }

  return assignment;
};

// Reassign a slot (swap teacher/class/subject) or toggle activation.
const updateTeacherAssignment = async (assignmentId, data) => {
  const assignment = await findDocumentOrFail(
    TeacherAssignment,
    assignmentId,
    "TeacherAssignment",
  );

  if (data.teacher) {
    const teacher = await Teacher.findById(data.teacher);
    if (!teacher) throw new ApiError(404, "Teacher not found.");
    assignment.teacher = teacher._id;
  }

  let nextSubject = assignment.subject;
  if (data.subject) {
    const subject = await Subject.findById(data.subject);
    if (!subject) throw new ApiError(404, "Subject not found.");
    nextSubject = subject._id;
  }

  let nextClass = assignment.schoolClass;
  if (data.schoolClass) {
    const schoolClass = await SchoolClass.findById(data.schoolClass);
    if (!schoolClass) throw new ApiError(404, "Class not found.");
    nextClass = schoolClass._id;
  }

  // The class/subject pairing must exist and the slot must be free.
  if (data.subject || data.schoolClass) {
    const classSubject = await ClassSubject.findOne({
      schoolClass: nextClass,
      subject: nextSubject,
    });
    if (!classSubject) {
      throw new ApiError(
        400,
        "This subject is not assigned to the selected class.",
      );
    }

    const conflict = await TeacherAssignment.findOne({
      subject: nextSubject,
      schoolClass: nextClass,
      session: assignment.session,
      term: assignment.term,
      _id: { $ne: assignment._id },
    });
    if (conflict) {
      throw new ApiError(
        400,
        "This subject has already been assigned to a teacher for this class this term.",
      );
    }

    assignment.subject = nextSubject;
    assignment.schoolClass = nextClass;
  }

  if (data.isActive !== undefined) assignment.isActive = data.isActive;

  await assignment.save();

  return await populateAssignment(TeacherAssignment.findById(assignment._id));
};

const deleteTeacherAssignment = async (assignmentId) => {
  const assignment = await findDocumentOrFail(
    TeacherAssignment,
    assignmentId,
    "TeacherAssignment",
  );

  const assessment = await Assessment.findOne({
    teacherAssignment: assignment._id,
  });
  if (assessment) {
    throw new ApiError(
      400,
      "This assignment has assessments and cannot be deleted.",
    );
  }

  const attendance = await Attendance.findOne({
    teacherAssignment: assignment._id,
  });
  if (attendance) {
    throw new ApiError(
      400,
      "This assignment has attendance records and cannot be deleted.",
    );
  }

  await assignment.deleteOne();
};

// ── Bulk: one teacher → many classes × subjects ─────────────────────────────

const BULK_PAIR_LIMIT = 500;

const classLabelOf = (schoolClass) =>
  [schoolClass?.className, schoolClass?.arm].filter(Boolean).join(" ");

// POST /teacher-assignments/bulk
// body: { teacher, classes: [id], subjects: [id], replace?, dryRun? }
// Every class × subject pair the class actually offers becomes an assignment
// for the current term. Pairs already held by another teacher are skipped,
// or moved to this teacher when `replace` is true. `dryRun` returns the same
// report without saving, for the preview.
const bulkAssignTeacher = async (data) => {
  const replace = data.replace === true;
  const dryRun = data.dryRun === true;
  const classIds = [...new Set(data.classes.map(String))];
  const subjectIds = [...new Set(data.subjects.map(String))];

  if (classIds.length * subjectIds.length > BULK_PAIR_LIMIT) {
    throw new ApiError(
      400,
      `Too many combinations at once (max ${BULK_PAIR_LIMIT}). Pick fewer classes or subjects.`,
    );
  }

  const { session, term } = await getCurrentAcademicContext();

  const teacher = await Teacher.findById(data.teacher).populate(
    "user",
    "firstName lastName otherName",
  );
  if (!teacher) throw new ApiError(404, "Teacher not found.");
  if (teacher.isActive === false) {
    throw new ApiError(400, "This teacher is inactive.");
  }

  const [classes, subjects, classSubjects, existing] = await Promise.all([
    SchoolClass.find({ _id: { $in: classIds } })
      .sort({ level: 1, className: 1, arm: 1 })
      .lean(),
    Subject.find({ _id: { $in: subjectIds } }).sort({ name: 1 }).lean(),
    ClassSubject.find({
      schoolClass: { $in: classIds },
      subject: { $in: subjectIds },
    }).lean(),
    TeacherAssignment.find({
      schoolClass: { $in: classIds },
      subject: { $in: subjectIds },
      session: session._id,
      term: term._id,
    }).populate({
      path: "teacher",
      populate: { path: "user", select: "firstName lastName otherName" },
    }),
  ]);

  if (classes.length !== classIds.length) {
    throw new ApiError(404, "One or more classes were not found.");
  }
  if (subjects.length !== subjectIds.length) {
    throw new ApiError(404, "One or more subjects were not found.");
  }

  const pairKey = (classId, subjectId) => `${classId}:${subjectId}`;
  const offered = new Set(
    classSubjects.map((cs) => pairKey(cs.schoolClass, cs.subject)),
  );
  const existingByPair = new Map(
    existing.map((a) => [pairKey(a.schoolClass, a.subject), a]),
  );

  const report = {
    teacher: { _id: teacher._id, name: formatFullName(teacher.user) },
    session: { _id: session._id, name: session.name },
    term: { _id: term._id, name: term.name },
    dryRun,
    created: [],
    reassigned: [],
    skipped: [],
    notOffered: [],
  };
  const toCreate = [];
  const toReassign = [];

  for (const schoolClass of classes) {
    for (const subject of subjects) {
      const key = pairKey(schoolClass._id, subject._id);
      const row = {
        schoolClass: { _id: schoolClass._id, name: classLabelOf(schoolClass) },
        subject: { _id: subject._id, name: subject.name, code: subject.code },
      };

      if (!offered.has(key)) {
        report.notOffered.push(row);
        continue;
      }

      const current = existingByPair.get(key);
      if (!current) {
        report.created.push(row);
        toCreate.push({
          teacher: teacher._id,
          subject: subject._id,
          schoolClass: schoolClass._id,
          session: session._id,
          term: term._id,
        });
        continue;
      }

      const currentName =
        formatFullName(current.teacher?.user) || "another teacher";

      if (String(current.teacher?._id ?? current.teacher) === String(teacher._id)) {
        report.skipped.push({ ...row, reason: "Already assigned to this teacher" });
      } else if (replace) {
        report.reassigned.push({ ...row, previousTeacher: currentName });
        toReassign.push(current._id);
      } else {
        report.skipped.push({ ...row, reason: `Already assigned to ${currentName}` });
      }
    }
  }

  if (!dryRun && (toCreate.length || toReassign.length)) {
    // All-or-nothing; the unique index catches a slot taken mid-request.
    await withTransaction(async (txn) => {
      if (toCreate.length) {
        await TeacherAssignment.insertMany(toCreate, { session: txn });
      }
      if (toReassign.length) {
        await TeacherAssignment.updateMany(
          { _id: { $in: toReassign } },
          { $set: { teacher: teacher._id, isActive: true } },
          { session: txn },
        );
      }
    }).catch((error) => {
      if (error?.code === 11000) {
        throw new ApiError(
          409,
          "Some of these slots were just assigned by someone else. Preview again and retry.",
        );
      }
      throw error;
    });
  }

  report.counts = {
    created: report.created.length,
    reassigned: report.reassigned.length,
    skipped: report.skipped.length,
    notOffered: report.notOffered.length,
  };

  return report;
};

// Teacher-scoped: the signed-in teacher's own assignments.
const getMyTeacherAssignments = async (user) => {
  const teacher = await Teacher.findOne({ user: user._id });

  if (!teacher) {
    throw new ApiError(404, "Teacher profile not found.");
  }

  return await populateAssignment(
    TeacherAssignment.find({ teacher: teacher._id }),
  ).sort({ createdAt: -1 });
};

// Class roster for an assignment — the enrolled students of its class for
// the assignment's session. Admins can view any assignment's roster;
// teachers only their own.
const getAssignmentStudents = async (assignmentId, user) => {
  const assignment = await findDocumentOrFail(
    TeacherAssignment,
    assignmentId,
    "TeacherAssignment",
  );

  if (user.role === "teacher") {
    const teacher = await Teacher.findOne({ user: user._id });

    if (
      !teacher ||
      assignment.teacher.toString() !== teacher._id.toString()
    ) {
      throw new ApiError(403, "You are not assigned to this class subject.");
    }
  }

  // One row per student (enrollments exist per term).
  const enrollments = await getClassRoster(
    assignment.schoolClass,
    assignment.session,
    {
      statuses: ["Active"],
      populate: [
        {
          path: "student",
          match: { isActive: true },
          populate: {
            path: "user",
            select: "firstName lastName otherName username email avatar",
          },
        },
        { path: "schoolClass" },
      ],
    },
  );

  return enrollments.filter((enrollment) => enrollment.student);
};

export default {
  createTeacherAssignment,
  bulkAssignTeacher,
  getTeacherAssignments,
  getTeacherAssignment,
  updateTeacherAssignment,
  deleteTeacherAssignment,
  getMyTeacherAssignments,
  getAssignmentStudents,
};
