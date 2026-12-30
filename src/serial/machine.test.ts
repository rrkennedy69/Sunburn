import { describe, expect, it } from 'vitest';
import { machine } from './machine';

describe('machine console', () => {
  it('greets with the build version, not a hardcoded one (regression)', () => {
    const first = machine.getState().logs[0];
    expect(first?.dir).toBe('info');
    expect(first?.text).toContain(`SunBurn ${__APP_VERSION__}`);
    expect(first?.text).toContain('GRBL console ready');
    // The old literal stayed at 0.6.1 while the app moved on.
    expect(first?.text).not.toContain('0.6.1');
  });
});

import { afterEach, beforeEach, vi } from 'vitest';
import type { FirmwareSetting } from './dialect';
import type { Transport } from './transport';

/** Records writes and lets a test play controller replies. */
class FakeTransport implements Transport {
  readonly name = 'Fake';
  readonly isMock = false;
  writes: string[] = [];
  private data = new Set<(chunk: string) => void>();
  async connect(): Promise<void> {}
  async disconnect(): Promise<void> {}
  async write(data: string): Promise<void> {
    this.writes.push(data);
  }
  onData(h: (chunk: string) => void) {
    this.data.add(h);
    return () => this.data.delete(h);
  }
  onClose() {
    return () => undefined;
  }
  reply(text: string): void {
    this.data.forEach((h) => h(text));
  }
}

async function connect(firmware: FirmwareSetting = 'auto'): Promise<FakeTransport> {
  const t = new FakeTransport();
  const m = machine as unknown as { firmware: FirmwareSetting; attach(t: Transport): Promise<void> };
  m.firmware = firmware;
  await m.attach(t);
  return t;
}

describe('machine controller dialects', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(async () => {
    await machine.disconnect(false);
    vi.useRealTimers();
  });

  it('asks the controller to identify itself before polling', async () => {
    const t = await connect();
    expect(t.writes).toEqual(['\n$I\n']);
    vi.advanceTimersByTime(1000);
    expect(t.writes).toEqual(['\n$I\n']);
  });

  it('keeps stock GRBL behaviour once identified', async () => {
    const t = await connect();
    t.reply('[VER:1.1h.20190825:]\n[OPT:V,15,128]\nok\n');
    t.writes = [];
    vi.advanceTimersByTime(260);
    expect(t.writes).toEqual(['?']);
    t.writes = [];
    machine.jog(10, 0, 600);
    expect(t.writes).toEqual(['$J=G91 X10 F600\n']);
  });

  it('falls back to stock GRBL when nothing answers (board still resetting)', async () => {
    const t = await connect();
    vi.advanceTimersByTime(1800);
    expect(t.writes.at(-1)).toBe('?');
  });

  it('switches to the xTool command set when the controller says so', async () => {
    const t = await connect();
    t.reply('ok\nok\n[XTool D1:ver 40.30.002.01 B1]\n');
    t.writes = [];
    vi.advanceTimersByTime(260);
    expect(t.writes).toEqual(['?\n']);

    t.reply('ok\n<MPos:-15.000000,4.500000,0.000000,0.000000>\nok:IDLE\n');
    expect(machine.getState().mpos).toEqual({ x: -15, y: 4.5, z: 0 });
    expect(machine.getState().status).toBe('idle');

    t.writes = [];
    machine.jog(0, -10, 6000);
    expect(t.writes).toEqual(['G91\nG1 Y-10 F6000 S0\nG90\nM2\n']);
  });

  it('honours a forced firmware setting without asking', async () => {
    const t = await connect('xtool');
    vi.advanceTimersByTime(260);
    expect(t.writes).toEqual(['?\n']);
  });

  it('forced GRBL behaves exactly as before: no $I, bare ? polls', async () => {
    const t = await connect('grbl');
    vi.advanceTimersByTime(260);
    expect(t.writes).toEqual(['?']);
  });
});

/** Transport that reports its own closing and can refuse to open. */
class ClosingTransport extends FakeTransport {
  private close = new Set<() => void>();
  constructor(private readonly failure?: Error) {
    super();
  }
  override async connect(): Promise<void> {
    if (this.failure) throw this.failure;
  }
  override async disconnect(): Promise<void> {
    this.writes.push('<closed>');
    this.close.forEach((h) => h());
  }
  override onClose(h?: () => void) {
    if (h) this.close.add(h);
    return () => undefined;
  }
}

describe('job streaming', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(async () => {
    await machine.disconnect(false);
    vi.useRealTimers();
  });

  /** Bytes of job lines written so far (ignores real-time characters). */
  const bytes = (t: FakeTransport) => t.writes.filter((w) => w.endsWith('\n')).join('').length;

  async function attach(t: FakeTransport): Promise<void> {
    const m = machine as unknown as { firmware: FirmwareSetting; attach(t: Transport): Promise<void> };
    m.firmware = 'grbl';
    await m.attach(t);
  }

  it("never overfills the controller's 128 byte buffer", async () => {
    const t = await connect('grbl');
    machine.runMacro(Array.from({ length: 30 }, () => 'G1 X123.456 Y123.456 S1000'));
    expect(bytes(t)).toBeLessThanOrEqual(127);
    expect(bytes(t)).toBeGreaterThan(80);
    t.reply('ok\n');
    expect(bytes(t)).toBeLessThanOrEqual(127 + 27);
  });

  it('still sends a line longer than the buffer', async () => {
    const t = await connect('grbl');
    machine.runMacro([`; ${'x'.repeat(200)}`, 'M5']);
    expect(t.writes).toHaveLength(1);
    t.reply('ok\n');
    expect(t.writes).toHaveLength(2);
  });

  it('does not take the ok of an earlier jog for a job line', async () => {
    const t = await connect('grbl');
    machine.jog(10, 0, 600);
    machine.runMacro(['G1 X1', 'M5']);
    t.reply('ok\n'); // the jog
    t.reply('ok\n'); // G1 X1
    expect(machine.getState().jobActive).toBe(true);
    t.reply('ok\n'); // M5
    expect(machine.getState().jobActive).toBe(false);
    expect(machine.getState().lastJob?.completed).toBe(true);
  });

  it('does not wait for replies to an identify request the board never saw', async () => {
    const t = await connect('auto');
    vi.advanceTimersByTime(1600);
    machine.runMacro(['M5']);
    t.reply('ok\n');
    expect(machine.getState().jobActive).toBe(false);
  });

  it('keeps the job running when an earlier console command is rejected', async () => {
    const t = await connect('grbl');
    machine.sendCommand('$foo');
    machine.runMacro(['G1 X1', 'M5']);
    t.reply('error:3\n');
    expect(machine.getState().jobActive).toBe(true);
    t.reply('ok\nok\n');
    expect(machine.getState().lastJob?.completed).toBe(true);
  });

  it('aborts the job when the controller restarts', async () => {
    const t = await connect('grbl');
    machine.runMacro(['G1 X1', 'M5']);
    t.reply("Grbl 1.1h ['$' for help]\n");
    expect(machine.getState().jobActive).toBe(false);
    expect(machine.getState().lastJob?.completed).toBe(false);
    expect(machine.getState().lastError).toMatch(/restarted/i);
  });

  it('resets the controller before closing the port mid-job', async () => {
    const t = new ClosingTransport();
    await attach(t);
    machine.runMacro(Array.from({ length: 50 }, () => 'G1 X100 F100'));
    await machine.disconnect();
    const reset = t.writes.findIndex((w) => w.includes('\x18'));
    expect(reset).toBeGreaterThanOrEqual(0);
    expect(reset).toBeLessThan(t.writes.indexOf('<closed>'));
  });

  it('does not report a deliberate disconnect as a fault', async () => {
    await attach(new ClosingTransport());
    machine.clearLogs();
    await machine.disconnect();
    machine.flushLogs();
    const logs = machine.getState().logs;
    expect(logs.filter((l) => l.dir === 'error')).toEqual([]);
    expect(logs.at(-1)?.text).toBe('Disconnected');
  });

  it('is really disconnected after a port fails to open', async () => {
    const t = new ClosingTransport(new Error('Port busy'));
    await expect(attach(t)).rejects.toThrow('Port busy');
    expect(machine.getState().connected).toBe(false);
    machine.sendCommand('M3 S1000');
    expect(t.writes.join('')).not.toContain('M3');
  });

  it('does not count paused time as job time', async () => {
    const t = await connect('grbl');
    machine.runMacro(['G1 X1', 'M5']);
    vi.advanceTimersByTime(2000);
    machine.pauseJob();
    vi.advanceTimersByTime(60000);
    machine.resumeJob();
    t.reply('ok\nok\n');
    expect(machine.getState().lastJob?.seconds).toBeCloseTo(2, 1);
  });
});
