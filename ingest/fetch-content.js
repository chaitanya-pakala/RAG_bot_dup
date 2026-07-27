import fs from "fs";
import dotenv from "dotenv";

dotenv.config();

const SITE_URL = process.env.SITE_URL || "https://example.com";
const OUTPUT_PATH = new URL("../data/raw-content.json", import.meta.url);

function stripHtml(html) {
  if (!html) return "";
  return html
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&#8217;/g, "'")
    .replace(/&#8220;|&#8221;/g, '"')
    .replace(/\s+/g, " ")
    .trim();
}

async function fetchAll(endpoint) {
  const items = [];
  let page = 1;
  let totalPages = 1;

  do {
    const url = `${SITE_URL}/wp-json/wp/v2/${endpoint}?per_page=100&page=${page}`;
    const res = await fetch(url);

    if (!res.ok) {
      if (page > 1) break;
      throw new Error(`Failed to fetch ${endpoint}: ${res.status} ${res.statusText}`);
    }

    totalPages = parseInt(res.headers.get("X-WP-TotalPages") || "1", 10);
    const data = await res.json();
    items.push(...data);
    page++;
  } while (page <= totalPages);

  return items;
}

async function main() {
  console.log(`Fetching content from ${SITE_URL} ...`);

  const [pages, posts] = await Promise.all([
    fetchAll("pages").catch((err) => {
      console.warn(`Could not fetch pages: ${err.message}`);
      return [];
    }),
    fetchAll("posts").catch((err) => {
      console.warn(`Could not fetch posts: ${err.message}`);
      return [];
    }),
  ]);

  console.log(`Found ${pages.length} pages, ${posts.length} posts.`);

  const normalize = (item, type) => ({
    id: `${type}-${item.id}`,
    type,
    title: stripHtml(item.title?.rendered),
    content: stripHtml(item.content?.rendered),
    url: item.link,
    modified: item.modified,
  });

  const EXCLUDE_TITLES = [
    "login", "register", "password reset", "user",
    "submit a job", "job listings", "hello world!", "contact",
  ];

  const combined = [
    ...pages.map((p) => normalize(p, "page")),
    ...posts.map((p) => normalize(p, "post")),
  ].filter((item) => {
    const titleLower = item.title.toLowerCase();
    const isExcluded = EXCLUDE_TITLES.some((bad) => titleLower.includes(bad));
    return item.content && item.content.length > 300 && !isExcluded;
  });

  fs.mkdirSync(new URL("../data", import.meta.url), { recursive: true });
  fs.writeFileSync(OUTPUT_PATH, JSON.stringify(combined, null, 2));

  console.log(`Saved ${combined.length} items to data/raw-content.json`);
}

main().catch((err) => {
  console.error("Fatal error:", err);
  process.exit(1);
});
