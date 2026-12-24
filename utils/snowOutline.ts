import type { Point } from './snowPile'

// Reads the outline of the elements marked with data-snow, so snow can rest on their real shape

export interface SolidShape {
  key: string
  // Position in the page
  x: number
  y: number
  width: number
  height: number
  // Gaps narrower than this are bridged by the snow
  bridge: number
  // Relative to x and y
  outline: () => Promise<Point[]>
}

interface Word { text: string, rect: DOMRect, font: string }

// Masks are drawn larger than on screen for a finer outline
const MASK_SCALE = 2
// Room for glyphs drawn outside their text box
const MASK_MARGIN = 4
const ALPHA_THRESHOLD = 100

const ellipse = (width: number, height: number): Point[] => {
  const length = Math.ceil((width + height) * 5)
  return Array.from({ length }, (_, i) => {
    const angle = (i * 2 * Math.PI) / length
    return { x: (width / 2) * (1 + Math.cos(angle)), y: (height / 2) * (1 + Math.sin(angle)) }
  })
}

const box = (width: number, height: number): Point[] => {
  const points: Point[] = []
  for (let x = 0; x <= width; x += 0.5) {points.push({ x, y: 0 }, { x, y: height })}
  for (let y = 0; y <= height; y += 0.5) {points.push({ x: 0, y }, { x: width, y })}
  return points
}

const drawnOutline = (width: number, height: number, draw: (ctx: CanvasRenderingContext2D) => void): Point[] => {
  const canvas = document.createElement('canvas')
  const columns = canvas.width = Math.ceil((width + MASK_MARGIN * 2) * MASK_SCALE)
  const rows = canvas.height = Math.ceil((height + MASK_MARGIN * 2) * MASK_SCALE)
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) {return []}
  ctx.scale(MASK_SCALE, MASK_SCALE)
  ctx.translate(MASK_MARGIN, MASK_MARGIN)
  draw(ctx)

  const { data } = ctx.getImageData(0, 0, columns, rows)
  const solid = (column: number, row: number) =>
    column >= 0 && row >= 0 && column < columns && row < rows
    && data[(row * columns + column) * 4 + 3]! > ALPHA_THRESHOLD

  const points: Point[] = []
  for (let row = 0; row < rows; row++) {
    for (let column = 0; column < columns; column++) {
      if (!solid(column, row)) {continue}
      if (solid(column - 1, row) && solid(column + 1, row) && solid(column, row - 1) && solid(column, row + 1)) {continue}
      points.push({ x: (column + 0.5) / MASK_SCALE - MASK_MARGIN, y: (row + 0.5) / MASK_SCALE - MASK_MARGIN })
    }
  }
  return points
}

const wordsOf = (element: Element): Word[] => {
  const words: Word[] = []
  const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT)
  while (walker.nextNode()) {
    const node = walker.currentNode as Text
    const style = getComputedStyle(node.parentElement ?? element)
    const font = `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`
    for (const match of node.data.matchAll(/\S+/g)) {
      const range = document.createRange()
      range.setStart(node, match.index)
      range.setEnd(node, match.index + match[0].length)
      words.push({ text: match[0], rect: range.getBoundingClientRect(), font })
    }
  }
  return words
}

const linesOf = (element: Element): Word[][] => {
  const lines: Word[][] = []
  for (const word of wordsOf(element)) {
    const line = lines.at(-1)
    const previous = line?.at(-1)
    const middle = (word.rect.top + word.rect.bottom) / 2
    if (line && previous && middle > previous.rect.top && middle < previous.rect.bottom) {
      line.push(word)
    } else {
      lines.push([word])
    }
  }
  return lines
}

const textShapes = (element: Element, key: string): SolidShape[] => linesOf(element).map((words, index) => {
  const left = Math.min(...words.map(({ rect }) => rect.left))
  const top = Math.min(...words.map(({ rect }) => rect.top))
  const width = Math.max(...words.map(({ rect }) => rect.right)) - left
  const height = Math.max(...words.map(({ rect }) => rect.bottom)) - top
  return {
    key: `${key}-${index}-${words.map(({ text }) => text).join(' ')}`,
    x: left + window.scrollX,
    y: top + window.scrollY,
    width,
    height,
    // Every letter carries its own snow
    bridge: 0,
    outline: async () => drawnOutline(width, height, (ctx) => {
      for (const { text, rect, font } of words) {
        ctx.font = font
        ctx.fillText(text, rect.left - left, rect.top - top + ctx.measureText(text).fontBoundingBoxAscent)
      }
    }),
  }
})

const iconOutline = async (svg: Element, width: number, height: number) => {
  const copy = svg.cloneNode(true) as SVGElement
  copy.setAttribute('width', String(width * MASK_SCALE))
  copy.setAttribute('height', String(height * MASK_SCALE))
  const image = new Image()
  image.src = `data:image/svg+xml,${encodeURIComponent(new XMLSerializer().serializeToString(copy))}`
  await image.decode()
  return drawnOutline(width, height, (ctx) => ctx.drawImage(image, 0, 0, width, height))
}

export const findSolidShapes = (): SolidShape[] =>
  [...document.querySelectorAll<HTMLElement>('[data-snow]')].flatMap((element, index) => {
    const kind = element.dataset.snow
    const key = `${index}-${kind}`
    if (kind === 'text') {return textShapes(element, key)}

    const svg = kind === 'icon' ? element.querySelector('svg') : null
    const { left, top, width, height } = (svg ?? element).getBoundingClientRect()
    return [{
      key,
      x: left + window.scrollX,
      y: top + window.scrollY,
      width,
      height,
      bridge: svg ? 4 : 0,
      outline: async () => {
        if (svg) {return iconOutline(svg, width, height)}
        return kind === 'round' ? ellipse(width, height) : box(width, height)
      },
    }]
  })
