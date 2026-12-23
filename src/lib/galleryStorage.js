export const GALLERY_BUCKET = 'site-gallery'
export const PUBLIC_MEDIA_URL_SECONDS = 3600
export const ADMIN_MEDIA_URL_SECONDS = 900

export async function signGalleryPaths(client, paths, expiresIn) {
  const uniquePaths = [...new Set(paths.filter(Boolean))]
  if (!uniquePaths.length) return new Map()

  const { data, error } = await client.storage.from(GALLERY_BUCKET).createSignedUrls(uniquePaths, expiresIn)
  if (error) throw error

  return new Map((data ?? []).filter((item) => item.signedUrl && !item.error).map((item) => [item.path, item.signedUrl]))
}
