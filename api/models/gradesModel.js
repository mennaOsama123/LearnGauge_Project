const mongoose = require("mongoose");

const gradesSchema = new mongoose.Schema(
  {
    student: {
      type: mongoose.Schema.ObjectId,
      ref: "User",
      required: [true, "Grade must be associated with a student"],
    },
    course: {
      type: mongoose.Schema.ObjectId,
      ref: "Courses",
      required: [true, "Grade must be associated with a course"],
    },
    instructor: {
      type: mongoose.Schema.ObjectId,
      ref: "User",
      required: [true, "Grade must be associated with an instructor"],
    },
    midterm: {
      type: Number,
      min: 0,
      max: 100,
      default: 0,
    },
    final: {
      type: Number,
      min: 0,
      max: 100,
      default: 0,
    },
    assignments: {
      type: Number,
      min: 0,
      max: 100,
      default: 0,
    },
    quizzes: {
      type: Number,
      min: 0,
      max: 100,
      default: 0,
    },
    totalGrade: {
      type: Number,
      min: 0,
      max: 100,
    },
    letterGrade: {
      type: String,
      enum: ["A", "A-", "B+", "B", "B-", "C+", "C", "C-", "D+", "D", "F"],
    },
  },
  { timestamps: true }
);

// Calculate total grade before saving
gradesSchema.pre("save", function (next) {
  // Example weighting: midterm 30%, final 40%, assignments 20%, quizzes 10%
  this.totalGrade =
    this.midterm * 0.3 +
    this.final * 0.4 +
    this.assignments * 0.2 +
    this.quizzes * 0.1;

  // Calculate letter grade
  if (this.totalGrade >= 95) this.letterGrade = "A";
  else if (this.totalGrade >= 87) this.letterGrade = "A-";
  else if (this.totalGrade >= 85) this.letterGrade = "B+";
  else if (this.totalGrade >= 75) this.letterGrade = "B";
  else if (this.totalGrade >= 70) this.letterGrade = "B-";
  else if (this.totalGrade >= 65) this.letterGrade = "C+";
  else if (this.totalGrade >= 60) this.letterGrade = "C";
  else if (this.totalGrade >= 55) this.letterGrade = "C-";
  else if (this.totalGrade >= 50) this.letterGrade = "D+";
  else if (this.totalGrade >= 45) this.letterGrade = "D";
  else this.letterGrade = "F";

  next();
});

// Compound index to ensure a student has only one grade record per course
gradesSchema.index({ student: 1, course: 1 }, { unique: true });

const Grades = mongoose.model("Grades", gradesSchema);

module.exports = Grades;
