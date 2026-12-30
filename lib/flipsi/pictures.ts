import { createHash } from 'node:crypto'
import sharp from 'sharp'
import { ServiceError } from './errors'

/* Card pictures as files. A drawing is a transparent PNG of a few hundred KB;
 * as WebP, at the size a phone shows it, about a tenth of that. */

/** The widest a card's picture is drawn: 289pt at 3x, rounded up. */
const EDGE = 900

export interface PictureFile { bytes: Buffer; mimeType: string }

/** Shrink a picture to WebP. One that cannot be read is kept as it came. */
export async function compact(bytes: Buffer, mimeType: string): Promise<PictureFile> {
  if (mimeType === 'image/webp') return { bytes, mimeType }
  try {
    const small = await sharp(bytes)
      .resize({ width: EDGE, height: EDGE, fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 85 })
      .toBuffer()
    return { bytes: small, mimeType: 'image/webp' }
  } catch (err) {
    console.warn('pictures: could not compress:', err)
    return { bytes, mimeType }
  }
}

export const isInline = (picture: string) => picture.startsWith('data:')

/** The file inside a data: URL, compressed. */
export async function fromDataUrl(url: string): Promise<PictureFile> {
  const m = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$/.exec(url)
  if (!m) throw new ServiceError(400, 'a picture must be a PNG, JPEG or WebP data: URL')
  return compact(Buffer.from(m[2], 'base64'), m[1])
}

/** A name that follows the content, so a file never changes and can be cached
 *  for good. The card's id is part of it: deleting one card's picture must
 *  not take another's, and nor must another person's card of the same word. */
export function fileName(owner: string, cardId: string, { bytes, mimeType }: PictureFile): string {
  const hash = createHash('sha256').update(owner).update('\0').update(cardId).update('\0').update(bytes).digest('hex').slice(0, 40)
  return `${hash}.${mimeType.slice('image/'.length)}`
}
