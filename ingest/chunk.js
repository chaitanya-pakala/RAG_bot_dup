import fs from "fs";

const INPUT_PATH = new URL("../data/raw-content.json", import.meta.url);
const OUTPUT_PATH = new URL("../data/chunks.json", import.meta.url);

const MAX_CHUNK_SIZE = 800;
const OVERLAP = 100;

function chunkText(text, maxSize = MAX_CHUNK_SIZE, overlap = OVERLAP) {
  const chunks = [];
  let start = 0;

  while (start < text.length) {
    let end = start + maxSize;

    if (end < text.length) {
      const lastPeriod = text.lastIndexOf(". ", end);
      if (lastPeriod > start) {
        end = lastPeriod + 1;
      }
    } else {
      end = text.length;
    }

    chunks.push(text.slice(start, end).trim());
    start = end - overlap;
    if (start < 0) start = 0;
    if (end === text.length) break;
  }

  return chunks.filter((c) => c.length > 0);
}

function main() {
  const raw = JSON.parse(fs.readFileSync(INPUT_PATH, "utf8"));
  const allChunks = [];

  for (const item of raw) {
    const pieces = chunkText(item.content);

    pieces.forEach((chunkContent, index) => {
      allChunks.push({
        id: `${item.id}-chunk-${index}`,
        source_id: item.id,
        source_title: item.title,
        source_url: item.url,
        chunk_index: index,
        content: chunkContent,
      });
    });
  }

  fs.writeFileSync(OUTPUT_PATH, JSON.stringify(allChunks, null, 2));
  console.log(`Created ${allChunks.length} chunks from ${raw.length} pages.`);
  console.log(`\nSample chunk:\n`, allChunks[0]);
}

main();