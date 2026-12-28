import { setImmediate } from 'node:timers/promises';
import { afterEach, expect, it, vi } from 'vitest';
import { drawSpectrogram } from '../src/app/render';
import { Engine, type EngineClient, type RecordingInfo, type SpectrogramTile } from '../src/core';
import { annotationSignal, synthBytes } from './synth';

// Exercise the page's event handlers in Node. No layout or canvas pixels are simulated.
vi.mock('../src/app/render', async (load) => ({
  ...await load<typeof import('../src/app/render')>(),
  readPalette: () => ({}), sizeCanvas: vi.fn(), drawTraces: vi.fn(), drawDepth: vi.fn(),
  drawSpectrogram: vi.fn(), spectrogramImage: () => ({ canvas: {} }),
}));

class Control extends EventTarget {
  click = vi.fn();
  dataset = {};
  value = '';
  textContent = '';
  files: File[] = [];
  clientWidth = 600;
  clientHeight = 100;
  options: Control[] = [];
  set innerHTML(_: string) { this.options = []; }
  style = {};
  classList = { add() {}, remove() {}, toggle() {} };
  append(...items: Control[]) { this.options.push(...items); }
  setAttribute() {}
  closest(selector: string) { return selector === 'label' ? this : null; }
  getBoundingClientRect() { return { left: 0, width: this.clientWidth }; }
  setPointerCapture() {}
  querySelectorAll() { return []; }
}

afterEach(async () => {
  await setImmediate();
  vi.unstubAllGlobals();
  vi.resetModules();
});

async function viewer() {
  const controls = new Map<string, Control>();
  const get = (id: string) => {
    if (!controls.has(id)) controls.set(id, new Control());
    return controls.get(id)!;
  };
  const page = Object.assign(new EventTarget(), { matchMedia: () => ({ matches: false }), setTimeout });
  vi.stubGlobal('window', page);
  vi.stubGlobal('document', Object.assign(new Control(), {
    body: new Control(), getElementById: get, querySelector: get, createElement: () => new Control(),
    fonts: { ready: Promise.resolve(), load: async () => [] }, baseURI: 'https://example.org/',
  }));
  vi.stubGlobal('Worker', EventTarget);
  vi.stubGlobal('requestAnimationFrame', vi.fn());
  vi.stubGlobal('ResizeObserver', class { observe() {} });
  vi.stubGlobal('PerformanceObserver', class { observe() {} takeRecords() { return []; } });
  await import('../src/app/main');
  const api = (window as unknown as { __leadline: {
    eeg: EngineClient; whenIdle(): Promise<void>; openSample(key: string): Promise<void>;
    goTo(t: number): void;
    state: { scales: number[]; info: RecordingInfo; spec: SpectrogramTile | null; specImage: HTMLCanvasElement | null; start: number };
  } }).__leadline;
  let engine: Engine;
  Object.assign(api.eeg, {
    open: async (file, options) => {
      engine = await Engine.open(file, undefined, options);
      return engine.info();
    },
    addAnnotationFile: (file, name) => engine.addAnnotationFile(file, name),
    channels: async () => engine.channels(), annotations: async () => engine.annotations(), hypnogram: async () => engine.hypnogram(),
    setSettings: async (s) => engine.setSettings(s), readWindow: (r) => engine.readWindow(r),
    spectrogram: (r) => engine.spectrogram(r),
  } satisfies Partial<EngineClient>);
  const bytes = synthBytes({ recordCount: 60, signals: [{ label: 'C3', spr: 64 }, { label: 'C4', spr: 64 }] });
  const select = (name: string) => {
    const input = get('file-input');
    input.files = [new File([bytes.slice()], name)];
    input.dispatchEvent(new Event('change'));
  };
  return { ...api, select, get, bytes, current: () => engine.info().fileName };
}

it('activates the file picker from both open buttons', async () => {
  const v = await viewer();
  const picker = v.get('file-input');
  for (const id of ['open-files', 'choose-files']) {
    picker.click.mockClear();
    v.get(id).dispatchEvent(new Event('click'));
    expect(picker.click).toHaveBeenCalledOnce();
  }
});

it('opens a small recording with its larger scoring file instead of adding the scores to the previous recording', async () => {
  const v = await viewer();
  v.select('previous.edf');
  await v.whenIdle();
  const signal = synthBytes({ records: 10, signals: [{ label: 'Temp', spr: 1 }] });
  const scores = synthBytes({ reserved: 'EDF+C', records: 1, signals: [annotationSignal(['+0\x14\x14note\x14\0'])] });
  const input = v.get('file-input');
  input.files = [new File([signal.slice()], 'short.edf'), new File([scores.slice()], 'scores.edf')];
  input.dispatchEvent(new Event('change'));
  await v.whenIdle();
  expect([v.current(), v.state.info.fileName]).toEqual(['short.edf', 'short.edf']);
  expect(await v.eeg.annotations()).toMatchObject([{ text: 'note', source: 'scores.edf' }]);
});

it('opens a recording and names its larger damaged companion in the notes', async () => {
  const v = await viewer();
  const signal = synthBytes({ records: 10, signals: [{ label: 'Temp', spr: 1 }] });
  const input = v.get('file-input');
  input.files = [
    new File([signal.slice()], 'short.edf'),
    new File([new Uint8Array(signal.length + 1)], 'broken-scores.edf'),
  ];
  input.dispatchEvent(new Event('change'));
  await vi.waitFor(() => expect(v.state.info?.fileName).toBe('short.edf'));
  await v.whenIdle();
  expect(v.current()).toBe('short.edf');
  expect(v.get('notes').options.map((note) => note.textContent)).toEqual(
    expect.arrayContaining([expect.stringContaining('broken-scores.edf was not added:')]),
  );
});

it('still explains how to open a scoring file selected alone', async () => {
  const v = await viewer();
  const scores = synthBytes({ reserved: 'EDF+C', records: 1, signals: [annotationSignal([])] });
  const input = v.get('file-input');
  input.files = [new File([scores.slice()], 'scores.edf')];
  input.dispatchEvent(new Event('change'));
  await vi.waitFor(() => expect(v.get('start-error').textContent).toContain('It holds only annotations'));
  expect(v.state.info).toBeNull();
});

it.each([null, 'previous.edf'])('names a damaged recording chosen with a larger scoring file (already open: %s)', async (open) => {
  const v = await viewer();
  if (open) {
    v.select(open);
    await v.whenIdle();
  }
  const scores = synthBytes({ reserved: 'EDF+C', records: 1, signals: [annotationSignal(['+0\x14\x14note\x14\0'])] });
  const input = v.get('file-input');
  input.files = [new File([new Uint8Array(120)], 'broken.edf'), new File([scores.slice()], 'scores.edf')];
  input.dispatchEvent(new Event('change'));
  const message = () => v.get(open ? 'busy' : 'start-error').textContent;
  await vi.waitFor(() => expect(message()).toMatch(/\S.*edf/));
  expect(message()).toMatch(/^broken\.edf could not be opened\./);
  expect(message()).not.toContain('only annotations');
  if (open) {
    expect(v.current()).toBe(open);
    expect(await v.eeg.annotations()).toEqual([]);
  } else {
    expect(v.state.info).toBeNull();
  }
});

it('keeps the last selection in both the worker and the page when the first read is slow', async () => {
  const v = await viewer();
  let release!: () => void;
  const slow = new Promise<void>((resolve) => { release = resolve; });
  const open = v.eeg.open;
  v.eeg.open = async (file, options) => {
    if ((file as File).name === 'slow.edf') await slow;
    return open(file, options);
  };
  v.select('slow.edf');
  v.select('last.edf');
  await setImmediate();
  release();
  await v.whenIdle();
  expect([v.current(), v.state.info.fileName]).toEqual(['last.edf', 'last.edf']);
});

it('does not replace a local recording with a sample fetched after it', async () => {
  const v = await viewer();
  let finish!: (response: Response) => void;
  vi.stubGlobal('fetch', () => new Promise<Response>((resolve) => { finish = resolve; }));
  const sample = v.openSample('motor');
  v.select('local.edf');
  await v.whenIdle();
  finish(new Response(v.bytes.slice()));
  await sample;
  await v.whenIdle();
  expect([v.current(), v.state.info.fileName]).toEqual(['local.edf', 'local.edf']);
});

it('clears the old spectrogram and its axis while another channel loads', async () => {
  const v = await viewer();
  v.select('two.edf');
  await v.whenIdle();
  await vi.waitFor(() => expect(v.state.spec?.label).toBe('C3'));
  const channel = v.get('spec-channel');
  const axis = v.get('spec-axis');
  expect(axis.options.length).toBeGreaterThan(0);
  channel.value = '1';
  channel.dispatchEvent(new Event('change'));
  expect(v.state.spec?.label).toBeUndefined();
  expect(v.state.specImage).toBeNull();
  expect(axis.options).toHaveLength(0);
  expect(vi.mocked(drawSpectrogram).mock.lastCall?.slice(4, 6)).toEqual([null, null]);
  await vi.waitFor(() => expect(v.state.spec?.label).toBe('C4'));
});

it.each(['traces-wrap', 'depth'])('ends a cancelled drag on %s before the next pointer move', async (id) => {
  const v = await viewer();
  v.select('pan.edf');
  await v.whenIdle();
  const target = v.get(id);
  const pointer = (type: string, clientX: number) =>
    target.dispatchEvent(Object.assign(new Event(type), { clientX, button: 0, pointerId: 1 }));
  pointer('pointerdown', 300);
  pointer('pointercancel', 300);
  const start = v.state.start;
  pointer('pointermove', id === 'depth' ? 500 : 100);
  await v.whenIdle();
  expect(v.state.start).toBe(start);
});

it('names the scoring file when a stray text file is also selected without a recording', async () => {
  const v = await viewer();
  const scores = synthBytes({ reserved: 'EDF+C', records: 1, signals: [annotationSignal(['+0\x14\x14note\x14\0'])] });
  const input = v.get('file-input');
  input.files = [new File([scores.slice()], 'scores.edf'), new File(['notes'], 'notes.txt')];
  input.dispatchEvent(new Event('change'));
  const error = v.get('start-error');
  await vi.waitFor(() => expect(error.textContent).toContain('only annotations'));
  expect(error.textContent).toMatch(/^scores\.edf /);
});

it.each(['truncated', 'missing time stamp'])('keeps good scores alongside an annotation file with %s data', async (damage) => {
  const v = await viewer();
  v.select('night.edf');
  await v.whenIdle();
  const scores = synthBytes({ reserved: 'EDF+C', records: 1, signals: [annotationSignal(['+0\x14\x14Sleep stage W\x14\0'])] });
  const bad = synthBytes({
    reserved: 'EDF+D', recordCount: damage === 'truncated' ? 2 : 1, records: 1,
    signals: [annotationSignal(['+0\x14bad\x14\0'])],
  });
  const input = v.get('file-input');
  input.files = [new File([scores.slice()], 'scores.edf'), new File([bad.slice()], 'second.edf')];
  input.dispatchEvent(new Event('change'));
  await v.whenIdle();
  expect(v.current()).toBe('night.edf');
  expect(await v.eeg.annotations()).toMatchObject([{ source: 'scores.edf', text: 'Sleep stage W' }]);
  expect(v.get('busy').textContent).toContain('Not added: second.edf');
});

it('keeps an active voltage channel visible beside a flat one', async () => {
  const v = await viewer();
  const input = v.get('file-input');
  const row = { unit: 'V', spr: 100, pmin: -0.03125, pmax: 0.03125, dmin: -16384, dmax: 16384 };
  const active = Array.from({ length: 100 }, (_, i) => [16, 0, -16, 0][i % 4]);
  const data = synthBytes({ records: 1, signals: [
    { ...row, label: 'C3', records: [active] },
    { ...row, label: 'C4', records: [Array(100).fill(0)] },
  ] });
  input.files = [new File([data.slice()], 'two.edf')];
  input.dispatchEvent(new Event('change'));
  await v.whenIdle();
  // 16 counts times 0.0625 V / 32768 is about 30.5 microvolts, well below a millivolt.
  const { scales } = v.state;
  expect(scales[0]).toBeGreaterThan(0.00001);
  expect(scales[0]).toBeLessThan(0.001);
  expect(scales[1]).toBe(scales[0]);
});

it.each([0, 100, 32767])('keeps an active channel visible beside two flat ones at digital %i', async (level) => {
  const v = await viewer();
  const input = v.get('file-input');
  // The usual calibration, where digital 0 is a small voltage and the high-pass filter leaves rounding noise.
  const row = { unit: 'uV', spr: 100, pmin: -500, pmax: 500, dmin: -32768, dmax: 32767 };
  const active = (r: number) => Array.from({ length: 100 }, (_, i) => Math.round(1900 * Math.sin((2 * Math.PI * 10 * (r * 100 + i)) / 100)));
  const flat = Array.from({ length: 30 }, () => Array(100).fill(level));
  const data = synthBytes({ records: 30, signals: [
    { ...row, label: 'C3', records: flat.map((_, r) => active(r)) },
    { ...row, label: 'C4', records: flat },
    { ...row, label: 'Cz', records: flat },
  ] });
  input.files = [new File([data.slice()], 'three.edf')];
  input.dispatchEvent(new Event('change'));
  await v.whenIdle();
  const { scales } = v.state;
  expect(scales[0]).toBeGreaterThan(10);
  expect(scales[0]).toBeLessThan(100);
  expect(scales).toEqual([scales[0], scales[0], scales[0]]);
});

it('distinguishes successive low gain settings down to the minimum', async () => {
  const v = await viewer();
  v.select('gain.edf');
  await v.whenIdle();
  const output = v.get('gain-out');
  for (let i = 1; i <= 7; i++) {
    v.get('gain-down').dispatchEvent(new Event('click'));
    const gain = Math.max(1 / 16, (2 / 3) ** i);
    expect(parseFloat(output.textContent)).toBeCloseTo(gain, 2);
  }
});

it('counts only scored sleep epochs in the file facts', async () => {
  const v = await viewer();
  const input = v.get('file-input');
  const stages = ['W', '?', 'N2'].map((stage, i) => `+${i * 30}\x14\x14\0+${i * 30}\x1530\x14Sleep stage ${stage}\x14\0`);
  // One more behind the end of the recording.
  stages[2] += '+90\x1530\x14Sleep stage N3\x14\0';
  const data = synthBytes({
    reserved: 'EDF+C', records: 3, recordDuration: 30,
    signals: [{ label: 'Temp', spr: 30 }, annotationSignal(stages)],
  });
  input.files = [new File([data.slice()], 'night.edf')];
  input.dispatchEvent(new Event('change'));
  await v.whenIdle();
  const facts = v.get('facts').options.map((c) => c.textContent);
  expect(facts[facts.indexOf('Sleep stages') + 1]).toBe('2 scored epochs (1 more outside the recording), AASM stages');
});

it('pages from a flat first window to signal and the shared scale follows the signal', async () => {
  const v = await viewer();
  // A 20 s window so the first window is exactly the flat half of the file, and display filters off so a
  // flat row is exactly flat: with nothing to measure, the shared scale falls back to 1.
  for (const id of ['hp', 'lp', 'notch']) {
    v.get(id).value = '0';
    v.get(id).dispatchEvent(new Event('change'));
  }
  v.get('span').value = '20';
  v.get('span').dispatchEvent(new Event('change'));
  // 40 s, four EEG rows in microvolts: 20 s flat on every row, then a 50 uV sine on the first two rows.
  const row = { unit: 'uV', spr: 64, pmin: -100, pmax: 100, dmin: -32768, dmax: 32767 };
  const flat = Array.from({ length: 20 }, () => Array(64).fill(0));
  const sine = (r: number) => Array.from({ length: 64 }, (_, i) => Math.round(16384 * Math.sin((2 * Math.PI * 8 * (r * 64 + i)) / 64)));
  const signal = Array.from({ length: 20 }, (_, r) => sine(r + 20));
  const data = synthBytes({ records: 40, signals: [
    { ...row, label: 'C3', records: [...flat, ...signal] },
    { ...row, label: 'C4', records: [...flat, ...signal] },
    { ...row, label: 'O1', records: [...flat, ...flat] },
    { ...row, label: 'O2', records: [...flat, ...flat] },
  ] });
  const input = v.get('file-input');
  input.files = [new File([data.slice()], 'flat-then-signal.edf')];
  input.dispatchEvent(new Event('change'));
  await v.whenIdle();
  // The first window is flat on every row, so the shared scale falls back to 1 for lack of an amplitude.
  expect(v.state.start).toBe(0);
  expect(v.state.scales).toEqual([1, 1, 1, 1]);
  // Page forward to the signal. The window reply must ask for a rescale while no row had an amplitude to
  // measure, so the shared scale follows the 50 uV sine instead of staying at the fallback of 1.
  v.goTo(20);
  await v.whenIdle();
  expect(v.state.start).toBe(20);
  const { scales } = v.state;
  expect(scales[0]).toBeGreaterThanOrEqual(50);
  expect(scales[0]).toBeLessThanOrEqual(100);
  expect(scales).toEqual([scales[0], scales[0], scales[0], scales[0]]);
});

it('pages from a flat first window to signal under the default display filters and the scale follows', async () => {
  const v = await viewer();
  // The same recording with the filters a plain EEG file opens with (1 Hz high-pass, 70 Hz low-pass). The
  // zero-phase filter leaves a small pre-echo of the onset inside the flat first window, so the shared scale
  // measures that instead of falling back to 1; either way it sits far below the 50 uV signal, and paging
  // must fit the scale to the signal rather than keep the flat window's.
  v.get('span').value = '20';
  v.get('span').dispatchEvent(new Event('change'));
  const row = { unit: 'uV', spr: 64, pmin: -100, pmax: 100, dmin: -32768, dmax: 32767 };
  const flat = Array.from({ length: 20 }, () => Array(64).fill(0));
  const sine = (r: number) => Array.from({ length: 64 }, (_, i) => Math.round(16384 * Math.sin((2 * Math.PI * 8 * (r * 64 + i)) / 64)));
  const signal = Array.from({ length: 20 }, (_, r) => sine(r + 20));
  const data = synthBytes({ records: 40, signals: [
    { ...row, label: 'C3', records: [...flat, ...signal] },
    { ...row, label: 'C4', records: [...flat, ...signal] },
    { ...row, label: 'O1', records: [...flat, ...flat] },
    { ...row, label: 'O2', records: [...flat, ...flat] },
  ] });
  const input = v.get('file-input');
  input.files = [new File([data.slice()], 'flat-then-signal.edf')];
  input.dispatchEvent(new Event('change'));
  await v.whenIdle();
  const first = v.state.scales;
  expect(first).toEqual([first[0], first[0], first[0], first[0]]);
  expect(first[0]).toBeLessThan(50);
  v.goTo(20);
  await v.whenIdle();
  expect(v.state.start).toBe(20);
  const { scales } = v.state;
  expect(scales[0]).toBeGreaterThanOrEqual(50);
  expect(scales[0]).toBeLessThanOrEqual(100);
  expect(scales).toEqual([scales[0], scales[0], scales[0], scales[0]]);
});
