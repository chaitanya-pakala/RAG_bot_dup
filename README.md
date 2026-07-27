# RAG Chatbot for Websites

A retrieval-augmented-generation (RAG) chatbot that answers visitor questions
using **only a website's own content** — no hallucinated answers, with source
links on every response. It ships as an embeddable chat widget backed by a
serverless API.

> **Live demo:** _add your deployed URL here_ · **Demo video:** _add a Loom/GIF link here_

This repository is a sanitized, self-contained version of a chatbot I built and
deployed on a production WordPress site. All client content has been replaced
with sample data for a fictional organization, *Meridian Community Network*.

---

## What it does

1. Ingests a website's pages and posts.
2. Splits them into overlapping chunks and embeds each chunk as a vector.
3. On each question, embeds the query, retrieves the most similar chunks, and
   asks an LLM to answer **grounded only in those chunks**.
4. Returns the answer plus links to the source pages it used.

## Architecture

```
                 INGESTION (offline, run once)
  WordPress REST API ─► fetch ─► chunk ─► embed ─► store
                                   │         │        │
                            chunks.json   Gemini   vector store
                                          embed-001 (Supabase pgvector
                                                     OR local JSON)

                 QUERY (per request)
  Widget ─► /api/ask ─► embed query ─► retrieve top-k ─► build grounded
                                        (cosine sim)      prompt ─► Gemini
                                                                    Flash
                          answer + source links ◄───────────────────┘
```

**Two retrieval modes, same code path:**

- **Local mode (default):** in-memory cosine similarity over a local
  embeddings file. Runs with a single API key, no database — ideal for demos.
- **Production mode:** vector search in Postgres via Supabase `pgvector` and a
  `match_chunks` RPC. Enabled automatically when `SUPABASE_URL` is set.

## Design decisions

- **Chunking (~800 chars, 100-char overlap, sentence-aware):** small enough to
  keep retrieved context tight and cheap, with overlap so answers spanning a
  chunk boundary aren't cut off. Splits prefer sentence boundaries to avoid
  mid-thought cuts.
- **Grounded prompt + refusal:** the model is instructed to answer only from
  retrieved context and to say it doesn't know otherwise — the main guard
  against hallucination.
- **Source attribution:** every answer returns the pages it drew from, so users
  can verify and click through.
- **Cosine similarity:** semantic match over dense embeddings, so paraphrased
  questions still find the right page.
- **Retrieval evaluation:** a small labelled test set (`eval/`) measures whether
  the top-ranked chunk comes from the expected page — a fast regression check
  when tuning chunking or `match_count`.

## Tech stack

Node.js (ESM) · Google Gemini (`gemini-embedding-001`, `gemini-flash-latest`) ·
Supabase / Postgres `pgvector` (optional) · Vercel serverless function ·
vanilla-JS embeddable widget.

---

## Quick start (local demo, no database)

You only need a free Gemini API key: <https://aistudio.google.com/apikey>

```bash
npm install
cp .env.example .env          # then paste your GEMINI_API_KEY into .env
npm run embed                 # one-time: embeds the sample content (~seconds)
npm start                     # open http://localhost:3000 and click the robot
```

`npm run embed` creates `data/chunks-with-embeddings.json` from the sample
content. After that, `npm start` serves the widget and answers questions using
in-memory vector search — no Supabase required.

Check retrieval quality any time:

```bash
npm run eval
```

## Production setup (Supabase + Vercel)

1. Create a Supabase project and run [`supabase-setup.sql`](./supabase-setup.sql)
   in its SQL editor (enables `pgvector`, creates the `chunks` table and the
   `match_chunks` function).
2. Add `SUPABASE_URL` and `SUPABASE_ANON_KEY` to `.env`.
3. Load your data: `npm run embed && npm run store`.
4. Deploy to Vercel — `api/ask.js` is the serverless endpoint. Set the same env
   vars in the Vercel dashboard.
5. Embed the widget on any page by pasting the contents of
   `widget/popup-widget.html`, and set `window.RAG_API_URL` to your deployed
   `/api/ask` URL.

## Using your own content

Point the ingester at any WordPress site's REST API:

```bash
# set SITE_URL in .env, then:
npm run fetch && npm run ingest
```

Or replace `data/raw-content.json` with your own array of
`{ id, title, content, url }` items and run `npm run ingest`.

## Project structure

```
lib/rag.js          core: embed query, retrieve (Supabase|local), build prompt, generate
api/ask.js          Vercel serverless endpoint (thin wrapper around lib/rag.js)
server.js           zero-dependency local dev server (widget + /api/ask)
ingest/             fetch → chunk → embed → store pipeline
eval/               labelled test set + retrieval-accuracy runner
widget/             embeddable chat widget (HTML/CSS/JS, animated launcher)
data/               sample content and generated chunks
supabase-setup.sql  pgvector schema + match_chunks RPC (production mode)
```
