'use strict'
const $ = id => document.getElementById(id)
const screenCanvas = $('screen')
const context = screenCanvas.getContext('2d', { alpha: false })
const landscape = dusk()
const options = {
  accent: '#ffe15c', style: 'pop', bg: 'dusk', size: 108, position: 61,
  reduced: matchMedia('(prefers-reduced-motion: reduce)').matches
}
let cues = [
  'Let type breathe.',
  'Push lines apart.',
  'Make one word loud.',
  'Let the others whisper.',
  'That’s visual hierarchy.'
].map((text, i) => ({ start: i * 2000, end: (i + 1) * 2000, text }))
let time = 1500, selected = -1, first = true, editing = -1, frame, epoch
const duration = () => cues[cues.length - 1].end
const short = t => timestamp(Math.floor(t)).replace(/^00:/, '').replace(',', '.').slice(0, -1)

function slider(input) {
  input.style.setProperty('--progress', 100 * (input.value - input.min) / (input.max - input.min) + '%')
}
function draw() {
  const cue = cues[activeIndex(cues, time)]
  paint(context, cue, time, options, landscape)
  screenCanvas.setAttribute('aria-label', cue?.text || 'No active caption')
}
function seek(t) {
  time = Math.min(t, duration())
  $('rhythm').disabled = activeIndex(cues, time) < 0
  $('current').textContent = short(time)
  $('seek').value = Math.floor(time)
  $('seek').setAttribute('aria-valuetext', short(time))
  slider($('seek'))
  const active = activeIndex(cues, time)
  if (active !== selected) {
    $('list').children[selected]?.classList.remove('active')
    selected = active
    const row = $('list').children[active]
    if (row) {
      row.classList.add('active')
      const box = row.getBoundingClientRect()
      const list = $('list').getBoundingClientRect()
      if (box.bottom > list.bottom) $('list').scrollTop += box.bottom - list.bottom + 5
      else if (box.top < list.top) $('list').scrollTop -= list.top - box.top + 5
    }
  }
  draw()
}
function pause() {
  $('guide').pause()
  cancelAnimationFrame(frame)
  frame = null
  $('play').setAttribute('aria-label', 'Play')
  $('play').querySelector('path').setAttribute('d', 'M6 3l15 9-15 9z')
}
function tick(now) {
  seek(Math.max(0, playbackTime(now - epoch)))
  if (time >= duration()) pause()
  else frame = requestAnimationFrame(tick)
}
$('play').onclick = () => {
  if (frame) return pause()
  if (first || time >= duration()) seek(0)
  first = false
  epoch = performance.now() - time
  playGuide(time)
  $('play').setAttribute('aria-label', 'Pause')
  $('play').querySelector('path').setAttribute('d', 'M5 3h5v18H5zM14 3h5v18h-5z')
  frame = requestAnimationFrame(tick)
}
$('seek').oninput = () => { pause(); first = false; seek(+$('seek').value) }

function buildList(t) {
  selected = -1
  $('list').replaceChildren()
  $('count').textContent = cues.length
  $('seek').max = duration()
  $('total').textContent = short(duration())
  cues.forEach((cue, i) => {
    const row = document.createElement('div')
    row.className = 'cue'
    row.innerHTML = '<button class="select"><small></small><strong></strong></button>' +
      '<button class="edit"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 16 17 3l4 4L8 20l-5 1zM14 6l4 4"/></svg></button>'
    row.querySelector('small').textContent = short(cue.start) + ' – ' + short(cue.end) + (cue.onsets ? '  ·  ♫' : '')
    row.querySelector('strong').textContent = cue.text
    row.querySelector('.select').onclick = () => {
      pause()
      first = false
      seek(cue.start)
    }
    const edit = row.querySelector('.edit')
    edit.setAttribute('aria-label', 'Edit caption ' + (i + 1))
    edit.onclick = () => openEditor(i)
    $('list').append(row)
  })
  seek(t)
}
const optionNames = { style: 'style', color: 'accent', bg: 'bg' }
function displaySettings() {
  document.documentElement.style.setProperty('--accent', options.accent)
  for (const [name, key] of Object.entries(optionNames)) {
    for (const button of document.querySelectorAll('[data-' + name + ']')) {
      button.setAttribute('aria-pressed', String(options[key] === button.dataset[name]))
    }
  }
  for (const name of ['size', 'position']) {
    $(name).value = options[name]
    slider($(name))
    $(name + 'Val').textContent = options[name] + (name === 'size' ? ' px' : '%')
  }
}
for (const [name, key] of Object.entries(optionNames)) {
  for (const button of document.querySelectorAll('[data-' + name + ']')) {
    if (name === 'color') button.style.backgroundColor = button.dataset.color
    button.onclick = () => {
      options[key] = button.dataset[name]
      displaySettings()
      draw()
    }
  }
}
for (const name of ['size', 'position']) {
  $(name).oninput = () => {
    options[name] = +$(name).value
    displaySettings()
    draw()
  }
}
displaySettings()

for (const button of document.querySelectorAll('[data-close]')) {
  button.onclick = () => button.closest('dialog').close()
}
function feedback(id, message = '') {
  $(id).querySelector('[role=alert]').textContent = message
}
function openEditor(i) {
  pause()
  editing = i
  $('editorTitle').textContent = i < 0 ? 'Add caption' : 'Edit caption'
  const cue = cues[i] || { start: duration(), end: duration() + 2000, text: '' }
  $('start').value = timestamp(cue.start)
  $('end').value = timestamp(cue.end)
  $('words').value = cue.text
  $('remove').hidden = i < 0 || cues.length === 1
  feedback('editor')
  $('editor').showModal()
}
$('add').onclick = () => openEditor(-1)
$('apply').onclick = () => {
  try {
    const cue = { start: timecode($('start').value), end: timecode($('end').value), text: $('words').value.trim() }
    const old = cues[editing]
    if (old?.onsets && old.start === cue.start && old.end === cue.end &&
        cue.text.split(/\s+/).length === old.onsets.length) cue.onsets = old.onsets
    const next = cues.filter((_, i) => i !== editing)
    next.push(cue)
    cues = validate(next.sort((a, b) => a.start - b.start))
    first = false
    buildList(cue.start)
    $('editor').close()
  } catch (e) { feedback('editor', e.message) }
}
$('remove').onclick = () => {
  if (editing < 0 || cues.length < 2) return
  cues.splice(editing, 1)
  buildList(cues[Math.min(editing, cues.length - 1)].start)
  $('editor').close()
}
$('import').onclick = () => {
  pause()
  feedback('importDialog')
  $('file').value = ''
  $('source').value = ''
  $('importDialog').showModal()
}
$('file').onchange = async () => {
  const file = $('file').files[0]
  if (!file) return
  try { $('source').value = await file.text() }
  catch { feedback('importDialog', 'The file could not be read.') }
}
$('load').onclick = () => {
  try {
    cues = parseSrt($('source').value)
    buildList(cues[0].start)
    $('importDialog').close()
    first = true
  } catch (e) { feedback('importDialog', e.message) }
}
$('save').onclick = () => saveSrt(cues, 'beatcaps.srt')
function saveSrt(items, filename) {
  downloadText(serializeSrt(items), filename)
}
function downloadText(contents, filename, type = 'text/plain') {
  const link = document.createElement('a')
  link.download = filename
  link.href = URL.createObjectURL(new Blob([contents], { type: type + ';charset=utf-8' }))
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 30000)
}

// Keep the preview editable while the exporter is idle. No audio or camera.
let recorder = null, recordingFrame, cancelled, downloadURL
const supported = window.MediaRecorder && screenCanvas.captureStream &&
  ['video/webm;codecs=vp8', 'video/webm;codecs=vp9', 'video/webm'].find(t => MediaRecorder.isTypeSupported(t))
$('export').onclick = () => {
  pause()
  $('key').checked = true
  $('download').hidden = true
  $('record').hidden = false
  $('record').disabled = !supported
  $('progress').hidden = true
  $('status').textContent = supported ? 'Duration ' + short(duration()) : 'WebM recording unavailable in this browser. You can still save the SRT file.'
  $('recordDialog').showModal()
}
function abort() {
  cancelled = true
  cancelAnimationFrame(recordingFrame)
  if (recorder && recorder.state !== 'inactive') recorder.stop()
}
$('recordDialog').oncancel = event => {
  if (recorder) { event.preventDefault(); abort() }
}
$('cancel').onclick = () => recorder ? abort() : $('recordDialog').close()
document.addEventListener('visibilitychange', () => {
  if (document.hidden && recorder) abort()
})
// Streaming WebM often has no duration header. Seeking past the end
// lets the browser find its last frame. This check is advisory only.
function checkRecording(url, expectedMs) {
  const probe = document.createElement('video')
  probe.muted = true
  const timer = setTimeout(() => finish(NaN), 5000)
  function finish(seconds) {
    clearTimeout(timer)
    probe.onerror = probe.onloadedmetadata = probe.onseeked = null
    probe.removeAttribute('src')
    probe.load()
    if (url !== downloadURL || $('download').hidden) return
    const ms = seconds * 1000
    if (!Number.isFinite(ms) || ms <= 0) {
      $('status').textContent = 'Check the clip before use. The browser could not verify its duration.'
    } else if (Math.abs(ms - expectedMs) > Math.max(300, .04 * expectedMs)) {
      $('status').textContent = 'Timing mismatch. The clip measures ' + short(ms) + ' for a ' +
        short(expectedMs) + ' timeline. Retry with fewer apps open or use Project → Save styled ASS.'
    } else {
      $('status').textContent = 'Recording ready. Check word alignment in your editor.'
    }
  }
  probe.onerror = () => finish(NaN)
  probe.onloadedmetadata = () => {
    if (Number.isFinite(probe.duration)) finish(probe.duration)
    else probe.currentTime = 1e9
  }
  probe.onseeked = () => finish(probe.duration)
  probe.src = url
}

$('record').onclick = () => {
  if (!supported || recorder) return
  const output = document.createElement('canvas')
  output.width = 720
  output.height = 1280
  const render = output.getContext('2d', { alpha: false })
  const config = { ...options, bg: $('key').checked ? 'green' : options.bg }
  const chunks = []
  let stream
  function finish() {
    cancelAnimationFrame(recordingFrame)
    stream?.getTracks().forEach(track => track.stop())
    recorder = null
    $('cancel').textContent = 'Close'
    $('key').disabled = false
    $('record').disabled = false
    $('progress').hidden = true
  }
  try {
    stream = output.captureStream(30)
    recorder = new MediaRecorder(stream, { mimeType: supported, videoBitsPerSecond: 6000000 })
    let start
    recorder.ondataavailable = event => {
      if (!event.data.size) return
      chunks.push(event.data)
      if (!start) start = performance.now()
    }
    recorder.onerror = () => { cancelled = true }
    recorder.onstop = () => {
      finish()
      if (cancelled || !chunks.length || chunks.reduce((n, chunk) => n + chunk.size, 0) <= 128) {
        $('status').textContent = 'Recording stopped without a file. Keep this tab visible and try again.'
        return
      }
      if (downloadURL) URL.revokeObjectURL(downloadURL)
      downloadURL = URL.createObjectURL(new Blob(chunks, { type: 'video/webm' }))
      $('download').href = downloadURL
      $('download').hidden = false
      $('record').hidden = true
      $('status').textContent = 'Checking the recording duration…'
      checkRecording(downloadURL, duration())
    }
    cancelled = false
    $('record').disabled = true
    $('key').disabled = true
    $('cancel').textContent = 'Stop'
    $('progress').max = duration()
    $('progress').value = 0
    $('progress').hidden = false
    $('status').textContent = 'Recording…'
    // The encoder can take several frames to warm up on slower devices.
    // Keep painting time zero until the recorder starts emitting media.
    const requested = performance.now()
    recorder.start(40)
    function recordFrame() {
      if (!start && performance.now() - requested > 8000) { abort(); return }
      const t = start ? performance.now() - start : 0
      if (t >= duration()) { recorder.stop(); return }
      paint(render, cues[activeIndex(cues, t)], t, config, landscape)
      $('progress').value = t
      recordingFrame = requestAnimationFrame(recordFrame)
    }
    recordFrame()
  } catch {
    finish()
    $('status').textContent = 'This browser could not start the encoder. Try another browser or save the SRT.'
  }
}
buildList(time)

// A project is only applied after complete validation and an explicit choice.
// A stale read must never overwrite a later file selection or a closed panel.
const projectDialog = $('projectDialog')
let pendingProject, readId = 0
function projectMessage(message = '', error = false) {
  $('projectStatus').textContent = error ? '' : message
  feedback('projectDialog', error ? message : '')
}
function clearCandidate() {
  readId++
  pendingProject = null
  $('projectFile').value = ''
  $('restorePanel').hidden = true
  $('restorePreview').textContent = ''
  $('assPanel').hidden = false
  projectMessage()
}
function projectSummary(items) {
  const count = items.length
  const timed = items.filter(item => item.onsets).length
  return count + (count === 1 ? ' caption' : ' captions') + ' · ' +
    timed + ' hand-timed · ' + short(items.at(-1).end)
}
function previewAss() {
  const item = cues[selected] || cues[0]
  const current = selected < 0 ? 0 : Math.floor(wordProgress(item, time))
  const preview = $('assPreview')
  preview.replaceChildren()
  preview.style.color = options.accent === '#ffffff' ? '#bcb6ce' : '#ffffff'
  preview.style.fontFamily = options.style === 'type' ? 'monospace' : 'Arial, sans-serif'
  let i = 0
  for (const part of item.text.split(/(\s+)/)) {
    if (!part.trim()) { preview.append(part); continue }
    const token = document.createElement('span')
    token.textContent = part
    if (i++ === current) token.style.color = options.accent
    preview.append(token)
  }
}
$('project').onclick = () => {
  pause()
  clearCandidate()
  $('projectSummary').textContent = projectSummary(cues)
  previewAss()
  projectDialog.showModal()
}
projectDialog.onclose = clearCandidate
$('saveProject').onclick = () => {
  try {
    downloadText(BeatcapsFiles.serializeProject(cues, options), 'beatcaps.json', 'application/json')
    projectMessage('Project download requested.')
  } catch (e) { projectMessage(e.message, true) }
}
$('openProject').onclick = () => $('projectFile').click()
$('projectFile').onchange = async () => {
  const file = $('projectFile').files[0]
  if (!file) return
  clearCandidate()
  const request = readId
  projectMessage('Checking the project…')
  try {
    if (file.size > BeatcapsFiles.maxBytes) throw new Error('Choose a project of 8 MiB or less.')
    const bytes = await file.arrayBuffer()
    if (request !== readId || !projectDialog.open) return
    const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes)
    const parsed = BeatcapsFiles.parseProject(text)
    pendingProject = parsed
    $('restoreSummary').textContent = projectSummary(parsed.cues)
    $('restorePreview').textContent = parsed.cues[0].text
    $('restorePanel').hidden = false
    $('assPanel').hidden = true
    projectMessage()
    $('rejectProject').focus()
  } catch (e) {
    if (request !== readId || !projectDialog.open) return
    projectMessage(e instanceof TypeError ? 'Use a UTF-8 JSON file.' : e.message, true)
  }
}
$('rejectProject').onclick = () => {
  clearCandidate()
  $('openProject').focus()
}
$('restoreProject').onclick = () => {
  if (!pendingProject) return
  pause()
  // Keep the current device's reduced-motion preference.
  Object.assign(options, pendingProject.settings)
  cues = pendingProject.cues
  displaySettings()
  first = true
  buildList(cues[0].start)
  forgetGuide('Add guide audio to hear the beat as you tap.')
  if (downloadURL) {
    URL.revokeObjectURL(downloadURL)
    downloadURL = null
    $('download').removeAttribute('href')
  }
  $('splitStatus').textContent = 'Project loaded. Word timing and style restored.'
  projectDialog.close()
}
$('saveAss').onclick = () => {
  try {
    const probe = document.createElement('canvas').getContext('2d')
    const font = options.style === 'type' ? '"Courier New", monospace' : 'Arial, sans-serif'
    probe.font = 'bold ' + options.size + 'px ' + font
    const ass = BeatcapsFiles.serializeAss(cues, options, word => probe.measureText(word).width)
    downloadText(ass, 'beatcaps.ass')
    projectMessage('ASS download requested. Timing is rounded to 10 ms.')
  } catch (e) { projectMessage(e.message, true) }
}
