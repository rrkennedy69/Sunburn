import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  FREE_TRIES,
  canUseFace,
  initialWelcome,
  isUnlocked,
  readProfile,
  setUnlocked,
  tryPasscode,
  verifyFace,
  withPasscode,
  writeProfile,
} from './profile';

const draft = { avatar: 'fox', name: 'Sam', email: 'me@example.com' };

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
});

afterEach(() => {
  delete (window as { openburn?: unknown }).openburn;
  Reflect.deleteProperty(navigator, 'credentials');
  vi.unstubAllGlobals();
});

describe('state/profile', () => {
  it('stores a salted hash, never the passcode', async () => {
    const a = await withPasscode(draft, '2468');
    const b = await withPasscode(draft, '2468');
    expect(a.pass).not.toBe(b.pass);
    writeProfile(a);
    expect(JSON.stringify({ ...localStorage })).not.toContain('2468');
    expect(readProfile()).toEqual(a);
  });

  it('accepts the right passcode and counts wrong ones', async () => {
    const profile = await withPasscode(draft, '2468');
    const wrong = await tryPasscode(profile, '1111', 1000);
    expect(wrong).toMatchObject({ ok: false, profile: { wrong: 1, until: 0 } });
    const right = await tryPasscode(wrong.profile, '2468', 1000);
    expect(right).toMatchObject({ ok: true, profile: { wrong: 0, until: 0 } });
  });

  it('makes repeated wrong tries wait longer, even for the right passcode', async () => {
    let profile = { ...(await withPasscode(draft, '2468')), wrong: FREE_TRIES - 1 };
    profile = (await tryPasscode(profile, '0000', 0)).profile;
    expect(profile.until).toBe(30_000);
    expect(await tryPasscode(profile, '2468', 29_999)).toEqual({ ok: false, profile });
    profile = (await tryPasscode(profile, '0000', 30_000)).profile;
    expect(profile.until).toBe(30_000 + 60_000);
    profile = (await tryPasscode({ ...profile, wrong: 40, until: 0 }, '0000', 0)).profile;
    expect(profile.until).toBe(600_000);
    expect((await tryPasscode(profile, '2468', 600_000)).ok).toBe(true);
  });

  it('shows once per tab, and starts with the lock when there is a passcode', async () => {
    expect(initialWelcome()).toBe('hello');
    writeProfile(await withPasscode(draft, '2468'));
    expect(initialWelcome()).toBe('lock');
    setUnlocked(true);
    expect(isUnlocked()).toBe(true);
    expect(initialWelcome()).toBeNull();
  });

  it('stays out of the desktop app', () => {
    (window as { openburn?: unknown }).openburn = { isElectron: true };
    expect(initialWelcome()).toBeNull();
  });

  it('ignores a damaged profile', () => {
    localStorage.setItem('sunburn.profile', '{"name":"Sam"}');
    expect(readProfile()).toBeNull();
    localStorage.setItem('sunburn.profile', 'nope');
    expect(readProfile()).toBeNull();
  });

  it('accepts Face ID only when the device verified the person', async () => {
    const answer = (flags: number) => {
      const authenticatorData = new Uint8Array(37);
      authenticatorData[32] = flags;
      Object.defineProperty(navigator, 'credentials', {
        configurable: true,
        value: { get: async () => ({ response: { authenticatorData: authenticatorData.buffer } }) },
      });
    };
    answer(0b101);
    await expect(verifyFace(btoa('id'))).resolves.toBeUndefined();
    answer(0b001); // present, but not recognised
    await expect(verifyFace(btoa('id'))).rejects.toThrow('Not verified');
  });

  it('knows when there is no Face ID', async () => {
    await expect(canUseFace()).resolves.toBe(false);
  });
});
