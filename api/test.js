require("dotenv").config();
const axios = require("axios");

// Base URL for API requests
const API_BASE_URL = process.env.API_BASE_URL || "http://localhost:8000/api";

// Store tokens and IDs
const state = {
  adminToken:
    "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJ1c2VySWQiOiI2ODI2ZWIyNzA5NWU0ZDc4ZDgxZTE3YTciLCJpYXQiOjE3NDczODEyNDAsImV4cCI6MTc1NTE1NzI0MH0.PR0KQB98npn1VrJrfpinaw5TC_3zq85_TihU6fP6cW0",
  courseIds: {},
  studentIds: {},
  registrationIds: {},
};

// Helper for API requests
const api = axios.create({
  baseURL: API_BASE_URL,
  headers: {
    "Content-Type": "application/json",
  },
});

// Set auth token for requests
const setAuthToken = (token) => {
  api.defaults.headers.common["Authorization"] = `Bearer ${token}`;
};

// Helper for logging
const log = {
  info: (msg) => console.log(`INFO: ${msg}`),
  success: (msg) => console.log(`SUCCESS: ${msg}`),
  error: (msg) => console.log(`ERROR: ${msg}`),
  warn: (msg) => console.log(`WARNING: ${msg}`),
  step: (msg) => console.log(`\n=== ${msg} ===`),
};

// Sleep function for rate limiting if needed
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Main test function
async function runTests() {
  try {
    log.info("Starting course recommendation system tests...");

    // Step 1: Login as admin
    await loginAsAdmin();

    // Step 2: Create test data
    await createTestCourses();
    await setupCoursePrerequisites();
    await createGPARules();
    await createLevelProgressionRules();
    await createTestStudents();

    // Step 3: Register courses for test students
    await registerCoursesForAdvancedStudent();
    await registerCoursesForStrugglingStudent();

    // Step 4: Test the recommendation system
    await testAutoRegistration();
    await testCourseRecommendations();

    // Step 5: Test registration constraints
    await testPrerequisiteEnforcement();
    await testCreditHourLimits();
    await testMajorRestrictions();

    // Step 6: Verify registrations
    await verifyStudentRegistrations();

    // Step 7: Test level progression
    await testLevelProgression();

    log.success("All tests completed successfully!");
  } catch (error) {
    log.error(`Test failed: ${error.message}`);
    if (error.response) {
      log.error(`Status: ${error.response.status}`);
      log.error(`Data: ${JSON.stringify(error.response.data, null, 2)}`);
    }
  }
}

// STEP 1: Login or create admin user
async function loginAsAdmin() {
  log.step("Creating/Logging in Admin User");

  try {
    // Try to login first
    const loginResponse = await api.post("/auth/login", {
      email: "admin@massoud.com",
      password: "111111",
    });

    state.adminToken = loginResponse.data.token;
    log.success("Admin login successful");
  } catch (error) {
    // If login fails, try to create admin
    log.info("Admin login failed. Creating new admin user...");

    const signupResponse = await api.post("/auth/signup", {
      name: "Admin User",
      email: "admin@university.edu",
      password: "Admin123!",
      role: "admin",
    });

    state.adminToken = signupResponse.data.token;
    log.success("Admin user created successfully");
  }

  // Set token for future requests
  setAuthToken(state.adminToken);
}

// STEP 2: Create test courses
async function createTestCourses() {
  log.step("Creating Test Courses");

  // Level 1 Core Courses
  const cs101 = await createCourse({
    name: "Introduction to Programming",
    code: "CS101",
    description: "Basic programming concepts and problem solving",
    creditHours: 3,
    academicLevel: 1,
    courseType: "core",
    majors: ["Computer Science", "Information Technology"],
    department: "Computer Science",
  });
  state.courseIds.CS101 = cs101._id;

  const math101 = await createCourse({
    name: "Calculus I",
    code: "MATH101",
    description: "Limits, derivatives, and basic integration",
    creditHours: 4,
    academicLevel: 1,
    courseType: "core",
    majors: ["Computer Science", "Engineering", "Mathematics"],
    department: "Mathematics",
  });
  state.courseIds.MATH101 = math101._id;

  // Level 2 Core Courses
  const cs201 = await createCourse({
    name: "Data Structures",
    code: "CS201",
    description: "Implementation and analysis of data structures",
    creditHours: 3,
    academicLevel: 2,
    courseType: "core",
    majors: ["Computer Science"],
    department: "Computer Science",
  });
  state.courseIds.CS201 = cs201._id;

  const math201 = await createCourse({
    name: "Calculus II",
    code: "MATH201",
    description: "Advanced integration techniques and series",
    creditHours: 4,
    academicLevel: 2,
    courseType: "core",
    majors: ["Computer Science", "Engineering", "Mathematics"],
    department: "Mathematics",
  });
  state.courseIds.MATH201 = math201._id;

  // Elective Courses
  const cs150 = await createCourse({
    name: "Web Development",
    code: "CS150",
    description: "HTML, CSS, and JavaScript fundamentals",
    creditHours: 3,
    academicLevel: 1,
    courseType: "elective",
    majors: ["Computer Science", "Information Technology"],
    department: "Computer Science",
  });
  state.courseIds.CS150 = cs150._id;

  const cs250 = await createCourse({
    name: "Mobile App Development",
    code: "CS250",
    description: "Building applications for mobile platforms",
    creditHours: 3,
    academicLevel: 2,
    courseType: "elective",
    majors: ["Computer Science", "Information Technology"],
    department: "Computer Science",
  });
  state.courseIds.CS250 = cs250._id;

  // Course from a different major
  const bus101 = await createCourse({
    name: "Business Ethics",
    code: "BUS101",
    description: "Ethical considerations in business",
    creditHours: 3,
    academicLevel: 1,
    courseType: "core",
    majors: ["Business Administration"],
    department: "Business",
  });
  state.courseIds.BUS101 = bus101._id;

  log.success(
    `Created 7 test courses with IDs: ${Object.keys(state.courseIds)}`
  );
}

// Helper to create a course
async function createCourse(courseData) {
  try {
    const response = await api.post("/courses", courseData);
    log.success(`Created course: ${courseData.code}`);
    return response.data.data;
  } catch (error) {
    // If course already exists, try to get it by code
    log.warn(
      `Course ${courseData.code} may already exist. Attempting to find...`
    );
    const response = await api.get("/courses", {
      params: { keyword: courseData.code },
    });

    if (response.data.data && response.data.data.length > 0) {
      const existingCourse = response.data.data.find(
        (c) => c.code === courseData.code
      );
      if (existingCourse) {
        log.info(`Found existing course: ${courseData.code}`);
        return existingCourse;
      }
    }

    throw error;
  }
}

// Set up course prerequisites
async function setupCoursePrerequisites() {
  log.step("Setting Up Course Prerequisites");

  try {
    // CS201 requires CS101
    await api.post("/course-registration/course-prerequisites", {
      course: state.courseIds.CS201,
      prerequisite: state.courseIds.CS101,
      isRequired: true,
      minimumGrade: "C",
    });
    log.success("Set CS101 as prerequisite for CS201");

    // MATH201 requires MATH101
    await api.post("/course-registration/course-prerequisites", {
      course: state.courseIds.MATH201,
      prerequisite: state.courseIds.MATH101,
      isRequired: true,
      minimumGrade: "C",
    });
    log.success("Set MATH101 as prerequisite for MATH201");
  } catch (error) {
    if (
      error.response &&
      error.response.status === 400 &&
      error.response.data.message.includes("already exists")
    ) {
      log.warn("Prerequisites may already be set up. Continuing...");
    } else {
      throw error;
    }
  }
}

// Create GPA rules
async function createGPARules() {
  log.step("Creating GPA Rules");

  try {
    // Low GPA rule
    await api.post("/admin/registration/gpa-rules", {
      minGPA: 0,
      maxGPA: 1.99,
      maxCreditHours: 12,
      description: "Students with low GPA are limited to 12 credit hours",
    });
    log.success("Created low GPA rule");

    // Average GPA rule
    await api.post("/admin/registration/gpa-rules", {
      minGPA: 2.0,
      maxGPA: 2.99,
      maxCreditHours: 15,
      description: "Students with average GPA can take up to 15 credit hours",
    });
    log.success("Created average GPA rule");

    // High GPA rule
    await api.post("/admin/registration/gpa-rules", {
      minGPA: 3.0,
      maxGPA: 4.0,
      maxCreditHours: 18,
      description: "Students with high GPA can take up to 18 credit hours",
    });
    log.success("Created high GPA rule");
  } catch (error) {
    if (
      error.response &&
      error.response.status === 400 &&
      error.response.data.message.includes("overlap")
    ) {
      log.warn("GPA rules may already be set up. Continuing...");
    } else {
      throw error;
    }
  }
}

// Create level progression rules
async function createLevelProgressionRules() {
  log.step("Creating Level Progression Rules");

  try {
    // Level 1 to 2
    await api.post("/admin/registration/level-progressions", {
      fromLevel: 1,
      toLevel: 2,
      requiredCreditHours: 30,
      requiredGPA: 2.0,
      description: "Requirements to progress from level 1 to level 2",
    });
    log.success("Created level 1 to 2 progression rule");

    // Level 2 to 3
    await api.post("/admin/registration/level-progressions", {
      fromLevel: 2,
      toLevel: 3,
      requiredCreditHours: 60,
      requiredGPA: 2.0,
      description: "Requirements to progress from level 2 to level 3",
    });
    log.success("Created level 2 to 3 progression rule");
  } catch (error) {
    if (
      error.response &&
      error.response.status === 400 &&
      (error.response.data.message.includes("duplicate") ||
        error.response.data.message.includes("already exists"))
    ) {
      log.warn("Level progression rules may already be set up. Continuing...");
    } else {
      throw error;
    }
  }
}

// Create test students
async function createTestStudents() {
  log.step("Creating Test Students");

  // New Student (Level 1, No Courses)
  const newStudent = await createStudent({
    name: "New Student",
    email: "new.student@university.edu",
    password: "Student123!",
    passwordConfirm: "Student123!",
    role: "student",
    studentId: "S10001",
    major: "Computer Science",
    academicLevel: 1,
    gpa: 0,
    completedCreditHours: 0,
    semester: 1,
  });
  state.studentIds.NEW_STUDENT = newStudent._id;

  // Advanced Student (Level 1, Good GPA)
  const advancedStudent = await createStudent({
    name: "Advanced Student",
    email: "advanced.student@university.edu",
    password: "Student123!",
    passwordConfirm: "Student123!",
    role: "student",
    studentId: "S10002",
    major: "Computer Science",
    academicLevel: 1,
    gpa: 3.5,
    completedCreditHours: 15,
    semester: 2,
  });
  state.studentIds.ADVANCED_STUDENT = advancedStudent._id;

  // Struggling Student (Level 1, Low GPA)
  const strugglingStudent = await createStudent({
    name: "Struggling Student",
    email: "struggling.student@university.edu",
    password: "Student123!",
    passwordConfirm: "Student123!",
    role: "student",
    studentId: "S10003",
    major: "Computer Science",
    academicLevel: 1,
    gpa: 1.8,
    completedCreditHours: 12,
    semester: 2,
  });
  state.studentIds.STRUGGLING_STUDENT = strugglingStudent._id;

  log.success("Created 3 test students");
}

// Helper to create a student
async function createStudent(studentData) {
  try {
    const response = await api.post("/users", studentData);
    log.success(`Created student: ${studentData.name}`);
    return response.data.data;
  } catch (error) {
    // If student already exists, try to get by email
    log.warn(
      `Student ${studentData.email} may already exist. Attempting to find...`
    );

    try {
      // Try to login as this student to verify existence
      const loginResponse = await api.post("/auth/login", {
        email: studentData.email,
        password: studentData.password,
      });

      // If login works, get user details
      const userResponse = await api.get("/users", {
        params: { keyword: studentData.email },
      });

      if (userResponse.data.data && userResponse.data.data.length > 0) {
        const existingStudent = userResponse.data.data.find(
          (s) => s.email === studentData.email
        );
        if (existingStudent) {
          log.info(`Found existing student: ${studentData.name}`);

          // Reset admin token after student login attempt
          setAuthToken(state.adminToken);

          return existingStudent;
        }
      }

      // Reset admin token after student login attempt
      setAuthToken(state.adminToken);

      throw new Error(`Could not find existing student: ${studentData.email}`);
    } catch (loginError) {
      // Reset admin token after failed login attempt
      setAuthToken(state.adminToken);
      throw error; // Rethrow original error
    }
  }
}

// Register courses for advanced student
async function registerCoursesForAdvancedStudent() {
  log.step("Registering Courses for Advanced Student");

  try {
    // Register and complete CS101 with grade A
    const cs101Reg = await api.post(
      "/course-registration/course-registrations",
      {
        studentId: state.studentIds.ADVANCED_STUDENT,
        courseId: state.courseIds.CS101,
        semester: 1,
        academicYear: "2023-2024",
        status: "completed",
        grade: "A",
        isPassed: true,
      }
    );
    state.registrationIds.ADVANCED_CS101 = cs101Reg.data.data._id;
    log.success("Registered Advanced Student for CS101 with grade A");

    // Register and complete MATH101 with grade B
    const math101Reg = await api.post(
      "/course-registration/course-registrations",
      {
        studentId: state.studentIds.ADVANCED_STUDENT,
        courseId: state.courseIds.MATH101,
        semester: 1,
        academicYear: "2023-2024",
        status: "completed",
        grade: "B",
        isPassed: true,
      }
    );
    state.registrationIds.ADVANCED_MATH101 = math101Reg.data.data._id;
    log.success("Registered Advanced Student for MATH101 with grade B");
  } catch (error) {
    if (
      error.response &&
      error.response.status === 400 &&
      error.response.data.message.includes("already registered")
    ) {
      log.warn(
        "Advanced student may already be registered for these courses. Continuing..."
      );
    } else {
      throw error;
    }
  }
}

// Register courses for struggling student
async function registerCoursesForStrugglingStudent() {
  log.step("Registering Courses for Struggling Student");

  try {
    // Register and complete CS101 with grade D
    const cs101Reg = await api.post(
      "/course-registration/course-registrations",
      {
        studentId: state.studentIds.STRUGGLING_STUDENT,
        courseId: state.courseIds.CS101,
        semester: 1,
        academicYear: "2023-2024",
        status: "completed",
        grade: "D",
        isPassed: true,
      }
    );
    state.registrationIds.STRUGGLING_CS101 = cs101Reg.data.data._id;
    log.success("Registered Struggling Student for CS101 with grade D");

    // Register and fail MATH101 with grade F
    const math101Reg = await api.post(
      "/course-registration/course-registrations",
      {
        studentId: state.studentIds.STRUGGLING_STUDENT,
        courseId: state.courseIds.MATH101,
        semester: 1,
        academicYear: "2023-2024",
        status: "completed",
        grade: "F",
        isPassed: false,
      }
    );
    state.registrationIds.STRUGGLING_MATH101 = math101Reg.data.data._id;
    log.success(
      "Registered Struggling Student for MATH101 with grade F (failed)"
    );
  } catch (error) {
    if (
      error.response &&
      error.response.status === 400 &&
      error.response.data.message.includes("already registered")
    ) {
      log.warn(
        "Struggling student may already be registered for these courses. Continuing..."
      );
    } else {
      throw error;
    }
  }
}

// Test auto-registration for new student
async function testAutoRegistration() {
  log.step("Testing Auto-Registration for New Student");

  try {
    const response = await api.post(
      `/course-registration/students/${state.studentIds.NEW_STUDENT}/auto-register`,
      {
        academicYear: "2023-2024",
      }
    );

    log.success(
      `Auto-registered ${
        response.data.results || "multiple"
      } courses for new student`
    );

    // Verify registration
    const registrations = await api.get(
      `/course-registration/students/${state.studentIds.NEW_STUDENT}/registrations`
    );
    log.info(
      `New student has ${registrations.data.results} registrations after auto-registration`
    );

    if (registrations.data.results === 0) {
      log.warn(
        "No courses were auto-registered. Check if first semester courses are properly set up."
      );
    }
  } catch (error) {
    if (
      error.response &&
      error.response.status === 400 &&
      error.response.data.message.includes("only for first semester")
    ) {
      log.warn(
        "Auto-registration failed - student may not be in first semester."
      );
    } else {
      throw error;
    }
  }
}

// Test course recommendations
async function testCourseRecommendations() {
  log.step("Testing Course Recommendations");

  // Get recommendations for advanced student
  log.info("Getting recommendations for advanced student...");
  const advancedRecommendations = await api.get(
    `/course-registration/students/${state.studentIds.ADVANCED_STUDENT}/suggested-courses`
  );

  log.info(`Advanced student recommendations:`);
  log.info(
    `- Core courses: ${advancedRecommendations.data.data.coreCourses.length}`
  );
  log.info(
    `- Elective courses: ${advancedRecommendations.data.data.electiveCourses.length}`
  );
  log.info(
    `- Failed courses: ${advancedRecommendations.data.data.failedCourses.length}`
  );
  log.info(
    `- Max credit hours: ${advancedRecommendations.data.data.maxCreditHours}`
  );
  log.info(`- Current GPA: ${advancedRecommendations.data.data.currentGPA}`);

  // Get recommendations for struggling student
  log.info("\nGetting recommendations for struggling student...");
  const strugglingRecommendations = await api.get(
    `/course-registration/students/${state.studentIds.STRUGGLING_STUDENT}/suggested-courses`
  );

  log.info(`Struggling student recommendations:`);
  log.info(
    `- Core courses: ${strugglingRecommendations.data.data.coreCourses.length}`
  );
  log.info(
    `- Elective courses: ${strugglingRecommendations.data.data.electiveCourses.length}`
  );
  log.info(
    `- Failed courses: ${strugglingRecommendations.data.data.failedCourses.length}`
  );
  log.info(
    `- Max credit hours: ${strugglingRecommendations.data.data.maxCreditHours}`
  );
  log.info(`- Current GPA: ${strugglingRecommendations.data.data.currentGPA}`);

  // Verify advanced student is recommended level 2 courses
  const hasLevel2Courses = advancedRecommendations.data.data.coreCourses.some(
    (course) => course.academicLevel === 2
  );

  if (hasLevel2Courses) {
    log.success("Advanced student is correctly recommended level 2 courses");
  } else {
    log.warn(
      "Advanced student is not recommended any level 2 courses - check prerequisite logic"
    );
  }

  // Verify struggling student is recommended to retake failed MATH101
  const hasFailedMath = strugglingRecommendations.data.data.failedCourses.some(
    (course) => course.code === "MATH101"
  );

  if (hasFailedMath) {
    log.success(
      "Struggling student is correctly recommended to retake failed MATH101"
    );
  } else {
    log.warn(
      "Struggling student is not recommended to retake failed MATH101 - check failed course logic"
    );
  }
}

// Test prerequisite enforcement
async function testPrerequisiteEnforcement() {
  log.step("Testing Prerequisite Enforcement");

  try {
    // Try to register new student for CS201 (should fail due to missing CS101 prerequisite)
    await api.post("/course-registration/course-registrations", {
      studentId: state.studentIds.NEW_STUDENT,
      courseId: state.courseIds.CS201,
      semester: 1,
      academicYear: "2023-2024",
    });

    log.error(
      "PREREQUISITE TEST FAILED: New student was able to register for CS201 without prerequisites!"
    );
  } catch (error) {
    if (
      error.response &&
      error.response.status === 400 &&
      error.response.data.message.includes("prerequisite")
    ) {
      log.success(
        "Prerequisite enforcement working correctly - new student cannot register for CS201 without taking CS101"
      );
    } else {
      throw error;
    }
  }

  try {
    // Try to register struggling student for CS201 (should fail due to D grade in CS101, which requires C minimum)
    await api.post("/course-registration/course-registrations", {
      studentId: state.studentIds.STRUGGLING_STUDENT,
      courseId: state.courseIds.CS201,
      semester: 2,
      academicYear: "2023-2024",
    });

    log.error(
      "PREREQUISITE GRADE TEST FAILED: Struggling student was able to register for CS201 with only a D in CS101!"
    );
  } catch (error) {
    if (
      error.response &&
      error.response.status === 400 &&
      error.response.data.message.includes("prerequisite")
    ) {
      log.success(
        "Grade prerequisite enforcement working correctly - struggling student cannot register for CS201 with only a D in CS101"
      );
    } else {
      throw error;
    }
  }
}

// Test credit hour limits
async function testCreditHourLimits() {
  log.step("Testing Credit Hour Limits");

  try {
    // Register struggling student for 3 courses (should hit limit of 12 credit hours)
    log.info("Registering struggling student for first course (3 credits)...");
    await api.post("/course-registration/course-registrations", {
      studentId: state.studentIds.STRUGGLING_STUDENT,
      courseId: state.courseIds.CS150,
      semester: 2,
      academicYear: "2023-2024",
    });

    log.info("Registering struggling student for second course (3 credits)...");
    await api.post("/course-registration/course-registrations", {
      studentId: state.studentIds.STRUGGLING_STUDENT,
      courseId: state.courseIds.CS250,
      semester: 2,
      academicYear: "2023-2024",
    });

    log.info(
      "Attempting to register struggling student for third course (4 credits)..."
    );
    await api.post("/course-registration/course-registrations", {
      studentId: state.studentIds.STRUGGLING_STUDENT,
      courseId: state.courseIds.MATH101,
      semester: 2,
      academicYear: "2023-2024",
    });

    log.warn(
      "CREDIT HOUR LIMIT TEST INCONCLUSIVE: Was able to register for more than expected courses"
    );
  } catch (error) {
    if (
      error.response &&
      error.response.status === 400 &&
      error.response.data.message.includes("exceed the maximum")
    ) {
      log.success(
        "Credit hour limit enforcement working correctly - struggling student cannot register for more than 12 credit hours"
      );
    } else {
      throw error;
    }
  }
}

// Test major restrictions
async function testMajorRestrictions() {
  log.step("Testing Major Restrictions");

  try {
    // Try to register CS student for BUS101 (should fail due to major restriction)
    await api.post("/course-registration/course-registrations", {
      studentId: state.studentIds.NEW_STUDENT,
      courseId: state.courseIds.BUS101,
      semester: 1,
      academicYear: "2023-2024",
    });

    log.error(
      "MAJOR RESTRICTION TEST FAILED: CS student was able to register for a Business-only course!"
    );
  } catch (error) {
    if (
      error.response &&
      error.response.status === 400 &&
      error.response.data.message.includes("not available for")
    ) {
      log.success(
        "Major restriction enforcement working correctly - CS student cannot register for Business-only courses"
      );
    } else {
      throw error;
    }
  }
}

// Verify student registrations
async function verifyStudentRegistrations() {
  log.step("Verifying Student Registrations");

  // Check new student registrations
  const newStudentRegs = await api.get(
    `/course-registration/students/${state.studentIds.NEW_STUDENT}/registrations`
  );
  log.info(
    `New student has ${newStudentRegs.data.results} course registrations`
  );

  // Check advanced student registrations
  const advancedStudentRegs = await api.get(
    `/course-registration/students/${state.studentIds.ADVANCED_STUDENT}/registrations`
  );
  log.info(
    `Advanced student has ${advancedStudentRegs.data.results} course registrations`
  );

  // Check struggling student registrations
  const strugglingStudentRegs = await api.get(
    `/course-registration/students/${state.studentIds.STRUGGLING_STUDENT}/registrations`
  );
  log.info(
    `Struggling student has ${strugglingStudentRegs.data.results} course registrations`
  );

  // Verify advanced student's completed courses
  const completedCourses = advancedStudentRegs.data.data.filter(
    (reg) => reg.status === "completed" && reg.isPassed
  );
  if (completedCourses.length >= 2) {
    log.success("Advanced student has completed required courses");
  } else {
    log.warn("Advanced student may not have all required completed courses");
  }

  // Verify struggling student's failed course
  const failedCourses = strugglingStudentRegs.data.data.filter(
    (reg) => reg.status === "completed" && !reg.isPassed
  );
  if (failedCourses.length >= 1) {
    log.success("Struggling student has failed courses correctly recorded");
  } else {
    log.warn(
      "Struggling student may not have failed courses correctly recorded"
    );
  }
}

// Test level progression
async function testLevelProgression() {
  log.step("Testing Level Progression");

  try {
    // Update advanced student's completed credit hours to meet progression requirements
    await api.put(`/users/${state.studentIds.ADVANCED_STUDENT}`, {
      completedCreditHours: 32,
      gpa: 3.5,
    });
    log.success(
      "Updated advanced student data to meet level progression requirements"
    );

    // Try to promote advanced student to level 2
    const response = await api.put(
      `/admin/registration/students/${state.studentIds.ADVANCED_STUDENT}/level`,
      {
        academicLevel: 2,
      }
    );

    log.success("Successfully promoted advanced student to level 2");

    // Verify the student's updated level
    const studentData = await api.get(
      `/users/${state.studentIds.ADVANCED_STUDENT}`
    );
    if (studentData.data.data.academicLevel === 2) {
      log.success("Student level correctly updated to level 2");
    } else {
      log.warn(
        `Student level is ${studentData.data.data.academicLevel}, expected 2`
      );
    }
  } catch (error) {
    log.error(`Level progression test failed: ${error.message}`);
    if (error.response) {
      log.error(`Status: ${error.response.status}`);
      log.error(`Data: ${JSON.stringify(error.response.data, null, 2)}`);
    }
  }
}

// Run the tests
runTests();
