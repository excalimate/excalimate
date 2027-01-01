---
name: excalimate-cli
description: Build animated Excalidraw diagrams and render them to MP4, WebM or GIF from the command line, with no MCP server and no browser clicks. Use when asked for an animated diagram, animated graph, flowchart or architecture video, a diagram GIF, an .excanim project, or when Excalimate is mentioned.
---

# Excalimate CLI

`scripts/excalimate.mjs` is a CLI with two commands:

- `build`: spec to `.excanim`. Runs the `@excalimate/mcp-server` tools in-process (same element normalizer, action compiler and V2 validation) with no port and no sessions.
- `export`: `.excanim` to `.mp4`, `.webm` or `.gif`. Drives the Excalimate app in headless Google Chrome and saves the download. `--app <url>` picks the app, default https://app.excalimate.com.

Paths are relative to this skill's directory.

## Setup

Run `scripts/setup.sh` before first use and after pulling. It is safe to run again.

- Inside the excalimate repo, it installs the workspace once and rebuilds the local `mcp-server` every run, so `build` uses local code.
- Copied outside the repo, it installs the published packages into `scripts/node_modules`.

Export needs Google Chrome. With the default `--app` it also needs network access. To test local app changes, run `npm run dev` at the repo root and pass the dev server URL, for example `--app http://localhost:5173`.

## Quick start

```bash
scripts/excalimate.mjs build scripts/example.mjs -o /tmp/flow.excanim
scripts/excalimate.mjs export /tmp/flow.excanim -o /tmp/flow.mp4
```

## Workflow

1. Write a spec module. Start from a copy of `scripts/example.mjs` and import the helpers by absolute path: `import { node, arrow, text, backdrop, TONES } from "<skill dir>/scripts/lib.mjs"`.
2. Build, then read the report:
   - `validate:` must say `Project is valid V2`.
   - `t=0:` lists the elements inside the frame with opacity above 1% at time 0. The backdrop and arrows waiting on a `draw` action appear there because the check ignores draw progress. Any other listed element shows from the first frame.
   - `warning:` lines name elements that show earlier than their actions suggest.
3. Export. On failure the CLI prints the path of a screenshot of the app.
4. Look at frames before you report success:
   ```bash
   ffmpeg -v error -y -ss 0.1 -i out.mp4 -frames:v 1 start.png
   ffmpeg -v error -y -sseof -0.1 -i out.mp4 -frames:v 1 end.png
   ```
   Read both PNGs. The start frame shows only what should be there at the start, no text is clipped, and the end frame is complete.

## Spec

```js
export default {
  name: 'Request flow',
  elements: [],
  actions: [],
  camera: { x: 960, y: 540, width: 1920, aspectRatio: '16:9' },
  holdMs: 2500,
};
```

`camera` and `holdMs` are optional; the values above are the defaults, and any `camera` field you leave out keeps its default. `x` and `y` are the frame centre. The frame height is `width` divided by the aspect ratio, so the default frame covers 0..1920 by 0..1080. Aspect ratios: `16:9`, `4:3`, `1:1`, `3:2`. For another ratio, lay out inside the new frame and size the backdrop to it, for example `camera: { aspectRatio: '4:3', y: 720 }` with `backdrop(1920, 1440)`.

The default export can also be a function that returns the spec. A `.json` file with the same shape also works.

### lib.mjs helpers

- `backdrop(w, h, color?)`: solid full-frame rectangle for a dark video. Put it first in `elements`.
- `text(id, content, cx, top, { size, color, align })`: sizes the box generously so the app does not clip glyphs. Use `\n` for line breaks.
- `node(id, { x, y, w, h, title, detail?, tone?, dashed?, titleSize?, detailSize? })`: rounded box with a centred title and detail. Returns `{ elements, ids, box, cx, cy }`. Spread `elements` into the scene and pass `ids` to an action.
- `arrow(id, from, to, { via?, fromSide?, toSide?, dashed?, color? })`: arrow bound to two nodes. `via: [[x, y]]` points make an elbow.
- `TONES`: `blue`, `purple`, `green`, `yellow`, `orange`, `pink`, `gray`, each a `{ stroke, fill }` pair for dark backgrounds.

### Actions

Shape: `{ type, targetIds, timing?, easing?, parameters? }`. Actions run in list order. The CLI fills in `timing` (`{ startMs: 0, durationMs, staggerMs: 0, startMode: "afterPrevious" }`), and the action compiler fills in `id` and `easing`. A partial `timing` object is merged into the defaults.

- `fade`: opacity 0 to 1.
- `fade` also takes `parameters: { from, to }`, for example `{ from: 1, to: 0 }` to fade out.
- `pop`: scale 0.8 to 1 only. The CLI adds a `withPrevious` fade for the targets that no other action fades, so they start hidden.
- `slide`: translation only, `parameters: { direction: "left" | "right" | "up" | "down", distance }`, default 100. The CLI adds a fade the same way as for `pop`.
- `draw`: strokes draw on. Use for arrows and lines.
- `sequence`: staggered reveal, `parameters: { property: "opacity" }` and `timing.staggerMs`.
- `cameraMove`: pans and zooms the camera. `targetIds` defaults to the camera. `parameters: { x, y, scale }`, all optional. `x` and `y` move the camera by that many scene units from the frame centre, so positive `x` pans right. `scale` grows the frame from 1: `2` zooms out to twice the area, `0.5` zooms in.

`startMode`: `afterPrevious` starts when the previous action ends, `withPrevious` starts with it, and `absolute` starts at `startMs`.

## Pitfalls

- Elements with no reveal action are visible from t=0. `fade` and `draw` hold their first keyframe, so their targets stay hidden until the action starts.
- Action ids must be unique. Leave `id` out to get a generated one.
- Each element takes at most one action per property: opacity (`fade`), scale (`pop`), position (`slide`) and draw progress (`draw`). A fade-in followed by a fade-out on the same element, or a second `pop` for emphasis, fails the build with `both manage <property>`.
- Camera moves can show canvas beyond the backdrop. Size `backdrop` to cover everything the camera reaches.
- Keep text at `fontFamily: 2`, the CLI default. Excalifont (`5`) renders as a serif fallback in video export.
- Do not hand-size text boxes. Narrow boxes clip text in the app. Use `text()` or `node()`.
- No animated SVG: the app refuses it for scenes over its complexity budget.
- GIF exports 800 px wide (800×450 at 16:9). Use MP4 or WebM for full resolution.
- Each build starts from an empty project, so nothing carries over between specs.
