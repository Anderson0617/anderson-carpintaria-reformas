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
