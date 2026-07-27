import { embedQuery, retrieveChunks } from "../lib/rag.js";
import { testQuestions } from "./test-questions.js";

async function retrieveTopChunk(question) {
  const queryEmbedding = await embedQuery(question);
  const results = await retrieveChunks(queryEmbedding, 1);
  return results[0];
}

async function main() {
  let hits = 0;

  for (const { question, expectedSource } of testQuestions) {
    const top = await retrieveTopChunk(question);
    const isHit = top.source_title === expectedSource;
    if (isHit) hits++;

    const sim = typeof top.similarity === "number" ? ` (similarity: ${top.similarity.toFixed(3)})` : "";
    console.log(
      `${isHit ? "PASS" : "FAIL"} "${question}"\n   expected: ${expectedSource} | got: ${top.source_title}${sim}`
    );
  }

  const accuracy = ((hits / testQuestions.length) * 100).toFixed(1);
  console.log(`\nRetrieval accuracy: ${hits}/${testQuestions.length} (${accuracy}%)`);
}

main().catch((err) => {
  console.error("Error:", err);
  process.exit(1);
});
