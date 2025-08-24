const fs = require("fs");
const path = require("path");
const axios = require("axios");
const pdf = require("pdf-parse");

// Cache for lecture content to avoid re-processing
const lectureContentCache = new Map();

// Rate limiting for chatbot
class ChatRateLimiter {
  constructor(maxRequests = 30, timeWindow = 60000) {
    this.maxRequests = maxRequests;
    this.timeWindow = timeWindow;
    this.requests = new Map();
  }

  async checkLimit(userId) {
    const now = Date.now();
    const userRequests = this.requests.get(userId) || [];

    // Remove old requests
    const validRequests = userRequests.filter(
      (time) => now - time < this.timeWindow
    );

    if (validRequests.length >= this.maxRequests) {
      const oldestRequest = Math.min(...validRequests);
      const waitTime = this.timeWindow - (now - oldestRequest);
      throw new Error(
        `Rate limit exceeded. Please wait ${Math.ceil(
          waitTime / 1000
        )} seconds.`
      );
    }

    validRequests.push(now);
    this.requests.set(userId, validRequests);
  }
}

const chatRateLimiter = new ChatRateLimiter(30, 60000); // 30 messages per minute

// Extract and cache lecture content
const getLectureContent = async (lecture) => {
  const cacheKey = `${lecture.lectureId}-${lecture.lectureNumber}`;

  if (lectureContentCache.has(cacheKey)) {
    return lectureContentCache.get(cacheKey);
  }

  try {
    const filename = lecture.pdfUrl.split("/").pop();
    const filePath = path.join(__dirname, "../uploads/lectures", filename);

    if (!fs.existsSync(filePath)) {
      console.log(
        `PDF file not found for lecture ${lecture.lectureNumber}: ${filename}`
      );
      return null;
    }

    const pdfBuffer = fs.readFileSync(filePath);
    const pdfData = await pdf(pdfBuffer);
    let extractedText = pdfData.text;

    if (!extractedText || extractedText.trim().length === 0) {
      console.log(
        `Could not extract text from lecture ${lecture.lectureNumber}`
      );
      return null;
    }

    // Truncate for chatbot context (keep more content than quiz generation)
    const maxTextLength = 20000;
    if (extractedText.length > maxTextLength) {
      extractedText =
        extractedText.substring(0, maxTextLength) +
        "\n\n[Content continues...]";
    }

    const content = {
      lectureNumber: lecture.lectureNumber,
      content: extractedText,
      extractedAt: new Date(),
    };

    // Cache the content for 1 hour
    lectureContentCache.set(cacheKey, content);
    setTimeout(() => lectureContentCache.delete(cacheKey), 3600000);

    return content;
  } catch (error) {
    console.error(
      `Error extracting content from lecture ${lecture.lectureNumber}:`,
      error
    );
    return null;
  }
};

//@desc    Chat with AI instructor about lectures
//@route   POST /api/v1/chatbot/chat
//@access  private
exports.chatWithInstructor = async (req, res) => {
  try {
    const { message, lectures, chatHistory = [] } = req.body;
    const userId = req.user?.id;

    if (!message || !message.trim()) {
      return res.status(400).json({
        success: false,
        message: "Message is required",
      });
    }

    if (!lectures || !Array.isArray(lectures) || lectures.length === 0) {
      return res.status(400).json({
        success: false,
        message: "At least one lecture is required for context",
      });
    }

    // Check rate limit
    try {
      await chatRateLimiter.checkLimit(userId);
    } catch (rateLimitError) {
      return res.status(429).json({
        success: false,
        message: rateLimitError.message,
        retryAfter: 60,
      });
    }

    // Extract content from all lectures
    const lectureContents = [];
    for (const lecture of lectures) {
      const content = await getLectureContent(lecture);
      if (content) {
        lectureContents.push(content);
      }
    }

    if (lectureContents.length === 0) {
      return res.status(400).json({
        success: false,
        message: "Could not access content from any of the selected lectures",
      });
    }

    // Prepare context for AI
    const lectureContext = lectureContents
      .map(
        (lc) => `=== LECTURE ${lc.lectureNumber} CONTENT ===\n${lc.content}\n`
      )
      .join("\n");

    // Prepare chat history for context
    const recentHistory = chatHistory
      .slice(-6)
      .map(
        (msg) =>
          `${msg.type === "user" ? "Student" : "Instructor"}: ${msg.content}`
      )
      .join("\n");

    // Create instructor prompt
    const instructorPrompt = `You are an expert AI instructor teaching from the provided lecture content. Your role is to:

1. Act as a knowledgeable, patient, and encouraging instructor
2. Answer questions based ONLY on the lecture content provided
3. Provide clear explanations with examples when possible
4. Help students understand complex concepts
5. Encourage critical thinking
6. If asked about something not in the lectures, politely redirect to the available content

LECTURE CONTENT:
${lectureContext}

RECENT CONVERSATION:
${recentHistory}

STUDENT QUESTION: ${message}

Please respond as an instructor would - be helpful, educational, and engaging. Use examples from the lecture content when explaining concepts. If the student asks about something not covered in the lectures, let them know and suggest related topics that are covered.`;

    // Call Gemini API
    const apiKey =
      process.env.GEMINI_API_KEY || "AIzaSyBRGcQZIsaILuiWLWZfInQ7yuqqhPdvwyI";

    const requestPayload = {
      contents: [{ parts: [{ text: instructorPrompt }] }],
      generationConfig: {
        temperature: 0.7, // More conversational
        topK: 40,
        topP: 0.9,
        maxOutputTokens: 1024,
      },
    };

    const apiUrl = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${apiKey}`;

    const response = await axios.post(apiUrl, requestPayload, {
      headers: { "Content-Type": "application/json" },
      timeout: 30000,
    });

    if (!response.data?.candidates?.[0]?.content?.parts?.[0]?.text) {
      return res.status(500).json({
        success: false,
        message: "Invalid response from AI service",
      });
    }

    const aiResponse = response.data.candidates[0].content.parts[0].text;

    // Clean up the response
    const cleanedResponse = aiResponse
      .replace(/\*\*(.*?)\*\*/g, "$1") // Remove markdown bold
      .replace(/\*(.*?)\*/g, "$1") // Remove markdown italic
      .trim();

    res.status(200).json({
      success: true,
      response: cleanedResponse,
      lecturesUsed: lectureContents.map((lc) => lc.lectureNumber),
      timestamp: new Date(),
    });
  } catch (error) {
    console.error("Chatbot error:", error);

    // Handle specific error cases
    if (error.response?.status === 429) {
      return res.status(429).json({
        success: false,
        message:
          "AI service rate limit exceeded. Please try again in a moment.",
        retryAfter: 60,
      });
    }

    if (error.response?.status === 403) {
      return res.status(403).json({
        success: false,
        message: "AI service access denied. Please check configuration.",
      });
    }

    res.status(500).json({
      success: false,
      message: "Error processing your question. Please try again.",
      error: error.message,
    });
  }
};

//@desc    Get chatbot status and available lectures
//@route   GET /api/v1/chatbot/status
//@access  private
exports.getChatbotStatus = async (req, res) => {
  try {
    res.status(200).json({
      success: true,
      data: {
        available: true,
        cacheSize: lectureContentCache.size,
        rateLimit: {
          maxRequests: 30,
          timeWindow: 60000,
        },
      },
    });
  } catch (error) {
    console.error("Chatbot status error:", error);
    res.status(500).json({
      success: false,
      message: "Error getting chatbot status",
    });
  }
};
