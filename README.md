# Beatcaps

Time words by tapping along with a voice track. Keep the whole phrase on screen with a moving highlight, export individual words as SRT or record a green-screen overlay. Beatcaps works offline and saves editable projects as small JSON files.

[**Try Beatcaps online**](https://downyireal.github.io/DownyiReal/tools/beatcaps.html) · [Download ZIP](https://github.com/DownyiReal/beatcaps/archive/refs/heads/main.zip) · [MIT license](LICENSE) · Works offline

<picture>
  <source media="(prefers-reduced-motion: no-preference)" srcset="demo.webp">
  <img src="preview.jpg" alt="Beatcaps with a vertical sunset illustration and a highlighted caption" width="100%">
</picture>

Open `index.html` in a recent browser. Everything runs locally using Canvas and the Web Media APIs. No account, dependencies or build step.

## Make your first overlay

1. Play the 10-second example or select **Import SRT** to load a UTF-8 file or paste text. Import replaces the current captions.
2. Select a cue to seek, use the pencil to edit it or **+** to add one. Choose a style, accent color, font size and vertical position. The editor wraps and shrinks text to fit. Short phrases work best.
3. Choose **Project → Save project** to keep your work. On a narrow screen, look for the folder icon. The editor keeps unsaved changes in memory until you leave the page.
4. Choose **Export WebM → Record**, keep the tab visible and download the result when recording finishes.
5. Put the WebM on a track above your footage, align the start to zero and remove green using a chroma key. To keep the Dusk illustration or black background, select it and clear the green-screen checkbox before recording.

## Come back to an edit

**Project → Save project** downloads `beatcaps.json`. It includes the caption text, original phrase grouping, timings down to the millisecond, style preset, accent, size, vertical position and backdrop. The guide recording, original filenames, media metadata and device preferences stay out of the file.

Choose **Project → Open JSON** and review the first caption and duration. **Open project** replaces the current edit and disconnects the guide audio. You can save the current edit before switching. Reattach your recording with the music note. An invalid file or a canceled selection leaves your work intact.

## Time a line by ear

1. Use the **music note** to open a local recording. The editor uses the browser's audio decoder. If the file contains video, only its audio is used. Your guide stays local and is excluded from all exports. Click the note again to remove it.
2. Select a caption and choose **Tap word timing**. Press **Space** or tap the large pad when you want to start. The first word always begins at the caption start. Keep tapping once for each following word. The guide starts at the same timestamp as the caption.
3. **Preview** to check the rhythm. Select a word and drag the onset slider, or use its arrow keys for one-millisecond adjustments. **Reset** redistributes time evenly. **Apply** commits the word starts. Closing without applying discards this take.
4. **Save word-by-word SRT** writes one interval per word, including untouched cues using even spacing. **Save SRT** keeps the original phrase grouping and intentionally omits word starts. WebM uses word timing while keeping multi-word lines together.

Without a guide, tap to a silent clock. For a one-word caption, edit the caption's start or end directly. Changing the word count or cue boundaries resets that cue's custom rhythm. Reimporting a word SRT gives individual cues. Open your JSON project to recover phrase groups and the word timing inside them.

## Highlight the active word with FFmpeg

**Project → Save styled ASS** exports a transparent subtitle track. Each interval shows the complete caption in its original case, with just the current word in the chosen accent color. The track uses your size and vertical position on a 720 × 1280 reference canvas. The editor uses plain colored text for this format. Choose WebM to retain animated effects and the backdrop.

To burn subtitles into a vertical MP4, put the input and `beatcaps.ass` in the same folder and run this with an FFmpeg build that includes libass and libx264.

```sh
ffmpeg -i input.mp4 -vf "ass=beatcaps.ass" -c:v libx264 -crf 18 -c:a copy captioned.mp4
```

ASS rounds word boundaries to 10 ms. If rounding would hide a word, the editor identifies its caption and word number so you can adjust the timing. Installed fonts can change the appearance. Each word creates a full-phrase event, so split very long captions before export.

## Format and limits

- Project version 1 uses UTF-8 JSON with a `format` of `beatcaps`, a numeric `version`, `settings` and `cues`. The loader checks supported fields, editor bounds, non-overlapping caption intervals and word starts before opening. Limits are 8 MiB per project, 10,000 captions and 4,096 UTF-16 code units per caption. Styled ASS output is limited to 32 MiB.
- Plain-text SRT, chronological, non-overlapping cues. Cue numbers are optional and regenerated on export. Inline formatting tags are treated as literal text. Timing uses milliseconds. Gaps are preserved.
- Words are separated by whitespace. Untimed cues distribute their duration evenly. There is no speech recognition. Playback uses the local media clock while the guide is playing. Bluetooth latency or slow decoding may affect what you hear. Use the onset slider for corrections.
- WebM is silent 720 × 1280 video with a solid backdrop, recorded in real time at up to 30 fps. It requires a browser supporting Canvas capture and WebM recording. VP8 is preferred. Unsupported browsers can still edit and save SRT.
- Encoding load and browser scheduling can affect duration, frame rate and sync, especially on very short clips. The browser checks the clip length when it can read the last frame. Check individual word alignment in your editor. For accurate timing under heavy load, render the ASS track with FFmpeg. Hiding the tab cancels recording. The editor keeps the recording in memory, so use short clips.
- Reduced-motion preferences suppress the extra bounce and word reveal. The highlight still follows playback.

## Reuse the parser and exporters

```js
const { parseSrt, activeIndex, serializeSrt } = require('./srt.js')

const cues = parseSrt('1\n00:00:00,000 --> 00:00:02,000\nLet type breathe.')
console.log(activeIndex(cues, 1500)) // 0
console.log(activeIndex(cues, 2000)) // -1
console.log(serializeSrt(cues))
```

For custom word timing, add an `onsets` array with one absolute start time per word in milliseconds. The first must match the cue start and subsequent times must strictly increase before its end.

```js
const { parseProject, serializeProject, serializeAss } = require('./project.js')
const { splitWords } = require('./srt.js')

const captions = [{ start: 0, end: 2000, text: 'Let type breathe.', onsets: [0, 340, 890] }]
const settings = { style: 'pop', accent: '#ffe15c', size: 108, position: 61, bg: 'dusk' }
const project = parseProject(serializeProject(captions, settings))
console.log(splitWords(project.cues))
console.log(serializeAss(project.cues, project.settings))
```

The browser measures text with Canvas. In Node, `serializeAss` estimates glyph width or accepts an optional third argument, a function returning the rendered width in pixels of one word at the requested size.

Run `node --test` with Node.js 20+ for file round trips, validation, timing and subtitle formatting tests. The canvas renderer lives in `render.js`, tap timing and guide playback in `rhythm.js`, and the editor and recorder in `studio.js`.
