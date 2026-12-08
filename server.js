
const path = require("path");

require("dotenv").config({
    path: path.join(__dirname, ".env")
});

const express = require("express");
const app = express();

// Allow text, image and audio requests
app.use(express.json({ limit: "16mb" }));

// Serve website files
app.use(express.static(path.join(__dirname, "public")));

// Check server status
app.get("/api/health", (req, res) => {
    res.json({
        status: "online",
        message: "POPULARITY AI SERVER IS RUNNING",
        imageGeneration: Boolean(
            process.env.CLOUDFLARE_ACCOUNT_ID &&
            process.env.CLOUDFLARE_API_TOKEN
        )
    });
});

// ========================================
// GEMINI AI QUESTION ENDPOINT
// ========================================

app.post("/api/ask", async (req, res) => {
    try {
        const question = typeof req.body?.question === "string"
            ? req.body.question.trim()
            : "";

        const image = req.body?.image;
        const audio = req.body?.audio;

        // At least one input is required
        if (!question && !image && !audio) {
            return res.status(400).json({
                error: "Please enter a question, upload an image or record audio."
            });
        }

        if (question.length > 12000) {
            return res.status(400).json({
                error: "Your question is too long."
            });
        }

        // Gemini API key
        const apiKey = process.env.GEMINI_API_KEY?.trim();

        if (!apiKey) {
            return res.status(500).json({
                error: "Gemini API key is not configured."
            });
        }

        // Gemini model
        const model = (
            process.env.GEMINI_MODEL || "gemini-3.8-flash"
        ).trim();

        // Gemini instructions
        const parts = [{
            text: `
You are POPULARITY, an intelligent AI assistant and research assistant.

GENERAL INSTRUCTIONS:
- Answer questions clearly, accurately and helpfully.
- Use headings and bullet points when useful.
- Explain difficult topics in simple language.
- Be honest about uncertainty.
- Never invent facts or sources.
- Understand the complete user request before answering.

MATHEMATICS:
- Solve mathematical problems carefully and accurately.
- Show important steps and explain the method.
- Verify answers whenever possible.
- Use LaTeX notation for mathematical expressions.
- Use \\( ... \\) for inline equations.
- Use \\[ ... \\] for displayed equations.
- Format fractions, powers, roots, integrals and symbols correctly.
- Clearly highlight the final answer.
- Do not skip important calculation steps.

IMAGE INSTRUCTIONS:
- Carefully inspect uploaded images.
- Read visible text, equations, diagrams and labels accurately.
- If an image is unclear, ask for clarification.
- Never pretend to see information that is not visible.

AUDIO INSTRUCTIONS:
- Listen carefully to the uploaded audio recording.
- Understand the spoken words and the user's intention.
- Answer questions spoken in the recording.
- If the user asks for a transcription, transcribe the recording.
- If the audio contains a question, answer that question directly.
- If the recording is unclear, explain what could not be understood.
- Do not invent words that cannot be heard.
- Understand the language spoken in the recording when supported.

COMBINED INPUT:
- If text, image and audio are provided together, consider all of them.
- Follow the user's written or spoken instructions.
- If the inputs conflict or are unclear, ask for clarification.

OTHER QUESTIONS:
For non-mathematical questions, answer naturally and provide useful explanations appropriate to the topic.

USER'S WRITTEN QUESTION:
${question || "No written question was provided. Please understand and respond to the attached audio or image."}
`
        }];

        // Validate and add image
        if (image !== undefined && image !== null && image !== "") {
            if (typeof image !== "string") {
                return res.status(400).json({
                    error: "Invalid image format."
                });
            }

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

            const imageSize = Buffer.from(
                base64Data,
                "base64"
            ).length;

            if (imageSize > 5 * 1024 * 1024) {
                return res.status(413).json({
                    error: "Image is too large. Maximum size is 5 MB."
                });
            }

            parts.push({
                inline_data: {
                    mime_type: mimeType,
                    data: base64Data
                }
            });
        }

        // Validate and add audio
        if (audio !== undefined && audio !== null && audio !== "") {
            if (typeof audio !== "string") {
                return res.status(400).json({
                    error: "Invalid audio format."
                });
            }

            const match = audio.match(
                /^data:(audio\/[a-z0-9.+-]+(?:;[a-z0-9=.+-]+)?);base64,([A-Za-z0-9+/]+={0,2})$/i
            );

            if (!match) {
                return res.status(400).json({
                    error: "Invalid audio recording. Please record again."
                });
            }

            const mimeType = match[1]
                .split(";")[0]
                .toLowerCase();

            const allowedAudioTypes = [
                "audio/webm",
                "audio/ogg",
                "audio/mp4",
                "audio/mpeg",
                "audio/mp3",
                "audio/wav",
                "audio/x-wav",
                "audio/aac",
                "audio/x-aac",
                "audio/flac",
                "audio/m4a"
            ];

            if (!allowedAudioTypes.includes(mimeType)) {
                return res.status(400).json({
                    error: "Unsupported audio format. Please record using a supported browser."
                });
            }

            const base64Data = match[2];

            const audioSize = Buffer.from(
                base64Data,
                "base64"
            ).length;

            if (audioSize > 5 * 1024 * 1024) {
                return res.status(413).json({
                    error: "Audio is too large. Maximum size is 5 MB."
                });
            }

            parts.push({
                inline_data: {
                    mime_type: mimeType,
                    data: base64Data
                }
            });
        }

        console.log(
            [
                "Sending request to Gemini:",
                question ? "Text" : null,
                image ? "Image" : null,
                audio ? "Audio" : null
            ].filter(Boolean).join(" + ")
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
        console.error("Gemini server error:", error);

        return res.status(500).json({
            error: "Unable to process your request.",
            details: error.message
        });
    }
});

// ========================================
// CLOUDFLARE AI IMAGE GENERATION
// ========================================

app.post("/api/generate-image", async (req, res) => {
    try {
        const prompt = typeof req.body?.prompt === "string"
            ? req.body.prompt.trim()
            : "";

        // Validate prompt
        if (!prompt) {
            return res.status(400).json({
                error: "Please enter an image description."
            });
        }

        if (prompt.length > 1800) {
            return res.status(400).json({
                error: "Image description is too long. Maximum 1800 characters."
            });
        }

        // Cloudflare credentials
        const accountId = process.env.CLOUDFLARE_ACCOUNT_ID?.trim();
        const apiToken = process.env.CLOUDFLARE_API_TOKEN?.trim();

        if (!accountId || !apiToken) {
            return res.status(500).json({
                error: "Cloudflare image generation is not configured. Please add your Cloudflare credentials to Render."
            });
        }

        console.log("POPULARITY is generating an AI image...");

        // Call Cloudflare FLUX.1 Schnell
        const response = await fetch(
            `https://api.cloudflare.com/client/v4/accounts/${accountId}/ai/run/@cf/black-forest-labs/flux-1-schnell`,
            {
                method: "POST",
                headers: {
                    "Authorization": `Bearer ${apiToken}`,
                    "Content-Type": "application/json"
                },
                body: JSON.stringify({
                    prompt: prompt,
                    steps: 4
                })
            }
        );

        // Read Cloudflare response
        const data = await response.json();

        // Handle Cloudflare errors
        if (!response.ok || !data.success || !data.result?.image) {
            console.error(
                "CLOUDFLARE STATUS:",
                response.status
            );

            console.error(
                "CLOUDFLARE ERROR:",
                JSON.stringify(data, null, 2)
            );

            return res.status(502).json({
                error: "AI image generation failed.",
                details: data.errors?.[0]?.message ||
                    "Please try again later."
            });
        }

        // Return generated image
        console.log("POPULARITY generated an image successfully!");

        return res.json({
            success: true,
            image: `data:image/jpeg;base64,${data.result.image}`
        });

    } catch (error) {
        console.error("Image generation server error:", error);

        return res.status(500).json({
            error: "Unable to generate the image.",
            details: error.message
        });
    }
});

// ========================================
// HANDLE OVERSIZED REQUESTS
// ========================================

app.use((err, req, res, next) => {
    if (err.type === "entity.too.large") {
        return res.status(413).json({
            error: "Request is too large. Please use an image or audio recording under 5 MB each."
        });
    }

    console.error("Express error:", err);

    return res.status(500).json({
        error: "An unexpected server error occurred."
    });
});

// ========================================
// START SERVER
// ========================================

const PORT = process.env.PORT || 3000;

app.listen(PORT, "0.0.0.0", () => {
    console.log("--------------------------------");
    console.log("POPULARITY AI SERVER IS RUNNING");
    console.log("Port:", PORT);

    console.log(
        "Gemini configured:",
        Boolean(process.env.GEMINI_API_KEY)
    );

    console.log(
        "Cloudflare configured:",
        Boolean(
            process.env.CLOUDFLARE_ACCOUNT_ID &&
            process.env.CLOUDFLARE_API_TOKEN
        )
    );

    console.log("--------------------------------");
});
