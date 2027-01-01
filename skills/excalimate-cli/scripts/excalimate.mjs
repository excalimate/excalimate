#!/usr/bin/env node
import { readFileSync, writeFileSync } from 'node:fs';
import { basename, extname, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';

const USAGE = `Usage:
  excalimate build <spec.mjs|spec.json> [-o out.excanim]
  excalimate export <project.excanim> [-o out.mp4|out.webm|out.gif] [--app <url>]
Spec format, actions and setup: SKILL.md in the skill directory.`;

const DURATION_MS = { fade: 450, pop: 420, slide: 450, draw: 380 };
const CAMERA_TARGET = '__camera_frame__';
const DEFAULT_CAMERA = { x: 960, y: 540, width: 1920, aspectRatio: '16:9' };
const EXPORT_TIMEOUT_MS = 10 * 60 * 1000;
const FORMATS = { '.mp4': 'MP4', '.webm': 'WebM', '.gif': 'GIF' };

const withDefaults = (action) => ({
  ...action,
  targetIds: action.targetIds ?? (action.type === 'cameraMove' ? [CAMERA_TARGET] : undefined),
  timing: {
    startMs: 0,
    durationMs: DURATION_MS[action.type] ?? 600,
    staggerMs: 0,
    startMode: 'afterPrevious',
    ...action.timing,
  },
});

const managesOpacity = (action) =>
  action.type === 'fade' ||
  (action.type === 'sequence' && (action.parameters?.property ?? 'opacity') === 'opacity');

function completeActions(drafts) {
  const actions = drafts.map(withDefaults);
  const opacityOwners = new Map(
    actions
      .filter(managesOpacity)
      .flatMap((action) => (action.targetIds ?? []).map((id) => [id, action])),
  );
  const fadedIn = new Set();
  return actions.flatMap((action) => {
    if (!['pop', 'slide'].includes(action.type)) return [action];
    const hidden = (action.targetIds ?? []).filter((id) => {
      const owner = opacityOwners.get(id);
      const ownerStart = owner?.parameters?.from ?? 0;
      if (ownerStart !== 0)
        console.warn(
          `warning: ${id} shows from t=0: its opacity comes from ${owner.id ?? owner.type}, which starts at ${ownerStart}`,
        );
      return !owner && !fadedIn.has(id);
    });
    if (!hidden.length) return [action];
    hidden.forEach((id) => fadedIn.add(id));
    const fade = {
      type: 'fade',
      targetIds: hidden,
      timing: { ...action.timing, startMs: 0, startMode: 'withPrevious' },
    };
    return [action, fade];
  });
}

const visibleIds = (report) =>
  report
    .split('\n')
    .filter((line) => line.includes('✅'))
    .map((line) => line.slice(0, line.indexOf(':')));

async function loadSpec(path) {
  if (extname(path) === '.json') return JSON.parse(readFileSync(path, 'utf8'));
  const { default: spec } = await import(pathToFileURL(path).href);
  return typeof spec === 'function' ? spec() : spec;
}

async function build(input, output = input.replace(/\.(m?js|json)$/, '') + '.excanim') {
  const spec = await loadSpec(input);
  const actions = completeActions(spec.actions ?? []);
  const [{ Client }, { InMemoryTransport }, { createServer }, { serializeServerState }] =
    await Promise.all([
      import('@modelcontextprotocol/sdk/client/index.js'),
      import('@modelcontextprotocol/sdk/inMemory.js'),
      import('@excalimate/mcp-server/dist/server.js'),
      import('@excalimate/mcp-server/dist/state.js'),
    ]);
  const server = createServer({
    save: async () => {},
    load: async () => null,
    list: async () => [],
  });
  const client = new Client({ name: 'excalimate-cli', version: '1.0.0' });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  await server.connect(serverTransport);
  await client.connect(clientTransport);
  const call = async (name, args = {}) => {
    const result = await client.callTool({ name, arguments: args });
    const text = result.content.map((part) => part.text).join('\n');
    if (result.isError) throw new Error(`${name}: ${text}`);
    return text;
  };
  const state = () => server.stateContext.getState();

  await call('create_scene', {
    elements: spec.elements.map((element) =>
      element.type === 'text' ? { fontFamily: 2, ...element } : element,
    ),
  });
  Object.assign(state().playback.cameraFrame, DEFAULT_CAMERA, spec.camera);
  if (actions.length) await call('upsert_action_sequence', { sequence: { actions } });
  const lastKeyframeMs = Math.max(
    0,
    ...state().timeline.tracks.flatMap((track) => track.keyframes.map((k) => k.time)),
  );
  const holdMs = spec.holdMs ?? 2500;
  await call('set_clip_range', { start: 0, end: lastKeyframeMs + holdMs });
  const validation = await call('validate_project');
  const visibleAtStart = await call('items_visible_in_camera', { time: 0 });
  state().metadata.name = spec.name ?? basename(output, '.excanim');
  writeFileSync(output, serializeServerState(state()));
  await client.close();
  console.log(`${output}
${spec.elements.length} elements, ${actions.length} actions, ${lastKeyframeMs} ms + ${holdMs} ms hold
validate: ${validation.split('\n')[0]}
t=0: ${visibleAtStart.split('\n')[0]} ${visibleIds(visibleAtStart).join(', ')}`);
}

async function exportVideo(input, output = input.replace(/\.excanim$/, '') + '.mp4', { app }) {
  const format = FORMATS[extname(output)];
  if (!format)
    throw new Error(`unsupported output ${extname(output)}; use ${Object.keys(FORMATS).join(' ')}`);
  const { chromium } = await import('playwright-core');
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  const page = await browser.newPage({
    acceptDownloads: true,
    viewport: { width: 1600, height: 1000 },
  });
  try {
    await page.goto(app);
    await page
      .getByRole('button', { name: 'Use required only' })
      .click({ timeout: 5000 })
      .catch(() => {});
    await page.getByRole('button', { name: 'File', exact: true }).click();
    await page.getByRole('menuitem', { name: 'Open', exact: true }).click();
    const openDialog = page.getByRole('dialog', { name: 'Open Animation' });
    await openDialog.locator('input[type=file]').setInputFiles(input);
    await openDialog.waitFor({ state: 'hidden' });
    await page.getByRole('button', { name: 'Export', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'Export' });
    await dialog.getByText('Video', { exact: true }).click();
    await dialog.getByRole('button', { name: new RegExp(`^${format}\\b`) }).click();
    const failure = page.getByRole('alert').filter({ hasText: 'Export failed' });
    const outcome = Promise.race([
      page.waitForEvent('download', { timeout: EXPORT_TIMEOUT_MS }),
      failure.waitFor({ timeout: EXPORT_TIMEOUT_MS }).then(async () => {
        throw new Error((await failure.innerText()).replace(/\s+/g, ' '));
      }),
    ]);
    outcome.catch(() => {});
    await dialog.getByRole('button', { name: `Export ${format}`, exact: true }).click();
    const download = await outcome;
    await download.saveAs(output);
    console.log(output);
  } catch (error) {
    const screenshot = `${output}.error.png`;
    await page.screenshot({ path: screenshot }).catch(() => {});
    throw new Error(`${error.message}\nscreenshot: ${screenshot}`);
  } finally {
    await browser.close();
  }
}

const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: {
    out: { type: 'string', short: 'o' },
    app: { type: 'string', default: 'https://app.excalimate.com' },
    help: { type: 'boolean', short: 'h' },
  },
});
const [command, input] = positionals;
const commands = { build, export: exportVideo };
if (values.help || !commands[command] || !input) {
  console.log(USAGE);
  process.exit(values.help ? 0 : 2);
}
try {
  await commands[command](resolve(input), values.out && resolve(values.out), values);
} catch (error) {
  console.error(error.message);
  process.exit(1);
}
