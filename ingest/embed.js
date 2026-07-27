import fs from "fs";
import dotenv from "dotenv";
import { GoogleGenerativeAI } from "@google/generative-ai";

dotenv.config();

const INPUT_PATH = new URL("../data/chunks.json", import.meta.url);
const OUTPUT_PATH = new URL("../data/chunks-with-embeddings.json", import.meta.url);

const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
const embeddingModel = genAI.getGenerativeModel({ model: "gemini-embedding-001" });

async function embedText(text) {
  const result = await embeddingModel.embedContent(text);
  return result.embedding.values;
}

async function main() {
  const chunks = JSON.parse(fs.readFileSync(INPUT_PATH, "utf8"));
  const results = [];

  console.log(`Embedding ${chunks.length} chunks...`);

  for (const [i, chunk] of chunks.entries()) {
    const embedding = await embedText(chunk.content);
    results.push({ ...chunk, embedding });
    console.log(`  [${i + 1}/${chunks.length}] embedded: "${chunk.source_title}" chunk ${chunk.chunk_index}`);
  }

  fs.writeFileSync(OUTPUT_PATH, JSON.stringify(results, null, 2));
  console.log(`\nDone. Saved to data/chunks-with-embeddings.json`);
  console.log(`Each embedding has ${results[0].embedding.length} numbers.`);
}

main().catch((err) => {
  console.error("Error:", err);
  process.exit(1);
});