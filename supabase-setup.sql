create extension if not exists vector;

create table if not exists chunks (
  id           text primary key,
  source_id    text,
  source_title text,
  source_url   text,
  chunk_index  int,
  content      text,
  embedding    vector(768)
);

create index if not exists chunks_embedding_idx
  on chunks using ivfflat (embedding vector_cosine_ops)
  with (lists = 100);

create or replace function match_chunks(
  query_embedding vector(768),
  match_count int default 4
)
returns table (
  id text,
  source_title text,
  source_url text,
  content text,
  similarity float
)
language sql stable
as $$
  select
    chunks.id,
    chunks.source_title,
    chunks.source_url,
    chunks.content,
    1 - (chunks.embedding <=> query_embedding) as similarity
  from chunks
  order by chunks.embedding <=> query_embedding
  limit match_count;
$$;
