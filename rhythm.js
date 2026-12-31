'use strict'

// Optional soundtrack for rehearsal. Only local Blob URLs are accepted.
// The export canvas never captures the audio element.
const guide = $('guide')
let guideURL, guideOffset = 0
function forgetGuide(message) {
  guide.pause()
  guide.onerror = null
  guide.onloadedmetadata = null
  guide.removeAttribute('src')
  guide.load()
  guideOffset = 0
  if (guideURL) URL.revokeObjectURL(guideURL)
  guideURL = null
  $('guideStatus').textContent = message
  $('guideButton').setAttribute('aria-pressed', 'false')
  $('guideButton').title = 'Add local guide audio'
  $('guideButton').setAttribute('aria-label', $('guideButton').title)
}
$('guideButton').onclick = () => {
  pause()
  if (guideURL) forgetGuide('Guide removed. Add audio to hear the beat as you tap.')
  else $('guideFile').click()
}
$('guideFile').onchange = () => {
  const file = $('guideFile').files[0]
  if (!file) return
  $('guideFile').value = ''
  guideURL = URL.createObjectURL(file)
  $('guideStatus').textContent = 'Opening local audio…'
  guide.src = guideURL
  guide.onloadedmetadata = () => {
    $('guideButton').setAttribute('aria-pressed', 'true')
    $('guideButton').title = 'Remove guide audio'
    $('guideButton').setAttribute('aria-label', $('guideButton').title)
    $('guideStatus').textContent = 'Guide loaded. Click the note to remove it. Exports stay silent.'
  }
  guide.onerror = () => {
    if (guideURL) forgetGuide('Audio unavailable. Choose a file your browser can play.')
  }
}
// Read the actual media clock when available. Starting an audio decoder
// can take several frames, especially on a mobile browser.
function playbackTime(wallTime) {
  if (guideURL && !guide.paused && Number.isFinite(guide.currentTime)) {
    const mediaTime = guide.currentTime * 1000
    guideOffset = mediaTime - wallTime
    return mediaTime
  }
  return wallTime + guideOffset
}
function playGuide(t) {
  guideOffset = 0
  if (!guideURL || !guide.readyState || guide.duration * 1000 <= t) return
  guide.currentTime = t / 1000
  guide.play().catch(e => {
    if (e.name !== 'AbortError') $('guideStatus').textContent = 'Could not play guide audio.'
  })
}
$('split').onclick = () => {
  try {
    const words = splitWords(cues)
    saveSrt(words, 'beatcaps-words.srt')
    $('splitStatus').textContent = 'Exported ' + words.length + ' timed words.'
  } catch (e) { $('splitStatus').textContent = e.message }
}

const rhythmDialog = $('rhythmDialog')
const fine = $('fine')
const tap = $('tap')
let cue, words, marks, draft, wordIndex, mode, startTime, clockFrame, flash
function highlight(i) {
  for (const [j, button] of Array.from($('rhythmWords').children).entries()) {
    button.setAttribute('aria-pressed', String(i === j))
  }
  const button = $('rhythmWords').children[i]
  if (button) {
    const list = $('rhythmWords')
    const a = button.getBoundingClientRect(), b = list.getBoundingClientRect()
    if (a.bottom > b.bottom) list.scrollTop += a.bottom - b.bottom + 5
    else if (a.top < b.top) list.scrollTop -= b.top - a.top + 5
  }
}
function renderMarks() {
  $('ticks').replaceChildren()
  const starts = mode === 'record' ? draft : marks
  starts.forEach((start, i) => {
    const mark = document.createElement('i')
    if (i === wordIndex) mark.className = 'current'
    mark.style.left = 100 * (start - cue.start) / (cue.end - cue.start) + '%'
    $('ticks').append(mark)
  })
}
function showTime(t) {
  $('beatProgress').style.width = 100 * (t - cue.start) / (cue.end - cue.start) + '%'
}
function selectWord(i) {
  wordIndex = i
  highlight(i)
  showTime(marks[i])
  renderMarks()
  fine.min = i > 0 ? marks[i - 1] + 1 : cue.start
  fine.max = (marks[i + 1] ?? cue.end) - 1
  fine.value = marks[i]
  $('fineLabel').textContent = '“' + words[i] + '” onset'
  $('fineValue').textContent = '+' + (marks[i] - cue.start) + ' ms'
  fine.disabled = i === 0 || +fine.max === +fine.min
  if (fine.disabled) fine.style.setProperty('--progress', '0%')
  else slider(fine)
}
function stopRhythm() {
  guide.pause()
  cancelAnimationFrame(clockFrame)
  mode = ''
}
function refresh(message) {
  stopRhythm()
  $('beatStatus').textContent = message
  $('review').textContent = 'Preview'
  for (const id of ['equal', 'commitTiming']) $(id).disabled = false
  tap.disabled = words.length === 1
  tap.textContent = tap.disabled ? 'Single word' : 'Start · ' + words[0]
  selectWord(wordIndex)
}
function clock(now) {
  if (!mode) return
  const t = Math.max(cue.start, playbackTime(cue.start + now - startTime))
  if (t >= cue.end) {
    refresh(mode === 'record' ? 'Missed a word. Try again or move word starts manually.' : 'Choose a word to fine-tune its start.')
    return
  }
  showTime(t)
  if (mode === 'review') {
    const i = marks.findLastIndex(start => start <= t)
    if (wordIndex !== i) { wordIndex = i; highlight(i); renderMarks() }
  }
  clockFrame = requestAnimationFrame(clock)
}
function begin(action) {
  stopRhythm()
  mode = action
  wordIndex = 0
  draft = [cue.start]
  $('beatStatus').textContent = action === 'record' ? 'Tap once when each next word begins.' : 'Playing this cue.'
  $('review').textContent = 'Stop'
  tap.disabled = action === 'review'
  if (action === 'record') tap.textContent = 'Tap · ' + words[1]
  for (const id of ['equal', 'commitTiming', 'fine']) $(id).disabled = true
  highlight(0)
  renderMarks()
  playGuide(cue.start)
  startTime = performance.now()
  clock(startTime)
}
function tapWord() {
  if (tap.disabled) return
  clearTimeout(flash)
  tap.classList.add('pulse')
  flash = setTimeout(() => tap.classList.remove('pulse'), 110)
  if (mode !== 'record') return begin('record')
  const t = Math.round(playbackTime(cue.start + performance.now() - startTime))
  if (t >= cue.end) return refresh('The caption ended. Start again to retry.')
  if (t <= draft.at(-1)) return
  draft.push(t)
  wordIndex = draft.length - 1
  if (draft.length === words.length) {
    marks = draft.slice()
    refresh('All words timed. Preview or adjust a word before applying.')
    return
  }
  renderMarks()
  highlight(wordIndex)
  tap.textContent = 'Tap · ' + words[draft.length]
}

$('rhythm').onclick = () => {
  if (selected < 0) return
  pause()
  cue = cues[selected]
  words = cue.text.trim().split(/\s+/)
  if (cue.end - cue.start < words.length) {
    $('guideStatus').textContent = 'Extend this caption. Each word needs at least one millisecond.'
    return
  }
  marks = wordBoundaries(cue).slice(0, -1).map(Math.round)
  $('rhythmWords').replaceChildren()
  for (const [i, text] of words.entries()) {
    const button = document.createElement('button')
    button.textContent = text
    button.onclick = () => {
      wordIndex = i
      refresh(i ? 'Move the slider to adjust this word.' : 'The first word starts with the caption. Edit the caption to move it.')
    }
    $('rhythmWords').append(button)
  }
  $('beatStart').textContent = timestamp(cue.start)
  $('beatEnd').textContent = timestamp(cue.end)
  wordIndex = Math.min(1, words.length - 1)
  refresh(words.length === 1 ? 'One word fills this caption. Add words in the caption editor.' :
    'Or select a word and adjust its start with the slider.')
  rhythmDialog.showModal()
  if (!tap.disabled) tap.focus()
}
tap.onclick = tapWord
rhythmDialog.onkeydown = event => {
  if (event.code !== 'Space' || event.altKey || event.metaKey || event.ctrlKey) return
  // Space on another button still activates that button by keyboard.
  if (event.target !== tap && event.target instanceof HTMLButtonElement && mode !== 'record') return
  event.preventDefault()
  if (!event.repeat) tapWord()
}
rhythmDialog.onclose = stopRhythm
$('rhythmClose').onclick = () => rhythmDialog.close()
$('review').onclick = () => mode ? refresh('Stopped. Previous timing preserved.') : begin('review')
$('equal').onclick = () => {
  marks = wordBoundaries({ ...cue, onsets: undefined }).slice(0, -1).map(Math.round)
  wordIndex = Math.min(1, words.length - 1)
  refresh('Even spacing restored. Apply to keep the change.')
}
fine.oninput = () => {
  if (!wordIndex || mode) return
  marks[wordIndex] = +fine.value
  selectWord(wordIndex)
}
$('commitTiming').onclick = () => {
  cue.onsets = marks.slice()
  first = false
  buildList(cue.start)
  rhythmDialog.close()
  $('splitStatus').textContent = 'Timing applied. Save a project to keep it.'
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden && mode) refresh('Timing stopped while the tab was hidden.')
})
