import Clutter from 'gi://Clutter'
import type Cogl from 'gi://Cogl'
import Gio from 'gi://Gio'
import Mtk from 'gi://Mtk'
import Shell from 'gi://Shell'
import type St from 'gi://St'

import { alignedBand, alignedSpan, columnOf, type Image, type Rect, rowOf } from './geometry.js'

export interface Monitor extends Rect {
  geometry_scale: number
}

// The rectangle is in logical pixels. The texture has the monitor's physical pixels.
function paintStrip(x: number, y: number, width: number, height: number, scale: number) {
  const rect = new Mtk.Rectangle({ x, y, width, height })
  const content = global.stage.paint_to_content(rect, scale, null, Clutter.PaintFlag.NO_CURSORS)
  if (!(content instanceof Clutter.TextureContent))
    throw new Error('Expected a texture from the stage')
  return content.get_texture()
}

// Shell returns the original pixbuf, so we never need to decode the PNG written to the stream.
function readImage(texture: Cogl.Texture): Promise<Image> {
  const stream = Gio.MemoryOutputStream.new_resizable()
  return new Promise<Image>((resolve, reject) => {
    Shell.Screenshot.composite_to_stream(
      texture,
      0,
      0,
      -1,
      -1,
      1,
      null,
      0,
      0,
      1,
      stream,
      (_, result) => {
        try {
          const image = Shell.Screenshot.composite_to_stream_finish(result)
          if (!image || image.n_channels !== 4) throw new Error('Expected an RGBA strip')
          const { width, height, rowstride } = image
          resolve({ pixels: image.get_pixels(), width, height, rowstride })
        } catch (error) {
          reject(error)
        }
      }
    )
  }).finally(() => stream.close(null))
}

/**
 * Capture the physical row and column through a physical pixel, across one monitor.
 * `pixelX` and `pixelY` count physical pixels from the monitor's top left corner.
 */
export async function captureStrips(
  overlay: St.Widget,
  monitor: Monitor,
  pixelX: number,
  pixelY: number
): Promise<[Uint8Array, Uint8Array]> {
  const { x, y, width, height, geometry_scale: scale } = monitor
  const rows = alignedBand(pixelY, scale)
  const columns = alignedBand(pixelX, scale)
  const opacity = overlay.opacity
  let horizontal: Cogl.Texture
  let vertical: Cogl.Texture
  // Only the synchronous paints need transparency. Restore the overlay before yielding to Shell.
  overlay.opacity = 0
  try {
    horizontal = paintStrip(x, y + rows.start, width, rows.length, scale)
    vertical = paintStrip(x + columns.start, y, columns.length, height, scale)
  } finally {
    overlay.opacity = opacity
  }
  const [across, down] = await Promise.all([readImage(horizontal), readImage(vertical)])
  return [rowOf(across, rows.index), columnOf(down, columns.index)]
}

/**
 * Capture an area of physical pixels on one monitor. Returns the image and where the area lies in it.
 */
export async function captureArea(
  overlay: St.Widget,
  monitor: Monitor,
  area: Rect
): Promise<{ image: Image; area: Rect }> {
  const { geometry_scale: scale } = monitor
  const columns = alignedSpan(area.x, area.x + area.width - 1, scale)
  const rows = alignedSpan(area.y, area.y + area.height - 1, scale)
  const opacity = overlay.opacity
  let texture: Cogl.Texture
  overlay.opacity = 0
  try {
    texture = paintStrip(
      monitor.x + columns.start,
      monitor.y + rows.start,
      columns.length,
      rows.length,
      scale
    )
  } finally {
    overlay.opacity = opacity
  }
  const image = await readImage(texture)
  return { image, area: { ...area, x: columns.index, y: rows.index } }
}
