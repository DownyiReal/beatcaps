const test = require('node:test')
const assert = require('node:assert/strict')
const { parseSrt, serializeSrt, timecode, timestamp, activeIndex, validate } = require('./srt.js')

const sample = [
  { start: 200, end: 2100, text: 'First line\nSecond line' },
  { start: 3200, end: 4600, text: 'Hello, café!' }
]

test('SRT preserves Unicode, multi-line text, milliseconds and gaps', () => {
  const windowsText = '\ufeff' + serializeSrt(sample).replaceAll('\n', '\r\n')
  assert.deepEqual(parseSrt(windowsText), sample)
  assert.deepEqual(parseSrt('00:00:00.000 --> 00:00:01.100\nTest'), [{ start: 0, end: 1100, text: 'Test' }])
})

test('malformed, reversed or overlapping intervals fail', () => {
  assert.throws(() => parseSrt('1\n00:00:00,000 --> 00:00:01,000'))
  assert.throws(() => parseSrt('broken'))
  assert.throws(() => parseSrt('00:00:04,000 --> 00:00:01,000\nNo'))
  assert.throws(() => validate([sample[0], { ...sample[1], start: 2099 }]))
  assert.throws(() => validate([]))
  assert.throws(() => timecode('00:90:10,100'))
})

test('active captions include their start and exclude their end', () => {
  assert.deepEqual([0, 199, 200, 2099, 2100, 3199, 3200, 4600].map(t => activeIndex(sample, t)),
    [-1, -1, 0, 0, -1, -1, 1, -1])
})

test('timestamps round-trip at minute and hour boundaries', () => {
  for (const t of [0, 1, 59999, 60000, 3599999, 3600000, 86399999, 360000022]) {
    assert.equal(timecode(timestamp(t)), t)
  }
})

const { wordBoundaries, wordProgress, splitWords } = require('./srt.js')
test('tap timing propagates to animation and word SRT without affecting ordinary SRT', () => {
  const cue = { start: 1300, end: 3100, text: 'Let type\nbreathe.', onsets: [1300, 1490, 2680] }
  assert.deepEqual(wordBoundaries(cue), [1300, 1490, 2680, 3100])
  assert.equal(wordProgress(cue, 1395), .5)
  assert.equal(wordProgress(cue, 1490), 1)
  assert.equal(wordProgress(cue, 2680), 2)
  assert.deepEqual(parseSrt(serializeSrt(splitWords([cue]))), [
    { start: 1300, end: 1490, text: 'Let' },
    { start: 1490, end: 2680, text: 'type' },
    { start: 2680, end: 3100, text: 'breathe.' }
  ])
  assert.equal(parseSrt(serializeSrt([cue])).length, 1)
})

test('splitting evenly divides time, keeps white-space boundaries and preserves gaps', () => {
  const split = splitWords(sample)
  assert.equal(split[0].start, 200)
  assert.equal(split[3].end, 2100)
  assert.equal(split[4].start, 3200)
  assert.equal(split.at(-1).end, 4600)
  const tiny = { start: 1, end: 6, text: 'a b c' }
  assert.deepEqual(splitWords([tiny]).map(x => x.end), [3, 4, 6])
  assert.throws(() => splitWords([{ ...tiny, end: 3 }]))
  assert.throws(() => wordBoundaries({ ...tiny, onsets: [1, 3, 3] }))
  assert.throws(() => wordBoundaries({ ...tiny, onsets: [1, 3, 6] }))
})
