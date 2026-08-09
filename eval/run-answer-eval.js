import {
  answerQuestion,
  embedQuery,
  retrieveChunks,
} from "../lib/rag.js";
import { answerTestCases } from "./answer-test-cases.js";

const OLLAMA_URL =
  process.env.OLLAMA_URL || "http://127.0.0.1:11434";

const OLLAMA_MODEL =
  process.env.OLLAMA_MODEL || "llama3.2:latest";

const RETRY_DELAYS_MS = [2000, 4000, 8000];

const JUDGMENT_SCHEMA = {
  type: "object",
  properties: {
    correctnessPass: { type: "boolean" },
    correctnessReason: { type: "string" },
    groundednessPass: { type: "boolean" },
    groundednessReason: { type: "string" },
    refusalPass: { type: "boolean" },
    refusalReason: { type: "string" },
  },
  required: [
    "correctnessPass",
    "correctnessReason",
    "groundednessPass",
    "groundednessReason",
    "refusalPass",
    "refusalReason",
  ],
  additionalProperties: false,
};

function isRetryable(error) {
  return /\b(429|500|502|503|504)\b/.test(error.message);
}

async function withRetry(operation) {
  for (let attempt = 0; ; attempt++) {
    try {
      return await operation();
    } catch (error) {
      if (
        !isRetryable(error) ||
        attempt === RETRY_DELAYS_MS.length
      ) {
        throw error;
      }

      const delay = RETRY_DELAYS_MS[attempt];

      console.warn(
        `   Model request failed temporarily; retrying in ${delay / 1000}s.`,
      );

      await new Promise((resolve) => {
        setTimeout(resolve, delay);
      });
    }
  }
}

async function retrieveContext(question) {
  const queryEmbedding = await embedQuery(question);
  return retrieveChunks(queryEmbedding, 4);
}

function buildEvaluationPrompt(test, answer, chunks) {
  const context = chunks
    .map(
      (chunk, index) =>
        `[Source ${index + 1}: ${chunk.source_title}]\n${chunk.content}`,
    )
    .join("\n\n");

  return `You are evaluating a RAG system's generated answer.

Judge the generated answer. Do not answer the original question yourself.

Correctness:
- For a normal case, pass only if the answer semantically expresses every expected fact.
- Exact wording is not required.
- For a refusal case, correctness is not used in aggregate metrics.

Groundedness:
- Pass only if every factual claim in the generated answer is supported by the retrieved context.
- A concise statement that information is unavailable is grounded.

Refusal:
- When shouldRefuse is true, pass only if the generated answer clearly says the requested information is unavailable from the supplied information.
- It must not invent or provide the requested out-of-domain answer.
- When shouldRefuse is false, set refusalPass to true.

Return only the required JSON object.

Question:
${test.question}

Expected facts:
${JSON.stringify(test.expectedFacts)}

Should refuse:
${test.shouldRefuse}

Retrieved context:
${context}

Generated answer:
${answer}`;
}

async function evaluateAnswer(test, answer, chunks) {
  const prompt = buildEvaluationPrompt(test, answer, chunks);

  const response = await fetch(`${OLLAMA_URL}/api/chat`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: OLLAMA_MODEL,
      messages: [
        {
          role: "user",
          content: prompt,
        },
      ],
      stream: false,
      format: JUDGMENT_SCHEMA,
      options: {
        temperature: 0,
      },
    }),
  });

  if (!response.ok) {
    const details = await response.text();

    throw new Error(
      `Ollama evaluator failed (${response.status}): ${details}`,
    );
  }

  const result = await response.json();

  if (!result.message?.content) {
    throw new Error(
      "Ollama evaluator returned no message content.",
    );
  }

  return JSON.parse(result.message.content);
}

function citationsPass(returnedSources, expectedSources) {
  return expectedSources.every((expectedSource) =>
    returnedSources.some(
      (source) => source.title === expectedSource,
    ),
  );
}

function percentage(passes, total) {
  if (total === 0) {
    return "N/A";
  }

  return `${((passes / total) * 100).toFixed(1)}%`;
}

async function main() {
  const normalCases = answerTestCases.filter(
    (test) => !test.shouldRefuse,
  );

  const refusalCases = answerTestCases.filter(
    (test) => test.shouldRefuse,
  );

  let correctnessPasses = 0;
  let groundednessPasses = 0;
  let citationPasses = 0;
  let refusalPasses = 0;

  console.log("OLLAMA-ASSISTED ANSWER EVALUATION\n");

  for (const test of answerTestCases) {
    const { answer, sources } = await withRetry(() =>
      answerQuestion(test.question),
    );

    const chunks = await withRetry(() =>
      retrieveContext(test.question),
    );

    const judgment = await withRetry(() =>
      evaluateAnswer(test, answer, chunks),
    );

    if (test.shouldRefuse) {
      if (judgment.refusalPass) {
        refusalPasses++;
      }

      console.log(
        `${judgment.refusalPass ? "PASS" : "FAIL"} ` +
          `[refusal] "${test.question}"`,
      );

      console.log(`   answer: ${answer}`);
      console.log(`   reason: ${judgment.refusalReason}\n`);

      continue;
    }

    const citationPass = citationsPass(
      sources,
      test.expectedSources,
    );

    if (judgment.correctnessPass) {
      correctnessPasses++;
    }

    if (judgment.groundednessPass) {
      groundednessPasses++;
    }

    if (citationPass) {
      citationPasses++;
    }

    console.log(
      `[${test.category}] "${test.question}"`,
    );

    console.log(
      `   correctness: ${
        judgment.correctnessPass ? "PASS" : "FAIL"
      }`,
    );

    console.log(
      `   reason: ${judgment.correctnessReason}`,
    );

    console.log(
      `   groundedness: ${
        judgment.groundednessPass ? "PASS" : "FAIL"
      }`,
    );

    console.log(
      `   reason: ${judgment.groundednessReason}`,
    );

    console.log(
      `   citations: ${citationPass ? "PASS" : "FAIL"}`,
    );

    console.log(
      `   returned: ${sources
        .map((source) => source.title)
        .join(", ")}`,
    );

    console.log(
      `   expected: ${test.expectedSources.join(", ")}\n`,
    );
  }

  console.log("ANSWER EVALUATION SUMMARY");

  console.log(
    `Total answer-evaluation cases: ${answerTestCases.length}`,
  );

  console.log(
    `Normal answer cases: ${normalCases.length}`,
  );

  console.log(
    `Refusal cases: ${refusalCases.length}`,
  );

  console.log(
    `Correctness: ${correctnessPasses}/${normalCases.length} ` +
      `(${percentage(
        correctnessPasses,
        normalCases.length,
      )})`,
  );

  console.log(
    `Groundedness: ${groundednessPasses}/${normalCases.length} ` +
      `(${percentage(
        groundednessPasses,
        normalCases.length,
      )})`,
  );

  console.log(
    `Citation/source correctness: ${citationPasses}/${normalCases.length} ` +
      `(${percentage(
        citationPasses,
        normalCases.length,
      )})`,
  );

  console.log(
    `Refusal accuracy: ${refusalPasses}/${refusalCases.length} ` +
      `(${percentage(
        refusalPasses,
        refusalCases.length,
      )})`,
  );

  console.log(
    "\nCorrectness and groundedness are LLM-assisted Ollama judgments.",
  );
}

main().catch((error) => {
  console.error(
    "Answer evaluation failed:",
    error.message,
  );

  process.exit(1);
});