import { getPublicSupabaseClient, getSupabaseClient } from './supabase'
import { ADMIN_MEDIA_URL_SECONDS, GALLERY_BUCKET, PUBLIC_MEDIA_URL_SECONDS, signGalleryPaths } from './galleryStorage'

const GALLERY_TABLE = 'gallery_entries'
const GALLERY_CATEGORIES = ['carpintaria', 'alvenaria']
const GITHUB_GALLERY_URL = `${import.meta.env.BASE_URL}published/gallery.json`

function buildGithubJsonUrl(baseUrl, cacheBuster) {
  const normalizedBase = String(baseUrl || '')
  if (!cacheBuster) {
    return normalizedBase
  }

  const separator = normalizedBase.includes('?') ? '&' : '?'
  return `${normalizedBase}${separator}t=${encodeURIComponent(cacheBuster)}`
}

function normalizeGalleryEntry(row, src = '') {
  return {
    id: row.id,
    category: row.category,
    name: row.name,
    description: row.description ?? '',
    status: row.status,
    imagePath: row.image_path,
    src,
    createdAt: row.created_at,
    publishedAt: row.published_at,
    sortOrder: row.sort_order ?? null,
  }
}

async function normalizeGalleryEntries(client, rows, expiresIn) {
  const entries = rows ?? []
  const urls = await signGalleryPaths(client, entries.map((entry) => entry.image_path), expiresIn)
  return entries.map((entry) => normalizeGalleryEntry(entry, urls.get(entry.image_path)))
}

function getGithubImageUrl(imagePath) {
  const normalizedPath = String(imagePath || '').replace(/^\/+/, '')
  if (!normalizedPath) {
    return ''
  }

  if (typeof window === 'undefined') {
    return `${import.meta.env.BASE_URL}${normalizedPath}`.replace(/([^:]\/)\/+/g, '$1')
  }

  return new URL(normalizedPath, window.location.origin + import.meta.env.BASE_URL).toString()
}

function normalizeGithubEntry(entry, category) {
  return {
    id: entry.id,
    category,
    name: entry.name,
    description: entry.description ?? '',
    status: 'published',
    imagePath: entry.imagePath,
    src: getGithubImageUrl(entry.imagePath),
    createdAt: entry.createdAt ?? entry.publishedAt ?? new Date().toISOString(),
    publishedAt: entry.publishedAt ?? entry.createdAt ?? new Date().toISOString(),
    sortOrder: null,
  }
}

function sanitizeFileName(name) {
  const trimmed = name.replace(/\.[^/.]+$/, '').toLowerCase()
  const sanitized = trimmed.replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')
  return sanitized || 'foto'
}

function createStoragePath(category, file) {
  const extension = file.name.split('.').pop()?.toLowerCase() || 'jpg'
  const slug = sanitizeFileName(file.name).slice(0, 50)
  return `${category}/${Date.now()}-${crypto.randomUUID()}-${slug}.${extension}`
}

function sortGalleryEntries(entries) {
  return [...entries].sort((left, right) => new Date(right.createdAt) - new Date(left.createdAt))
}

function validateCategory(category) {
  if (!GALLERY_CATEGORIES.includes(category)) {
    throw new Error('Categoria de galeria inválida.')
  }
}

export function groupGalleryEntries(entries) {
  return {
    carpintaria: sortGalleryEntries(entries.filter((entry) => entry.category === 'carpintaria')),
    alvenaria: sortGalleryEntries(entries.filter((entry) => entry.category === 'alvenaria')),
  }
}

export function mergePublicGalleryEntries(githubEntries, supabaseEntries) {
  const merged = new Map()

  ;[...githubEntries, ...supabaseEntries].forEach((entry) => {
    if (entry?.id && !merged.has(entry.id)) {
      merged.set(entry.id, entry)
    }
  })

  return sortGalleryEntries([...merged.values()])
}

export async function listPublicGalleryEntries() {
  const supabase = getPublicSupabaseClient()
  const { data, error } = await supabase
    .from(GALLERY_TABLE)
    .select('id, category, name, description, status, image_path, created_at, published_at, sort_order')
    .eq('status', 'published')
    .order('published_at', { ascending: false })
    .order('created_at', { ascending: false })

  if (error) {
    throw error
  }

  const entries = await normalizeGalleryEntries(supabase, data, PUBLIC_MEDIA_URL_SECONDS)
  return entries.filter((entry) => entry.src)
}

export async function listGithubGalleryEntries({ cacheBuster } = {}) {
  const response = await fetch(buildGithubJsonUrl(GITHUB_GALLERY_URL, cacheBuster), {
    cache: 'no-store',
  })

  if (response.status === 404) {
    return []
  }

  if (!response.ok) {
    throw new Error('Não foi possível carregar a galeria publicada no GitHub.')
  }

  const payload = await response.json().catch(() => ({
    carpintaria: [],
    alvenaria: [],
  }))

  return [
    ...(payload.carpintaria ?? []).map((entry) => normalizeGithubEntry(entry, 'carpintaria')),
    ...(payload.alvenaria ?? []).map((entry) => normalizeGithubEntry(entry, 'alvenaria')),
  ]
}

export async function listAdminGalleryEntries() {
  const supabase = getSupabaseClient()
  const { data, error } = await supabase.rpc('admin_list_gallery_entries')

  if (error) {
    throw error
  }

  return normalizeGalleryEntries(supabase, data, ADMIN_MEDIA_URL_SECONDS)
}

export async function uploadGalleryEntry({ file, category }) {
  validateCategory(category)

  const supabase = getSupabaseClient()
  const imagePath = createStoragePath(category, file)
  const { error: uploadError } = await supabase.storage.from(GALLERY_BUCKET).upload(imagePath, file, {
    cacheControl: '3600',
    upsert: false,
    contentType: file.type || undefined,
  })

  if (uploadError) {
    throw uploadError
  }

  const { data, error, status } = await supabase.rpc('admin_insert_gallery_entry', {
    entry_category: category,
    entry_name: file.name,
    entry_image_path: imagePath,
  })

  if (error) {
    if (status >= 400 && status < 500) {
      await supabase.storage.from(GALLERY_BUCKET).remove([imagePath])
    }
    throw error
  }

  const row = Array.isArray(data) ? data[0] : data
  return normalizeGalleryEntry(row)
}

export async function updateGalleryEntryDescription(entryId, description) {
  const supabase = getSupabaseClient()
  const { error } = await supabase.rpc('admin_update_gallery_entry_description', {
    entry_id: entryId,
    next_description: description,
  })

  if (error) {
    throw error
  }
}

export async function publishGalleryEntriesByIds(entryIds) {
  const supabase = getSupabaseClient()
  const { error } = await supabase.rpc('admin_publish_gallery_entries_by_ids', {
    entry_ids: entryIds,
  })

  if (error) {
    throw error
  }
}

export async function deleteGalleryEntry(entry) {
  const supabase = getSupabaseClient()
  const { data: imagePath, error } = await supabase.rpc('admin_delete_gallery_entry', {
    entry_id: entry.id,
  })

  if (error) {
    throw error
  }

  if (imagePath) {
    const { error: storageError } = await supabase.storage.from(GALLERY_BUCKET).remove([imagePath])
    if (storageError) {
      throw storageError
    }
  }
}
