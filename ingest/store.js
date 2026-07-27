import fs from "fs";
import dotenv from "dotenv";
import { createClient } from "@supabase/supabase-js";

dotenv.config();

const INPUT_PATH = new URL("../data/chunks-with-embeddings.json", import.meta.url);

const supabase = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_ANON_KEY
);

async function main() {
  const chunks = JSON.parse(fs.readFileSync(INPUT_PATH, "utf8"));

  console.log(`Uploading ${chunks.length} chunks to Supabase...`);

  const rows = chunks.map((chunk) => ({
    id: chunk.id,
    source_id: chunk.source_id,
    source_title: chunk.source_title,
    source_url: chunk.source_url,
    chunk_index: chunk.chunk_index,
    content: chunk.content,
    embedding: chunk.embedding,
  }));

  const { data, error } = await supabase
    .from("chunks")
    .upsert(rows, { onConflict: "id" });

  if (error) {
    console.error("Upload failed:", error);
    process.exit(1);
  }

  console.log(`Successfully uploaded ${rows.length} chunks.`);
}

main();