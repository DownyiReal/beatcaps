const test = require('node:test')
const assert = require('node:assert/strict')
const { parseProject, serializeProject, serializeAss, maxBytes } = require('./project.js')
const { wordProgress } = require('./srt.js')

const settings = { style: 'pop', accent: '#ffe15c', size: 108, position: 61, bg: 'dusk' }
const cues = [
  { start: 1300, end: 3100, text: 'Let type\nbreathe.', onsets: [1300, 1490, 2680] },
  { start: 4040, end: 4990, text: 'Icônes, 空 🌙' }
]
const saved = serializeProject(cues, settings)
const doc = parseProject(saved)
const events = source => source.split('\n').filter(line => line.startsWith('Dialogue:'))
const renderText = line => line.split(',').slice(9).join(',').replace(/\{[^}]+\}/g, '').replaceAll('\\N', '\n')

test('a project preserves phrases, precise word starts, gaps, Unicode and all editor style fields', () => {
  assert.deepEqual(doc, { format: 'beatcaps', version: 1, settings, cues })
  assert.equal(serializeProject(doc.cues, doc.settings), saved)
  assert.equal(wordProgress(doc.cues[0], 1490), 1)
  assert.deepEqual(parseProject('\uFEFF' + saved), doc)
  assert.deepEqual(parseProject(saved.replaceAll('\n', '\r\n')), doc)
})

test('save projects only explicit fields, excluding filenames, media and device preferences', () => {
  const localSettings = { ...settings, reduced: true, filename: 'local.wav', media: 'local recording', modified: 123 }
  const withExtras = cues.map(cue => ({ ...cue, guide: 'private', notes: 'ignore' }))
  assert.equal(serializeProject(withExtras, localSettings), saved)
  assert.deepEqual(Object.keys(doc.settings).sort(), ['accent', 'bg', 'position', 'size', 'style'])
})

test('rejects invalid JSON, wrong versions, unrecognized fields, bad types and unsupported settings', () => {
  for (const bad of ['', '{', '[]', 'null', 'true', '42', '1'.repeat(maxBytes + 1)]) {
    assert.throws(() => parseProject(bad))
  }
  for (const overrides of [
    { version: 2 }, { version: '1' }, { format: 'other' }, { media: 'extra' },
    { cues: {} }, { cues: [] }, { cues: [null] }, { cues: [1] }, { cues: Array(10001).fill(cues[0]) },
    { settings: [] }, { settings: 'pop' }, { settings: null }
  ]) {
    assert.throws(() => parseProject(JSON.stringify({ ...doc, ...overrides })))
  }
  for (const badSetting of [
    { style: 'unknown' }, { accent: '#123456' }, { size: 41 }, { size: 156 }, { size: '90' },
    { size: 55.5 }, { position: 7 }, { position: 93 }, { position: null }, { bg: 'movie' }, { reduced: true }
  ]) {
    assert.throws(() => parseProject(JSON.stringify({ ...doc, settings: { ...settings, ...badSetting } })))
  }
})

test('invalid timelines, incomplete word timing and non-text captions fail before replacement', () => {
  for (const overrides of [
    { start: -1 }, { start: '1300' }, { start: 1300.7 }, { end: 1300 }, { end: 4200 },
    { end: Number.MAX_SAFE_INTEGER + 1 }, { text: '' }, { text: 4 }, { text: [] },
    { text: 'a\n\nb' }, { text: 'a\rb' }, { text: '\0' }, { text: '\ud800' }, { text: 'x'.repeat(4097) },
    { onsets: null }, { onsets: true }, { onsets: [] }, { onsets: [1300, 1400] },
    { onsets: [1301, 1500, 2000] }, { onsets: [1300, 1700, 1600] }, { onsets: [1300, 1530, 3100] },
    { onsets: [1300, '1500', 1690] }, { onsets: [1300, 1500.2, 1700] }, { filename: 'extra' }
  ]) {
    const bad = { ...doc, cues: [{ ...cues[0], ...overrides }, cues[1]] }
    assert.throws(() => parseProject(JSON.stringify(bad)))
  }
})

test('all available styles, accents and backdrops round-trip at slider bounds', () => {
  for (const style of ['pop', 'marker', 'type', 'echo']) {
    for (const accent of ['#ffe15c', '#ff94d8', '#74f6e2', '#c1a6ff', '#ffffff']) {
      for (const bg of ['dusk', 'green', 'black']) {
        for (const [size, position] of [[42, 8], [155, 92]]) {
          const appearance = { style, accent, bg, size, position }
          const next = parseProject(serializeProject(cues, appearance))
          assert.deepEqual(next.settings, appearance)
        }
      }
    }
  }
})

test('ASS keeps each full phrase while highlighting exactly the active word', () => {
  const ass = serializeAss(cues, settings, () => 110)
  const rows = events(ass)
  assert.equal(rows.length, 6)
  assert.match(ass, /PlayResX: 720\nPlayResY: 1280/)
  for (const line of rows.slice(0, 3)) {
    assert.equal(renderText(line), cues[0].text)
    assert.equal(line.split('&H5CE1FF&').length, 2)
  }
  assert.ok(rows[0].includes('0:00:01.30,0:00:01.49'))
  assert.ok(rows[1].includes('0:00:01.49,0:00:02.68'))
  assert.ok(rows[2].includes('0:00:02.68,0:00:03.10'))
  assert.ok(rows[3].includes('0:00:04.04,0:00:04.36'))
  assert.ok(rows[1].includes('{\\1c&H5CE1FF&}type{\\1c&HFFFFFF&}'))
  assert.ok(rows[3].includes('Icônes,'))
})

test('ASS rounds shared timestamps across an hour and diagnoses collapsed word intervals', () => {
  const item = { start: 3599996, end: 3600196, text: 'One two' }
  const rows = events(serializeAss([item], settings))
  assert.ok(rows[0].includes('1:00:00.00,1:00:00.10'))
  assert.ok(rows[1].includes('1:00:00.10,1:00:00.20'))
  assert.throws(() => serializeAss([{ start: 0, end: 3, text: 'Hi' }], settings), /10 ms/)
  assert.throws(() => serializeAss([{ ...item, onsets: [3599996, 3599997] }], settings), /word 1/)
})

test('ASS uses a contrasting idle color for white and treats user formatting as literal text', () => {
  const sample = [{ start: 0, end: 2000, text: 'A{\\fs80} B\\N C\\h' }]
  const rows = events(serializeAss(sample, { ...settings, accent: '#ffffff', style: 'type' }, () => 80))
  assert.ok(rows[0].includes('\\{\\\u2060fs80\\}'))
  assert.ok(rows[0].includes('B\\\u2060N'))
  assert.ok(rows[0].includes('C\\\u2060h'))
  assert.ok(rows[0].includes('{\\1c&HFFFFFF&}'))
  assert.ok(rows[0].includes('{\\1c&HCEB6BC&}'))
  assert.ok(!rows[0].includes('{\\fs80}'))
})
