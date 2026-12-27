import fs from "fs";
import dotenv from "dotenv";
import { GoogleGenerativeAI } from "@google/generative-ai";

dotenv.config();

const ORG_NAME = process.env.ORG_NAME || "Meridian Community Network";

const EMBEDDINGS_PATH = new URL("../data/chunks-with-embeddings.json", import.meta.url);

const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
const embeddingModel = genAI.getGenerativeModel({ model: "gemini-embedding-001" });
const chatModel = genAI.getGenerativeModel({ model: "gemini-3.1-flash-lite" });

const USE_SUPABASE = Boolean(process.env.SUPABASE_URL && process.env.SUPABASE_ANON_KEY);
let localChunks = null;

export async function embedQuery(text) {
  const result = await embeddingModel.embedContent(text);
  return result.embedding.values;
}

function cosineSimilarity(a, b) {
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom === 0 ? 0 : dot / denom;
}

function loadLocalChunks() {
  if (localChunks) return localChunks;
  if (!fs.existsSync(EMBEDDINGS_PATH)) {
    throw new Error(
      "No embeddings found. Run `npm run embed` first to create " +
        "data/chunks-with-embeddings.json (needs your GEMINI_API_KEY)."
    );
  }
  localChunks = JSON.parse(fs.readFileSync(EMBEDDINGS_PATH, "utf8"));
  return localChunks;
}

export async function retrieveChunks(queryEmbedding, matchCount = 4) {
  if (USE_SUPABASE) {
    const { createClient } = await import("@supabase/supabase-js");
    const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_ANON_KEY);
    const { data, error } = await supabase.rpc("match_chunks", {
      query_embedding: queryEmbedding,
      match_count: matchCount,
    });
    if (error) throw error;
    return data;
  }

  const chunks = loadLocalChunks();
  return chunks
    .map((c) => ({
      source_title: c.source_title,
      source_url: c.source_url,
      content: c.content,
      similarity: cosineSimilarity(queryEmbedding, c.embedding),
    }))
    .sort((a, b) => b.similarity - a.similarity)
    .slice(0, matchCount);
}

export function buildPrompt(question, chunks) {
  const context = chunks
    .map((c, i) => `[Source ${i + 1}: ${c.source_title}]\n${c.content}`)
    .join("\n\n");

  return `You are a helpful assistant answering questions about ${ORG_NAME}.

Use ONLY the context below to answer the question. If the context doesn't contain the answer, say you don't have that information — do not make anything up.

Context:
${context}

Question: ${question}

Answer:`;
}

export async function answerQuestion(question) {
  const queryEmbedding = await embedQuery(question);
  const chunks = await retrieveChunks(queryEmbedding);
  const prompt = buildPrompt(question, chunks);

  const result = await chatModel.generateContent(prompt);
  const answer = result.response.text();

  return {
    answer,
    sources: chunks.map((c) => ({ title: c.source_title, url: c.source_url })),
  };
}

export const config = { ORG_NAME, USE_SUPABASE };
