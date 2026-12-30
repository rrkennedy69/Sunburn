import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { editorCovered } from '@/core/overlay';
import {
  isUnlocked,
  readProfile,
  withPasscode,
  writeProfile,
  type WelcomeStart,
} from '@/state/profile';
import { readDriveSession } from '@/sync/driveSession';
import { PopupBlockedError } from '@/sync/googleAuth';
import { WelcomeScreen, type WelcomeGoogle } from './WelcomeScreen';

const face = vi.hoisted(() => ({
  can: false,
  register: vi.fn(async () => 'face-id'),
  verify: vi.fn(async () => undefined),
}));
vi.mock('@/state/profile', async (original) => ({
  ...(await original<typeof import('@/state/profile')>()),
  canUseFace: async () => face.can,
  registerFace: face.register,
  verifyFace: face.verify,
}));

const ME = 'me@example.com';

function google(overrides: Partial<WelcomeGoogle> = {}) {
  return {
    prepare: vi.fn(async () => undefined),
    session: vi.fn((): string | null => null),
    signIn: vi.fn(async () => ({ token: 'token', expiresIn: 3600 })),
    email: vi.fn(async () => ME),
    ...overrides,
  };
}

function show(start: WelcomeStart, api = google()) {
  const onDone = vi.fn();
  render(<WelcomeScreen start={start} onDone={onDone} google={api} />);
  return { onDone, api };
}

const title = (name: string | RegExp) => screen.findByRole('heading', { name });
const click = (name: string) => userEvent.click(screen.getByRole('button', { name }));

async function pin(code: string) {
  for (const digit of code) await click(digit);
}

async function saveProfile(extra: { face?: string; wrong?: number } = {}) {
  const profile = await withPasscode({ avatar: 'fox', name: 'Sam', email: ME }, '2468');
  writeProfile({ ...profile, ...extra });
}

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  localStorage.setItem('sunburn.googleClientId', 'id');
  face.can = false;
  face.register.mockClear();
  face.verify.mockReset().mockResolvedValue(undefined);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('ui/WelcomeScreen, the first time', () => {
  it('signs in, takes a picture, a name and a passcode, and opens', async () => {
    const { onDone } = show('hello');
    await click('Sign in with Google');
    await title('Choose your picture');
    await click('Fox');
    await userEvent.type(screen.getByLabelText('Your name'), 'Sam{Enter}');

    await title('Choose a passcode');
    await pin('1234');
    await screen.findByText('Once more, to be sure.');
    await pin('1235');
    await screen.findByText(/not the same/);
    await pin('2468');
    await screen.findByText('Once more, to be sure.');
    await userEvent.keyboard('2468');

    await waitFor(() => expect(onDone).toHaveBeenCalled());
    expect(readProfile()).toMatchObject({ avatar: 'fox', name: 'Sam', email: ME });
    expect(readDriveSession()).toBe('token');
    expect(isUnlocked()).toBe(true);
  });

  it('offers Face ID where the device has it', async () => {
    face.can = true;
    const { onDone } = show('hello');
    await click('Sign in with Google');
    await title('Choose your picture');
    await click('Next');
    await title('Choose a passcode');
    await pin('2468');
    await screen.findByText('Once more, to be sure.');
    await pin('2468');
    await title(/^Use /);
    await click('Turn On');
    await waitFor(() => expect(onDone).toHaveBeenCalled());
    expect(readProfile()?.face).toBe('face-id');
  });

  it('can be skipped', async () => {
    const { onDone, api } = show('hello');
    await click('Use Without Signing In');
    expect(onDone).toHaveBeenCalled();
    expect(api.signIn).not.toHaveBeenCalled();
    expect(readProfile()).toBeNull();
  });

  it('asks for the client ID when the build has none', async () => {
    localStorage.clear();
    const { api } = show('hello');
    await click('Sign in with Google');
    await screen.findByText(/Add a Google client ID first/);
    await userEvent.type(screen.getByLabelText('Google client ID'), 'mine');
    await click('Sign in with Google');
    await title('Choose your picture');
    expect(api.signIn).toHaveBeenCalledWith('mine');
  });
});

describe('ui/WelcomeScreen, coming back', () => {
  it('opens with the passcode only, and keeps keys from the editor', async () => {
    await saveProfile();
    const editor = vi.fn();
    window.addEventListener('keydown', editor);
    const { onDone } = show('lock');
    await title('Welcome back, Sam');
    expect(editorCovered()).toBe(true);
    await userEvent.keyboard('1111{Escape}{Delete}');
    await screen.findByText('That is not your passcode.');
    expect(readProfile()?.wrong).toBe(1);
    expect(onDone).not.toHaveBeenCalled();
    await userEvent.keyboard('2468');
    await waitFor(() => expect(onDone).toHaveBeenCalled());
    expect(readProfile()?.wrong).toBe(0);
    expect(editor).not.toHaveBeenCalled();
    window.removeEventListener('keydown', editor);
  });

  it('makes you wait after five wrong tries', async () => {
    await saveProfile({ wrong: 4 });
    const { onDone } = show('lock');
    await pin('0000');
    await screen.findByText(/Wait \d+ s/);
    await pin('2468');
    expect(onDone).not.toHaveBeenCalled();
  });

  it('opens with Face ID, and not when it fails', async () => {
    await saveProfile({ face: 'face-id' });
    const { onDone } = show('lock');
    const [picture] = await screen.findAllByRole('button', { name: /^Use / });
    face.verify.mockRejectedValueOnce(new Error('no'));
    await userEvent.click(picture);
    await screen.findByText(/That did not work/);
    expect(onDone).not.toHaveBeenCalled();
    await userEvent.click(picture);
    await waitFor(() => expect(onDone).toHaveBeenCalled());
  });

  it('asks for one more tap when the browser blocks Google', async () => {
    await saveProfile();
    const signIn = vi.fn<WelcomeGoogle['signIn']>(async () => ({ token: 'token', expiresIn: 3600 }));
    signIn.mockRejectedValueOnce(new PopupBlockedError('blocked'));
    const api = google({ signIn });
    const { onDone } = show('lock', api);
    await pin('2468');
    await title('One more tap');
    await click('Connect and Open');
    await waitFor(() => expect(onDone).toHaveBeenCalled());
  });

  it('still opens without Google', async () => {
    await saveProfile();
    const api = google({ signIn: vi.fn(async () => Promise.reject(new Error('closed'))) });
    const { onDone } = show('lock', api);
    await pin('2468');
    await title('Google Drive did not connect');
    await click('Open Anyway');
    expect(onDone).toHaveBeenCalled();
  });

  it('resets the passcode for the same Google account only', async () => {
    await saveProfile();
    // A session left in this tab must not be enough.
    const email = vi.fn(async () => ME).mockResolvedValueOnce('other@example.com');
    const api = google({ session: () => 'old', email });
    const { onDone } = show('lock', api);
    await click('Forgot passcode?');
    await click('Sign in with Google');
    await screen.findByText(/another account/);
    expect(readDriveSession()).toBeNull();
    await click('Sign in with Google');
    await title('Choose a passcode');
    expect(api.signIn).toHaveBeenCalledTimes(2);
    await pin('1357');
    await screen.findByText('Once more, to be sure.');
    await pin('1357');
    await waitFor(() => expect(onDone).toHaveBeenCalled());
  });
});

describe('ui/WelcomeScreen, from Settings', () => {
  it('changes the picture and keeps the passcode', async () => {
    await saveProfile();
    const before = readProfile();
    const { onDone } = show('picture');
    await click('Rocket');
    await click('Save');
    expect(onDone).toHaveBeenCalled();
    expect(readProfile()).toEqual({ ...before, avatar: 'rocket' });
  });

  it('leaves the passcode alone when cancelled', async () => {
    await saveProfile();
    const before = readProfile();
    const { onDone } = show('passcode');
    await pin('1111');
    await click('Cancel');
    expect(onDone).toHaveBeenCalled();
    expect(readProfile()).toEqual(before);
  });
});
