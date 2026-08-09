import { embedQuery, retrieveChunks } from "../lib/rag.js";
import {
  retrievalQuestions,
  outOfDomainQuestions,
} from "./test-questions.js";

const RETRIEVAL_DEPTH = 20;

async function retrieveResults(question) {
  const queryEmbedding = await embedQuery(question);
  return retrieveChunks(queryEmbedding, RETRIEVAL_DEPTH);
}

function findExpectedRank(results, expectedSources) {
  const index = results.findIndex((result) =>
    expectedSources.includes(result.source_title),
  );
  return index === -1 ? null : index + 1;
}

function formatSimilarity(result) {
  return typeof result?.similarity === "number"
    ? ` (${result.similarity.toFixed(3)})`
    : "";
}

function formatTopResults(results, count = 3) {
  if (results.length === 0) return "none";

  return results
    .slice(0, count)
    .map(
      (result, index) =>
        `${index + 1}. ${result.source_title}${formatSimilarity(result)}`,
    )
    .join(" | ");
}

function percentage(value, total) {
  return total === 0 ? "0.0" : ((value / total) * 100).toFixed(1);
}

async function main() {
  let hitsAt1 = 0;
  let hitsAt3 = 0;
  let reciprocalRankSum = 0;
  const categoryResults = new Map();

  console.log("IN-DOMAIN RETRIEVAL EVALUATION\n");

  for (const test of retrievalQuestions) {
    const results = await retrieveResults(test.question);
    const rank = findExpectedRank(results, test.expectedSources);
    const hitAt1 = rank === 1;
    const hitAt3 = rank !== null && rank <= 3;

    if (hitAt1) hitsAt1++;
    if (hitAt3) hitsAt3++;
    if (rank !== null) reciprocalRankSum += 1 / rank;

    const category = categoryResults.get(test.category) || {
      total: 0,
      hitsAt1: 0,
      hitsAt3: 0,
    };
    category.total++;
    if (hitAt1) category.hitsAt1++;
    if (hitAt3) category.hitsAt3++;
    categoryResults.set(test.category, category);

    console.log(`${hitAt1 ? "PASS" : "FAIL"} [${test.category}] "${test.question}"`);
    console.log(`   expected: ${test.expectedSources.join(" or ")}`);
    console.log(`   rank: ${rank ?? "not retrieved"} | Hit@1: ${hitAt1 ? "yes" : "no"} | Hit@3: ${hitAt3 ? "yes" : "no"}`);
    console.log(`   top results: ${formatTopResults(results)}\n`);
  }

  const scoredTotal = retrievalQuestions.length;
  const totalQuestions = scoredTotal + outOfDomainQuestions.length;
  const mrr = scoredTotal === 0 ? 0 : reciprocalRankSum / scoredTotal;

  console.log("RETRIEVAL SUMMARY");
  console.log(`Total test questions: ${totalQuestions}`);
  console.log(`Scored in-domain questions: ${scoredTotal}`);
  console.log(`Out-of-domain questions: ${outOfDomainQuestions.length}`);
  console.log(`Hit@1: ${hitsAt1}/${scoredTotal} (${percentage(hitsAt1, scoredTotal)}%)`);
  console.log(`Hit@3: ${hitsAt3}/${scoredTotal} (${percentage(hitsAt3, scoredTotal)}%)`);
  console.log(`MRR: ${mrr.toFixed(3)}`);

  console.log("\nCATEGORY SUMMARY");
  for (const [category, result] of categoryResults) {
    console.log(
      `${category}: Hit@1 ${result.hitsAt1}/${result.total} (${percentage(result.hitsAt1, result.total)}%) | ` +
        `Hit@3 ${result.hitsAt3}/${result.total} (${percentage(result.hitsAt3, result.total)}%)`,
    );
  }

  console.log("\nOUT-OF-DOMAIN RETRIEVAL PROBES");
  console.log("Reported separately because the retriever has no calibrated rejection threshold.\n");

  for (const test of outOfDomainQuestions) {
    const results = await retrieveResults(test.question);
    console.log(`UNSCORED [${test.category}] "${test.question}"`);
    console.log(`   top results: ${formatTopResults(results)}\n`);
  }
}

main().catch((err) => {
  console.error("Evaluation failed:", err.message);
  process.exit(1);
});
