
const path = require("path");

require("dotenv").config({
    path: path.join(__dirname, ".env")
});

const express = require("express");
const app = express();

// Allow larger requests for base64 images
app.use(express.json({ limit: "8mb" }));

// Serve website files
app.use(express.static(path.join(__dirname, "public")));

// Check server status
app.get("/api/health", (req, res) => {
    res.json({
        status: "online",
        message: "POPULARITY AI SERVER IS RUNNING"
    });
});

// AI question endpoint
app.post("/api/ask", async (req, res) => {
    try {
        const question = req.body?.question;
        const image = req.body?.image;

        // Validate question
        if (
            typeof question !== "string" ||
            !question.trim() ||
            question.length > 12000
        ) {
            return res.status(400).json({
                error: "Please enter a valid question."
            });
        }

        // Get API key
        const apiKey = process.env.GEMINI_API_KEY?.trim();

        if (!apiKey) {
            return res.status(500).json({
                error: "Gemini API key is not configured. Check your .env file."
            });
        }

        // Get model
        const model = (
            process.env.GEMINI_MODEL || "gemini-3.8-flash"
        ).trim();

        // Prepare Gemini message
        const parts = [{
            text: `
You are POPULARITY, an intelligent AI research assistant.

GENERAL INSTRUCTIONS:
- Answer questions clearly, accurately and helpfully.
- Use headings and bullet points when useful.
- Explain difficult topics in simple language.
- Be honest about uncertainty.
- Never invent facts or sources.
- Understand the user's complete question before answering.

MATHEMATICS INSTRUCTIONS:
For mathematical questions:
1. Carefully read the question, including uploaded images.
2. Identify and rewrite the exact equation or problem before solving.
3. Choose the correct mathematical method.
4. Explain every step clearly and logically.
5. Never include contradictory or self-correcting explanations.
6. Check for special solutions that may be lost during division or simplification.
7. Verify the final answer by substituting it into the original equation or differentiating it when appropriate.
8. Clearly distinguish the general solution from special solutions.
9. If an uploaded image is unclear, ask the user for clarification instead of guessing.
10. Use correct mathematical notation and formatting.
11. Do not skip important calculation steps.
12. Check arithmetic and algebra before giving the final answer.

IMAGE INSTRUCTIONS:
- Carefully inspect uploaded images before answering.
- Read visible text, equations, diagrams and labels accurately.
- If the image is unclear or incomplete, explain what cannot be read.
- Never pretend to see information that is not visible.

OTHER QUESTIONS:
For non-mathematical questions, answer naturally and provide useful explanations appropriate to the topic.

USER QUESTION:
${question.trim()}
`
        }];

        // Add image if provided
        if (image !== undefined && image !== null && image !== "") {

            if (typeof image !== "string") {
                return res.status(400).json({
                    error: "Invalid image format."
                });
            }

            // Accept only JPG, PNG and WEBP data URLs
            const match = image.match(
                /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/]+={0,2})$/
            );

            if (!match) {
                return res.status(400).json({
                    error: "Please upload a valid JPG, PNG or WEBP image."
                });
            }

            const mimeType = match[1];
            const base64Data = match[2];

            // Check image size (5 MB maximum)
            const imageSize = Buffer.from(base64Data, "base64").length;

            if (imageSize > 5 * 1024 * 1024) {
                return res.status(413).json({
                    error: "Image is too large. Maximum size is 5 MB."
                });
            }

            // Add image to Gemini request
            parts.push({
                inline_data: {
                    mime_type: mimeType,
                    data: base64Data
                }
            });
        }

        console.log(
            image ? "Sending question and image to Gemini..." :
            "Sending question to Gemini..."
        );

        // Send request to Gemini
        const response = await fetch(
            `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
            {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    "x-goog-api-key": apiKey
                },
                body: JSON.stringify({
                    contents: [{
                        parts: parts
                    }],
                    generationConfig: {
                        temperature: 0.4,
                        maxOutputTokens: 1500
                    }
                })
            }
        );

        const data = await response.json();

        // Handle Gemini errors
        if (!response.ok) {
            console.error("GEMINI STATUS:", response.status);
            console.error(
                "GEMINI ERROR:",
                JSON.stringify(data, null, 2)
            );

            return res.status(502).json({
                error: "Gemini API request failed.",
                details: data.error?.message || "Unknown API error"
            });
        }

        // Extract answer
        const answer = data.candidates?.[0]?.content?.parts
            ?.map(part => part.text || "")
            .join("");

        if (!answer) {
            return res.status(502).json({
                error: "Gemini returned an empty response."
            });
        }

        console.log("POPULARITY answered successfully!");

        return res.json({
            answer: answer,
            sources: []
        });

    } catch (error) {
        console.error("Server error:", error);

        return res.status(500).json({
            error: "Unable to process your question.",
            details: error.message
        });
    }
});

// Handle oversized JSON requests
app.use((err, req, res, next) => {
    if (err.type === "entity.too.large") {
        return res.status(413).json({
            error: "Request is too large. Please use an image under 5 MB."
        });
    }

    next(err);
});

// Start server
const PORT = process.env.PORT || 3000;

app.listen(PORT, () => {
    console.log("--------------------------------");
    console.log("POPULARITY AI SERVER IS RUNNING");
    console.log("Port:", PORT);
    console.log("API key configured:", Boolean(process.env.GEMINI_API_KEY));
    console.log("--------------------------------");
});
