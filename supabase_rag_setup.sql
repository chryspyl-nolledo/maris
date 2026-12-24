-- Run once in Supabase Dashboard -> SQL Editor
-- 1. Fix permissions on existing MARIS tables (memories & chat_logs)
grant usage on schema public to service_role;
grant all on table public.memories, public.chat_logs to service_role;
grant usage, select on all sequences in schema public to service_role;

-- 2. Create document_chunks table + RPC for MARIS Document RAG
create extension if not exists vector;

create table if not exists public.document_chunks (
  id bigserial primary key,
  doc_name text not null,
  section text not null,
  page int,
  content text not null,
  embedding vector(768)
);

grant all on table public.document_chunks to service_role;
grant usage, select on sequence public.document_chunks_id_seq to service_role;

create or replace function public.match_document_chunks(
  query_embedding vector(768),
  match_threshold float default 0.35,
  match_count int default 5
)
returns table (
  id bigint,
  doc_name text,
  section text,
  page int,
  content text,
  similarity float
)
language sql stable
as $$
  select
    dc.id,
    dc.doc_name,
    dc.section,
    dc.page,
    dc.content,
    1 - (dc.embedding <=> query_embedding) as similarity
  from public.document_chunks dc
  where 1 - (dc.embedding <=> query_embedding) >= match_threshold
  order by dc.embedding <=> query_embedding
  limit match_count;
$$;

grant execute on function public.match_document_chunks(vector(768), float, int) to service_role;
