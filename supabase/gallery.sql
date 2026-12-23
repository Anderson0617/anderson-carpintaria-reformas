insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('site-gallery', 'site-gallery', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
set public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

create table if not exists public.gallery_entries (
  id uuid primary key default gen_random_uuid(),
  category text not null check (category in ('carpintaria', 'alvenaria')),
  name text not null,
  description text not null default '',
  image_path text not null unique,
  status text not null default 'draft' check (status in ('draft', 'published', 'hidden')),
  sort_order integer,
  created_at timestamptz not null default timezone('utc'::text, now()),
  published_at timestamptz
);

alter table public.gallery_entries enable row level security;


create table if not exists public.editable_media_assets (
  media_key text primary key check (
    media_key in (
      'presentationPhoto',
      'carpentryTop',
      'carpentryBottom',
      'masonryTop',
      'masonryBottom'
    )
  ),
  storage_path text not null,
  updated_at timestamptz not null default timezone('utc'::text, now())
);

alter table public.editable_media_assets enable row level security;
