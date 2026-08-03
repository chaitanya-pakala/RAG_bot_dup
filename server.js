import http from "http";
import fs from "fs";
import { answerQuestion, config } from "./lib/rag.js";

const PORT = process.env.PORT || 3000;
const MAX_BODY_SIZE = 16 * 1024;
const WIDGET_PATH = new URL("./widget/popup-widget.html", import.meta.url);

function sendJson(res, status, obj) {
  res.writeHead(status, {
    "Content-Type": "application/json",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
  });
  res.end(JSON.stringify(obj));
}

const server = http.createServer(async (req, res) => {
  if (req.method === "GET" && (req.url === "/" || req.url === "/index.html")) {
    const widget = fs.readFileSync(WIDGET_PATH, "utf8");
    const page = `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${config.ORG_NAME} Assistant</title>
<style>body{font-family:-apple-system,Segoe UI,Roboto,sans-serif;margin:0;
padding:48px 24px;color:#1a2233;background:#f6f8fb}
.wrap{max-width:640px;margin:0 auto}h1{font-size:24px}code{background:#eef1f6;
padding:2px 6px;border-radius:5px}li{margin:6px 0;line-height:1.5}</style></head>
<body><div class="wrap">
<h1>${config.ORG_NAME} — assistant</h1>
<p>Ask a question below. The assistant answers using ${config.ORG_NAME}'s own
content, and every response includes links to the pages it drew from.</p>
<p>Try:</p>
<ul>
<li>What does ${config.ORG_NAME} do?</li>
<li>What services do you offer?</li>
<li>What are the advertising fees?</li>
<li>Do you collect personal data?</li>
</ul>
</div>
${widget}
</body></html>`;

    res.writeHead(200, { "Content-Type": "text/html" });
    res.end(page);
    return;
  }

  if (req.method === "OPTIONS" && req.url === "/api/ask") {
    return sendJson(res, 200, {});
  }

  if (req.method === "POST" && req.url === "/api/ask") {
    let body = "";
    let bodySize = 0;
    let bodyTooLarge = false;

    req.on("data", (chunk) => {
      if (bodyTooLarge) return;

      bodySize += chunk.length;
      if (bodySize > MAX_BODY_SIZE) {
        bodyTooLarge = true;
        return;
      }

      body += chunk;
    });

    req.on("end", async () => {
      try {
        if (bodyTooLarge) {
          return sendJson(res, 413, {
            error: "Request body is too large",
          });
        }

        const { question } = JSON.parse(body || "{}");

        if (!question || typeof question !== "string") {
          return sendJson(res, 400, {
            error: "Missing or invalid 'question' field",
          });
        }

        const cleanedQuestion = question.trim();

        if (cleanedQuestion.length === 0) {
          return sendJson(res, 400, {
            error: "Question cannot be empty",
          });
        }

        if (cleanedQuestion.length > 1000) {
          return sendJson(res, 400, {
            error: "Question is too long. Maximum length is 1000 characters.",
          });
        }

        const result = await answerQuestion(cleanedQuestion);
        sendJson(res, 200, result);
      } catch (err) {
        console.error("Error in /api/ask:", err);
        sendJson(res, 500, {
          error: "Something went wrong. Please try again.",
        });
      }
    });

    return;
  }

  res.writeHead(404, { "Content-Type": "text/plain" });
  res.end("Not found");
});

server.listen(PORT, () => {
  console.log(`\n  RAG chatbot demo running at http://localhost:${PORT}`);
  console.log(
    `  Retrieval mode: ${
      config.USE_SUPABASE ? "Supabase (pgvector)" : "local embeddings file"
    }`,
  );
  console.log(`  Org: ${config.ORG_NAME}\n`);
});
