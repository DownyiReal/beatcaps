'use strict'

// Pure, offline file formats. No browser storage, media or file handles enter
// the saved document. The Node entry point supports tests and batch exports.
const BeatcapsFiles = (() => {
  const node = typeof module !== 'undefined' && module.exports
  const timing = node ? require('./srt.js') : { validate, wordBoundaries }
  const layout = node ? require('./render.js').captionLayout : captionLayout
  const format = 'beatcaps'
  const version = 1
  const maxBytes = 8 * 1024 * 1024
  const encoder = new TextEncoder()
  const styles = ['pop', 'marker', 'type', 'echo']
  const swatches = ['#ffe15c', '#ff94d8', '#74f6e2', '#c1a6ff', '#ffffff']
  const backgrounds = ['dusk', 'green', 'black']

  function exactFields(record, fields, label) {
    if (!record || typeof record !== 'object' || Array.isArray(record) ||
        Object.keys(record).length !== fields.length ||
        fields.some(key => !Object.hasOwn(record, key))) {
      throw new Error(label + ' has missing or unrecognized fields.')
    }
  }

  function checkDocument(doc) {
    exactFields(doc, ['format', 'version', 'settings', 'cues'], 'Project')
    if (doc.format !== format) throw new Error('Choose a Beatcaps JSON project.')
    if (doc.version !== version) throw new Error('This editor supports Beatcaps project version 1.')
    const { settings, cues } = doc
    exactFields(settings, ['style', 'accent', 'size', 'position', 'bg'], 'Style')
    if (!styles.includes(settings.style) || !swatches.includes(settings.accent) ||
        !backgrounds.includes(settings.bg)) {
      throw new Error('Unrecognized style, accent color or backdrop.')
    }
    const inRange = (v, min, max) => Number.isInteger(v) && v >= min && v <= max
    if (!inRange(settings.size, 42, 155) || !inRange(settings.position, 8, 92)) {
      throw new Error('Use a font size from 42 to 155 and a position from 8 to 92.')
    }
    if (!Array.isArray(cues) || !cues.length || cues.length > 10000) {
      throw new Error('A project needs 1 to 10,000 captions.')
    }
    for (const [i, cue] of cues.entries()) {
      const label = 'Caption ' + (i + 1)
      const timed = cue != null && Object.hasOwn(cue, 'onsets')
      const fields = ['start', 'end', 'text']
      if (timed) fields.push('onsets')
      exactFields(cue, fields, label)
      if (typeof cue.text !== 'string' || cue.text.length > 4096 ||
          /[\x00-\x08\x0b-\x1f\x7f\ud800-\udfff]/u.test(cue.text)) {
        throw new Error(label + ' needs plain text of up to 4,096 characters.')
      }
      if (timed && !Array.isArray(cue.onsets)) {
        throw new Error(label + ' needs a list of word start times.')
      }
    }
    timing.validate(cues)
    for (const [i, cue] of cues.entries()) {
      if (!cue.onsets) continue
      try { timing.wordBoundaries(cue) }
      catch { throw new Error('Check the word starts in caption ' + (i + 1) + '.') }
    }
    return doc
  }

  // Explicit projection is intentional. Future editor fields and local
  // preferences stay out of exported files unless added to this schema.
  function snapshot(cues, { style, accent, size, position, bg }) {
    const settings = { style, accent, size, position, bg }
    const items = cues.map(({ start, end, text, onsets }) => {
      const item = { start, end, text }
      if (onsets !== undefined) item.onsets = onsets
      return item
    })
    return checkDocument({ format, version, settings, cues: items })
  }

  function checkSize(text) {
    if (text.length > maxBytes || encoder.encode(text).length > maxBytes) {
      throw new Error('Choose a project of 8 MiB or less.')
    }
  }
  function serializeProject(cues, settings) {
    const text = JSON.stringify(snapshot(cues, settings)) + '\n'
    checkSize(text)
    return text
  }
  function parseProject(text) {
    if (typeof text !== 'string') throw new TypeError('Expected JSON text.')
    checkSize(text)
    let doc
    try { doc = JSON.parse(text.replace(/^\uFEFF/, '')) }
    catch { throw new Error('The file is not valid JSON.') }
    return checkDocument(doc)
  }

  // ASS stores timestamps in centiseconds. Quantize each shared boundary
  // only once, so adjacent events cannot overlap or pick up rounding gaps.
  function assTime(cs) {
    const pad = n => String(n).padStart(2, '0')
    return Math.floor(cs / 360000) + ':' + pad(Math.floor(cs / 6000) % 60) +
      ':' + pad(Math.floor(cs / 100) % 60) + '.' + pad(cs % 100)
  }
  function bgr(hex) {
    return (hex.slice(5) + hex.slice(3, 5) + hex.slice(1, 3)).toUpperCase()
  }
  function literal(word) {
    // libass recognizes escaped braces. A zero-width word joiner after
    // literal backslashes keeps user text such as "\N" from changing layout.
    return word.replace(/[\\{}]/g, c => c === '\\' ? '\\' + '\u2060' : '\\' + c)
  }

  function serializeAss(cues, options, measure) {
    const { settings, cues: items } = snapshot(cues, options)
    const { style, size, position, accent } = settings
    const font = style === 'type' ? 'Courier New' : 'Arial'
    const active = bgr(accent)
    const normal = bgr(accent === '#ffffff' ? '#bcb6ce' : '#ffffff')
    const rows = [
      '[Script Info]',
      'ScriptType: v4.00+',
      'PlayResX: 720',
      'PlayResY: 1280',
      'ScaledBorderAndShadow: yes',
      'WrapStyle: 2',
      '',
      '[V4+ Styles]',
      'Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding',
      'Style: Caption,' + font + ',' + size + ',&H00' + normal + ',&H00' + active +
        ',&H00200B11,&H00000000,-1,0,0,0,100,100,0,0,1,4,0,5,0,0,0,1',
      '',
      '[Events]',
      'Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text'
    ]
    const width = measure || (word => Array.from(word).length * size * .66)
    let bytes = 1024
    for (const [index, item] of items.entries()) {
      const edges = timing.wordBoundaries(item).map(t => Math.round(t / 10))
      const { lines, scale, y } = layout(item.text, size, position, width)
      const fs = Math.max(1, Math.floor(size * scale))
      const border = Math.max(1, Math.round(fs * .04))
      const positionTag = '{\\pos(360,' + Math.round(y) + ')\\fs' + fs + '\\bord' + border + '}'
      const tokens = []
      let phrase = ''
      for (const [lineIndex, line] of lines.entries()) {
        if (lineIndex) phrase += '\\N'
        for (const [j, item] of line.words.entries()) {
          if (j) phrase += ' '
          const start = phrase.length
          phrase += literal(item.word)
          tokens.push([start, phrase.length])
        }
      }
      const highlight = '{\\1c&H' + active + '&}'
      const reset = '{\\1c&H' + normal + '&}'
      for (const [i, [start, end]] of tokens.entries()) {
        if (edges[i] >= edges[i + 1]) {
          throw new Error('Caption ' + (index + 1) + ', word ' + (i + 1) +
            ' disappears at ASS precision. Space word starts at least 10 ms apart.')
        }
        // Repeat the full phrase for each time slice. Only one word is lit
        // at a time, unlike a cumulative karaoke sweep.
        const text = phrase.slice(0, start) + highlight + phrase.slice(start, end) + reset + phrase.slice(end)
        const row = 'Dialogue: 0,' + assTime(edges[i]) + ',' + assTime(edges[i + 1]) +
          ',Caption,,0,0,0,,' + positionTag + text
        bytes += encoder.encode(row).length + 1
        if (bytes > 32 * 1024 * 1024) throw new Error('Split long captions to keep ASS below 32 MiB.')
        rows.push(row)
      }
    }
    return rows.join('\n') + '\n'
  }

  return { parseProject, serializeProject, serializeAss, maxBytes }
})()

if (typeof module !== 'undefined') module.exports = BeatcapsFiles
