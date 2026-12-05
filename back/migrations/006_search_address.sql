-- NULL preserves historical titles. An empty value records an unsuccessful lookup.
alter table public.search_area add column if not exists search_address text;
