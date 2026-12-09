// Makes every uploaded photo the same shape and size, in the browser, before it is uploaded.
// Operators upload phone photos, screenshots and pictures from Facebook in all sizes; without this, some dishes are
// tall, some wide, some huge files. fitPhoto() cuts the middle of the photo to the chosen shape (e.g. 4:3), shrinks
// it to the chosen size (e.g. 1200 x 900) and saves it as a JPEG, so every menu photo is the same and loads fast.
// Nothing is stretched: the extra part of the photo is cut off evenly from both sides (like object-cover).

export const MENU_PHOTO = { width: 1200, height: 900 } // 4:3, the shape of the customer's menu card (aspect-4/3)

const QUALITY = 0.85 // JPEG quality: looks the same as the original, much smaller file

// file: the image the operator chose. Returns a new File (JPEG, exactly width x height).
export async function fitPhoto(file, { width, height }) {
  // Phone photos are often stored sideways with a "rotate me" tag; 'from-image' turns them the right way up.
  const image = await createImageBitmap(file, { imageOrientation: 'from-image' })

  // The biggest part of the photo with the wanted shape, taken from the middle.
  const scale = Math.min(image.width / width, image.height / height)
  const cropWidth = width * scale
  const cropHeight = height * scale
  const left = (image.width - cropWidth) / 2
  const top = (image.height - cropHeight) / 2

  // A small photo is not blown up past its own size (that only makes it blurry); it keeps the shape.
  const outWidth = Math.round(Math.min(width, cropWidth))
  const outHeight = Math.round(outWidth * (height / width))

  const canvas = document.createElement('canvas')
  canvas.width = outWidth
  canvas.height = outHeight
  const ctx = canvas.getContext('2d')
  ctx.fillStyle = '#ffffff' // a PNG with a see-through background gets white instead of black
  ctx.fillRect(0, 0, outWidth, outHeight)
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(image, left, top, cropWidth, cropHeight, 0, 0, outWidth, outHeight)
  image.close()

  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', QUALITY))
  if (!blob) throw new Error('Could not read the photo')
  const name = file.name.replace(/\.[^.]+$/, '') + '.jpg'
  return new File([blob], name, { type: 'image/jpeg' })
}
