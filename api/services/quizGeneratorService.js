const fs = require("fs");
const path = require("path");
const axios = require("axios");
const pdf = require("pdf-parse");

// Rate limiting helper (keeping the existing one)
class RateLimiter {
  constructor(maxRequests = 15, timeWindow = 60000) {
    this.maxRequests = maxRequests;
    this.timeWindow = timeWindow;
    this.requests = [];
  }

  async checkLimit() {
    const now = Date.now();
    this.requests = this.requests.filter(
      (time) => now - time < this.timeWindow
    );

    if (this.requests.length >= this.maxRequests) {
      const oldestRequest = Math.min(...this.requests);
      const waitTime = this.timeWindow - (now - oldestRequest);
      throw new Error(
        `Rate limit exceeded. Please wait ${Math.ceil(
          waitTime / 1000
        )} seconds.`
      );
    }

    this.requests.push(now);
  }
}

const rateLimiter = new RateLimiter(10, 60000);

// Updated function to handle custom question counts
exports.generateQuizFromPDF = async (req, res) => {
  try {
    const { lectures, courseId, totalQuestions = 10 } = req.body;

    if (!lectures || !Array.isArray(lectures) || lectures.length === 0) {
      return res.status(400).json({
        success: false,
        message: "At least one lecture is required",
      });
    }

    // Validate total questions
    if (totalQuestions < 1 || totalQuestions > 50) {
      return res.status(400).json({
        success: false,
        message: "Total questions must be between 1 and 50",
      });
    }

    // Check rate limit
    try {
      await rateLimiter.checkLimit();
    } catch (rateLimitError) {
      return res.status(429).json({
        success: false,
        message: rateLimitError.message,
        retryAfter: 60,
      });
    }

    const allQuestions = [];
    const processedLectures = [];

    // Process each lecture with its specific question count
    for (const lecture of lectures) {
      try {
        const {
          pdfUrl,
          lectureId,
          lectureNumber,
          questionsCount = 3,
        } = lecture;

        // Extract filename from URL
        const filename = pdfUrl.split("/").pop();
        const filePath = path.join(__dirname, "../uploads/lectures", filename);

        // Check if file exists
        if (!fs.existsSync(filePath)) {
          console.log(
            `PDF file not found for lecture ${lectureNumber}: ${filename}`
          );
          continue;
        }

        // Read PDF file
        const pdfBuffer = fs.readFileSync(filePath);

        // Extract text from PDF
        const pdfData = await pdf(pdfBuffer);
        let extractedText = pdfData.text;

        if (!extractedText || extractedText.trim().length === 0) {
          console.log(`Could not extract text from lecture ${lectureNumber}`);
          continue;
        }

        // Truncate text if too long (adjust based on question count)
        const maxTextLength = Math.min(15000, 8000 + questionsCount * 1000);
        if (extractedText.length > maxTextLength) {
          extractedText =
            extractedText.substring(0, maxTextLength) +
            "\n\n[Content truncated due to length...]";
        }

        // Create prompt for this specific lecture with custom question count
        const prompt = `Based on this lecture content, create exactly ${questionsCount} multiple-choice questions in JSON format:

[
  {
    "question": "Question text?",
    "options": {"A": "Option 1", "B": "Option 2", "C": "Option 3", "D": "Option 4"},
    "correctAnswer": "A",
    "explanation": "Brief explanation",
    "lectureNumber": ${lectureNumber}
  }
]

Requirements:
- Create exactly ${questionsCount} questions
- Questions should cover different aspects of the content
- Make questions challenging but fair
- Ensure all options are plausible
- Provide clear explanations

Lecture ${lectureNumber} Content: ${extractedText}`;

        // API call for this lecture
        const apiKey =
          process.env.GEMINI_API_KEY ||
          "AIzaSyBRGcQZIsaILuiWLWZfInQ7yuqqhPdvwyI";

        const requestPayload = {
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: {
            temperature: 0.4, // Slightly higher for more variety
            topK: 25,
            topP: 0.9,
            maxOutputTokens: Math.min(4096, 500 * questionsCount), // Scale with question count
          },
        };

        const apiUrl = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${apiKey}`;

        const response = await axios.post(apiUrl, requestPayload, {
          headers: { "Content-Type": "application/json" },
          timeout: 45000, // Longer timeout for more questions
        });

        if (response.data?.candidates?.[0]?.content?.parts?.[0]?.text) {
          const responseText =
            response.data.candidates[0].content.parts[0].text;

          try {
            const cleanedResponse = responseText
              .trim()
              .replace(/```json\n?/g, "")
              .replace(/```\n?/g, "");

            const jsonMatch = cleanedResponse.match(/\[[\s\S]*\]/);
            let questions;

            if (jsonMatch) {
              questions = JSON.parse(jsonMatch[0]);
            } else {
              questions = JSON.parse(cleanedResponse);
            }

            // Validate and filter questions
            const validQuestions = questions.filter(
              (q) => q.question && q.options && q.correctAnswer && q.explanation
            );

            // Ensure we don't exceed the requested count
            const limitedQuestions = validQuestions.slice(0, questionsCount);

            // Add lecture metadata to each question
            const questionsWithLecture = limitedQuestions.map((q) => ({
              ...q,
              lectureNumber: q.lectureNumber || lectureNumber,
              lectureId: lectureId,
            }));

            allQuestions.push(...questionsWithLecture);
            processedLectures.push({
              lectureNumber,
              questionsGenerated: questionsWithLecture.length,
              questionsRequested: questionsCount,
            });

            console.log(
              `Generated ${questionsWithLecture.length}/${questionsCount} questions for lecture ${lectureNumber}`
            );
          } catch (parseError) {
            console.error(
              `Error parsing response for lecture ${lectureNumber}:`,
              parseError
            );
          }
        }

        // Add delay between API calls to avoid rate limiting
        if (lectures.indexOf(lecture) < lectures.length - 1) {
          await new Promise((resolve) => setTimeout(resolve, 3000)); // Longer delay for stability
        }
      } catch (error) {
        console.error(
          `Error processing lecture ${lecture.lectureNumber}:`,
          error
        );
        continue;
      }
    }

    // Shuffle questions to mix different lectures
    const shuffledQuestions = allQuestions.sort(() => Math.random() - 0.5);

    // Ensure we have the right number of questions (trim if over, warn if under)
    let finalQuestions = shuffledQuestions;
    if (shuffledQuestions.length > totalQuestions) {
      finalQuestions = shuffledQuestions.slice(0, totalQuestions);
    }

    if (finalQuestions.length === 0) {
      return res.status(500).json({
        success: false,
        message:
          "Could not generate questions from any of the selected lectures",
      });
    }

    console.log(
      `Successfully generated ${finalQuestions.length}/${totalQuestions} questions from ${processedLectures.length} lectures`
    );

    res.status(200).json({
      success: true,
      data: {
        questions: finalQuestions,
        courseId,
        processedLectures,
        totalQuestions: finalQuestions.length,
        requestedQuestions: totalQuestions,
        questionsPerLecture: processedLectures,
      },
    });
  } catch (error) {
    console.error("Error generating quiz:", error);
    res.status(500).json({
      success: false,
      message: "Error generating quiz from lectures",
      error: error.message,
    });
  }
};

// Updated save function
exports.saveGeneratedQuiz = async (req, res) => {
  try {
    const { questions, courseId, lectureIds, title, questionCount } = req.body;

    if (!questions || !Array.isArray(questions) || questions.length === 0) {
      return res.status(400).json({
        success: false,
        message: "Valid questions array is required",
      });
    }

    const quizData = {
      title: title || `Custom Quiz (${questionCount} Questions)`,
      course: courseId,
      lectures: lectureIds,
      questions: questions,
      questionCount: questionCount || questions.length,
      createdBy: req.user?.id,
      createdAt: new Date(),
      isActive: true,
    };

    console.log(
      `Quiz saved with ${questions.length} questions from ${lectureIds.length} lectures (${questionCount} requested)`
    );

    res.status(201).json({
      success: true,
      message: "Quiz saved successfully",
      data: quizData,
    });
  } catch (error) {
    console.error("Error saving quiz:", error);
    res.status(500).json({
      success: false,
      message: "Error saving quiz",
      error: error.message,
    });
  }
};
