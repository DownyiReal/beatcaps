'use strict'

// Draw the backdrop once. Seeded noise keeps the poster stable across frames.
function dusk() {
  const panel = document.createElement('canvas')
  panel.width = 720
  panel.height = 1280
  const p = panel.getContext('2d')
  let seed = 98
  function random() {
    seed = seed * 16807 % 2147483647
    return seed / 2147483647
  }
  const sky = p.createLinearGradient(0, 0, 0, 780)
  ;['#332177', '#9650cf', '#f6849b', '#ffbc6e', '#f75980'].forEach((color, i) => sky.addColorStop(i / 4, color))
  p.fillStyle = sky
  p.fillRect(0, 0, 720, 1280)
  for (let i = 0; i < 320; i++) {
    p.fillStyle = 'rgba(255,244,209,' + random() + ')'
    const size = random() * 2.8
    p.fillRect(random() * 720, random() * 350, size, size)
  }
  p.fillStyle = '#ffeda9'
  p.shadowColor = '#ffb064'
  p.shadowBlur = 60
  p.beginPath()
  p.arc(360, 390, 168, 0, Math.PI * 2)
  p.fill()
  p.shadowBlur = 0
  p.fillStyle = '#ffa28e'
  for (let i = 0; i < 8; i++) p.fillRect(188, 405 + 19 * i, 344, 2 + i * 1.5)
  const hues = ['#d06497', '#a0478e', '#843f99', '#5a3187', '#472776', '#2b1958', '#180e37', '#100b24']
  hues.forEach((color, i) => {
    p.fillStyle = color
    p.beginPath()
    p.moveTo(0, 1280)
    let noise = 0
    for (let x = 0; x <= 720; x++) {
      noise = .95 * noise + (random() - .5) * 5
      const ridge = Math.sin(x / 68 + i) * 22 + Math.sin(x / 30 - i * 2) * 9 + Math.cos(x / 130 + i * 3) * 47
      const y = 545 + i * 91 + ridge + noise + (i % 2 ? 1 : -1) * (x - 360) * .17
      p.lineTo(x, y)
      if (i > 4 && random() < .4) {
        const height = 8 + random() * 60 * (i - 4) / 3
        p.lineTo(x, y - height)
        p.lineTo(x + height / 7, y + 9)
      }
    }
    p.lineTo(720, 1280)
    p.fill()
  })
  const grain = p.getImageData(0, 0, 720, 1280)
  for (let i = 0; i < grain.data.length; i += 4) {
    const n = (random() - .5) * 17
    for (let j = 0; j < 3; j++) grain.data[i + j] += n
  }
  p.putImageData(grain, 0, 0)
  return panel
}

// Canvas and styled subtitles share the same line breaking and safe area.
function captionLayout(text, size, position, measure) {
  const gap = size * .26, lineHeight = size * 1.16
  const lines = []
  let index = 0
  for (const paragraph of text.split('\n')) {
    let line = { width: 0, words: [] }
    for (const word of paragraph.trim().split(/\s+/)) {
      if (!word) continue
      const width = measure(word)
      if (line.width && line.width + gap + width > 620) {
        lines.push(line)
        line = { width: 0, words: [] }
      }
      if (line.width) line.width += gap
      line.words.push({ word, x: line.width, width, index: index++ })
      line.width += width
    }
    lines.push(line)
  }
  const scale = Math.min(1, 1060 / (lines.length * lineHeight), ...lines.map(line => 604 / line.width))
  const half = scale * lines.length * lineHeight / 2 + 38
  const y = Math.max(half, Math.min(1280 - half, 12.8 * position))
  return { gap, lineHeight, lines, scale, y }
}

if (typeof module !== 'undefined') module.exports = { captionLayout }

function paint(ctx, cue, time, options, landscape) {
  const { bg, style, accent, size, position, reduced } = options
  if (bg === 'dusk') ctx.drawImage(landscape, 0, 0)
  else {
    ctx.fillStyle = bg === 'green' ? '#00ff00' : '#000000'
    ctx.fillRect(0, 0, 720, 1280)
  }
  if (!cue) return
  const typed = style === 'type'
  const text = typed ? cue.text : cue.text.toUpperCase()
  const progress = wordProgress(cue, time)
  const current = Math.floor(progress)
  ctx.save()
  ctx.font = '900 ' + size + 'px ' + (typed ? 'monospace' : 'Arial, sans-serif')
  ctx.textBaseline = 'middle'
  ctx.lineJoin = 'round'
  ctx.lineWidth = size * .075
  const { gap, lineHeight, lines, scale, y } = captionLayout(text, size, position, word => ctx.measureText(word).width)
  ctx.translate(360, y)
  ctx.scale(scale, scale)
  ctx.textAlign = 'center'
  for (const [i, line] of lines.entries()) {
    for (const item of line.words) {
      const active = item.index === current
      if (typed && !reduced && item.index > current) continue
      ctx.save()
      ctx.translate(item.x + item.width / 2 - line.width / 2, (i - (lines.length - 1) / 2) * lineHeight)
      const bounce = active && !reduced ? Math.sin(Math.PI * Math.min(1, 3 * (progress - current))) : 0
      if (style === 'pop' && active) {
        ctx.rotate(-.048)
        ctx.scale(1.02 + .07 * bounce, 1.02 + .07 * bounce)
      }
      if (style === 'marker' && active) {
        ctx.fillStyle = accent
        ctx.fillRect(-item.width / 2 - gap * .42, -size * .55, item.width + gap * .84, size)
      } else {
        if (style === 'echo') {
          ctx.fillStyle = accent
          ctx.fillText(item.word, size * .07, size * .09)
          ctx.translate(0, -size * bounce * .16)
        }
        ctx.strokeStyle = '#110b20'
        ctx.strokeText(item.word, 0, 0)
      }
      ctx.fillStyle = active ? (style === 'marker' ? '#100d18' : accent) : '#ffffff'
      ctx.fillText(item.word, 0, 0)
      ctx.restore()
    }
  }
  ctx.restore()
}
