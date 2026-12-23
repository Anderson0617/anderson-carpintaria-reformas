import { GALLERY_BUCKET, PUBLIC_MEDIA_URL_SECONDS, signGalleryPaths } from './galleryStorage'
import { getPublicSupabaseClient, getSupabaseClient } from './supabase'

const EDITABLE_MEDIA_TABLE = 'editable_media_assets'

export const EDITABLE_MEDIA_PATHS = {
  presentationPhoto: 'media.presentationPhoto',
  carpentryTop: 'media.carpentryTop',
  carpentryBottom: 'media.carpentryBottom',
  masonryTop: 'media.masonryTop',
  masonryBottom: 'media.masonryBottom',
}

const EDITABLE_MEDIA_KEYS = Object.keys(EDITABLE_MEDIA_PATHS)

const MIME_EXTENSION_MAP = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
}

function validateMediaKey(key) {
  if (!EDITABLE_MEDIA_KEYS.includes(key)) {
    throw new Error('Chave de mídia editável inválida.')
  }
}

function getExtensionFromType(type) {
  return MIME_EXTENSION_MAP[type] || 'jpg'
}

function createStoragePath(key, type) {
  const extension = getExtensionFromType(type)
  return `editable-media/${key}/${Date.now()}-${crypto.randomUUID()}.${extension}`
}

async function dataUrlToBlob(dataUrl) {
  const response = await fetch(dataUrl)
  if (!response.ok) {
    throw new Error('Não foi possível preparar a imagem para upload.')
  }

  return response.blob()
}

export function isDataUrl(value) {
  return typeof value === 'string' && value.startsWith('data:')
}

export async function listPublicEditableMedia() {
  const supabase = getPublicSupabaseClient()
  const { data, error } = await supabase
    .from(EDITABLE_MEDIA_TABLE)
    .select('media_key, storage_path')
    .in('media_key', EDITABLE_MEDIA_KEYS)

  if (error) {
    throw error
  }

  const assets = data ?? []
  const urls = await signGalleryPaths(supabase, assets.map((asset) => asset.storage_path), PUBLIC_MEDIA_URL_SECONDS)
  return Object.fromEntries(assets.flatMap((asset) => {
    const url = urls.get(asset.storage_path)
    return url ? [[asset.media_key, url]] : []
  }))
}

export async function uploadEditableMediaAssets({ assets }) {
  const supabase = getSupabaseClient()
  const uploaded = []
  const bucket = supabase.storage.from(GALLERY_BUCKET)

  try {
    for (const [key, dataUrl] of Object.entries(assets)) {
      validateMediaKey(key)

      const blob = await dataUrlToBlob(dataUrl)
      const storagePath = createStoragePath(key, blob.type)

      const { error: uploadError } = await bucket.upload(storagePath, blob, {
        cacheControl: '3600',
        upsert: false,
        contentType: blob.type || undefined,
      })

      if (uploadError) {
        throw uploadError
      }

      uploaded.push({ media_key: key, storage_path: storagePath })
    }

  } catch (error) {
    if (uploaded.length) {
      await bucket.remove(uploaded.map((asset) => asset.storage_path))
    }
    throw error
  }

  if (!uploaded.length) return {}

  const { error, status } = await supabase.rpc('admin_upsert_editable_media_assets', { assets: uploaded })
  if (error) {
    if (status >= 400 && status < 500) {
      await bucket.remove(uploaded.map((asset) => asset.storage_path))
    }
    throw error
  }

  const urls = await signGalleryPaths(getPublicSupabaseClient(), uploaded.map((asset) => asset.storage_path), PUBLIC_MEDIA_URL_SECONDS)
  return Object.fromEntries(uploaded.flatMap((asset) => {
    const url = urls.get(asset.storage_path)
    return url ? [[asset.media_key, url]] : []
  }))
}
