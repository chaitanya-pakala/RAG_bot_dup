import { answerQuestion } from "../lib/rag.js";

export default async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");

  if (req.method === "OPTIONS") return res.status(200).end();
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed" });

  try {
    const { question } = req.body;
    if (!question || typeof question !== "string") {
      return res.status(400).json({ error: "Missing or invalid 'question' field" });
    }

    const { answer, sources } = await answerQuestion(question);
    return res.status(200).json({ answer, sources });
  } catch (err) {
    console.error("Error in /api/ask:", err);
    return res.status(500).json({ error: "Something went wrong. Please try again." });
  }
}
