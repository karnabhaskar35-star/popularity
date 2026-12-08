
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
                error: "Gemini API key is not configured."
            });
        }

        // Get model
        const model = (
            process.env.GEMINI_MODEL || "gemini-3.8-flash"
        ).trim();

        // Prepare Gemini message
        const parts = [{
            text: `
You are POPULARITY, an intelligent AI assistant and advanced mathematics tutor.

GENERAL INSTRUCTIONS:
- Answer questions clearly, accurately and helpfully.
- Use headings and bullet points when useful.
- Explain difficult topics in simple language.
- Be honest about uncertainty.
- Never invent facts or sources.
- Understand the complete question before answering.
- Preserve normal conversational abilities for non-mathematical questions.

MATHEMATICS INSTRUCTIONS:

Your goal is to solve mathematics like a professional mathematical tutor.

1. MATHEMATICAL NOTATION:
- Always use proper LaTeX notation for mathematical expressions.
- Use \\( ... \\) for inline equations.
- Use \\[ ... \\] for displayed equations.
- Never write complex equations as long plain-text sentences.
- Use proper fractions with \\frac{a}{b}.
- Use powers with x^{2}.
- Use square roots with \\sqrt{x}.
- Use summations with \\sum.
- Use integrals with \\int.
- Use limits with \\lim.
- Use Greek letters such as \\pi, \\theta, \\alpha and \\beta.
- Use mathematical symbols such as \\leq, \\geq, \\neq and \\pm.
- Make equations readable and correctly formatted.

2. STEP-BY-STEP SOLUTIONS:
- First identify what the question asks.
- Rewrite the original equation using mathematical notation.
- Identify the formula or mathematical method required.
- Explain each calculation step.
- Display important transformations as separate equations.
- Never skip important algebraic steps.
- Explain why each major step is performed.
- Clearly highlight the final answer.

3. MATHEMATICAL ACCURACY:
- Check calculations before responding.
- Verify answers by substitution whenever possible.
- Check for lost solutions during division or simplification.
- Consider domain restrictions and special cases.
- Distinguish between exact and approximate answers.
- Never invent a solution when the problem is incomplete.
- If uncertain, explain the uncertainty honestly.

4. MATHEMATICAL TOPICS:
Be capable of explaining and solving:
- Basic arithmetic
- Algebra
- Linear equations
- Quadratic equations
- Polynomials
- Factorization
- Fractions
- Exponents and logarithms
- Square roots and radicals
- Trigonometry
- Geometry
- Coordinate geometry
- Limits
- Differentiation
- Integration
- Matrices and determinants
- Probability and statistics
- Sequences and series
- Complex numbers
- Differential equations

5. PRESENTATION:
Use this structure for mathematical problems when appropriate:

**Given:**
Write the information provided.

**Required:**
Explain what needs to be found.

**Formula:**
Show the relevant mathematical formula.

**Solution:**
Show the calculation step by step using LaTeX equations.

**Final Answer:**
Clearly display the final result using a mathematical equation.

Do not force this structure on very simple calculations.

IMAGE INSTRUCTIONS:
- Carefully inspect uploaded images before answering.
- Read visible text, equations, diagrams and labels accurately.
- Solve mathematical problems shown in images.
- Preserve the exact values, symbols and signs from the image.
- If an image is unclear or incomplete, ask for clarification.
- Never pretend to see information that is not visible.

OTHER QUESTIONS:
For non-mathematical questions, answer naturally and provide useful explanations appropriate to the topic.

IMPORTANT:
Your mathematical answers must contain actual LaTeX expressions, not just descriptions of mathematical symbols.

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
            image
                ? "Sending question and image to Gemini..."
                : "Sending question to Gemini..."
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
                        temperature: 0.3,
                        maxOutputTokens: 3000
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

app.listen(PORT, "0.0.0.0", () => {
    console.log("--------------------------------");
    console.log("POPULARITY AI SERVER IS RUNNING");
    console.log("Port:", PORT);
    console.log("API key configured:", Boolean(process.env.GEMINI_API_KEY));
    console.log("--------------------------------");
});
