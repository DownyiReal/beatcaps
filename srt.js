'use strict'

// Text-only SRT. Internally all times are non-negative integer milliseconds.
function timestamp(ms) {
  function digits(x, n = 2) { return String(x).padStart(n, '0') }
  return digits(Math.floor(ms / 3600000)) + ':' +
    digits(Math.floor(ms / 60000) % 60) + ':' +
    digits(Math.floor(ms / 1000) % 60) + ',' + digits(ms % 1000, 3)
}

function timecode(value) {
  const match = /^(\d+):([0-5]\d):([0-5]\d)[,.](\d{3})$/.exec(value.trim())
  if (!match) throw new Error('Use HH:MM:SS,mmm for each time.')
  const [, h, m, s, ms] = match.map(Number)
  const t = 3600000 * h + 60000 * m + 1000 * s + ms
  if (!Number.isSafeInteger(t)) throw new Error('Time outside supported range.')
  return t
}

function validate(cues) {
  if (!cues.length) throw new Error('Include at least one caption.')
  let previous = 0
  cues.forEach(({ start, end, text }, i) => {
    const error = message => { throw new Error('Cue ' + (i + 1) + ' ' + message) }
    if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 0 || end <= start) {
      error('needs a positive duration and a valid start.')
    }
    if (start < previous) error('overlaps a previous cue or is out of order.')
    if (!text.trim() || /\n\s*\n/.test(text.trim())) error('needs text without blank lines.')
    previous = end
  })
  return cues
}

function parseSrt(source) {
  if (!source.trim()) throw new Error('Paste SRT text or open a file first.')
  const blocks = source.trim().replace(/\r\n?/g, '\n').split(/\n(?:[ \t]*\n)+/)
  const cues = blocks.map((block, i) => {
    const lines = block.split('\n')
    if (/^\d+$/.test(lines[0].trim())) lines.shift()
    const pair = lines.shift().split('-->')
    if (pair.length !== 2 || lines.some(line => /\d:\d\d:\d\d[.,]\d{3}\s*-->/.test(line))) {
      throw new Error('Check timing and blank lines around cue ' + (i + 1) + '.')
    }
    return { start: timecode(pair[0]), end: timecode(pair[1]), text: lines.join('\n').trim() }
  })
  return validate(cues)
}

function serializeSrt(cues) {
  return validate(cues).map(({ start, end, text }, i) =>
    (i + 1) + '\n' + timestamp(start) + ' --> ' + timestamp(end) + '\n' + text.trim()
  ).join('\n\n') + '\n'
}

function activeIndex(cues, time) {
  let lo = 0, hi = cues.length
  while (lo < hi) {
    const i = Math.floor((hi + lo) / 2)
    if (cues[i].end <= time) lo = i + 1
    else hi = i
  }
  return cues[lo]?.start <= time ? lo : -1
}

if (typeof module !== 'undefined') {
  module.exports = { timestamp, timecode, validate, parseSrt, serializeSrt, activeIndex }
}

// A cue may carry absolute word-onset times, including the first word at
// cue.start. The last boundary is always the cue's exclusive end.
function wordBoundaries(cue) {
  const count = cue.text.trim().split(/\s+/).length
  if (cue.onsets) {
    if (cue.onsets.length !== count || cue.onsets[0] !== cue.start ||
        cue.onsets.some((t, i) => !Number.isSafeInteger(t) || t >= cue.end || (i && t <= cue.onsets[i - 1]))) {
      throw new Error('Word times must increase within the caption.')
    }
    return [...cue.onsets, cue.end]
  }
  return Array.from({ length: count + 1 }, (_, i) =>
    cue.start + (cue.end - cue.start) * i / count)
}

function wordProgress(cue, t) {
  const edges = wordBoundaries(cue)
  let index = 0
  while (index < edges.length - 2 && t >= edges[index + 1]) index++
  const fraction = (t - edges[index]) / (edges[index + 1] - edges[index])
  return index + Math.max(0, Math.min(.999999, fraction))
}

function splitWords(cues) {
  const words = validate(cues).flatMap(cue => {
    const edges = wordBoundaries(cue).map(Math.round)
    if (cue.end - cue.start < edges.length - 1) {
      throw new Error('Each word needs at least one millisecond. Extend the caption before splitting.')
    }
    return cue.text.trim().split(/\s+/).map((text, i) => ({ text, start: edges[i], end: edges[i + 1] }))
  })
  return validate(words)
}

if (typeof module !== 'undefined') Object.assign(module.exports, { wordBoundaries, wordProgress, splitWords })
