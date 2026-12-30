/**
 * Who uses SunBurn on this device: a picture, a passcode and optionally Face ID,
 * the same as PrintCaddy's welcome screen.
 *
 * The passcode keeps others out of the app on this device; it does not encrypt
 * the projects. Only a salted hash is stored, and Face ID never leaves the
 * device: the browser just answers yes or no.
 */
const PROFILE_KEY = 'sunburn.profile';
const UNLOCKED_KEY = 'sunburn.unlocked';
const ROUNDS = 150_000;

export const PASSCODE_LENGTH = 4;
/** Wrong tries before the app makes you wait. */
export const FREE_TRIES = 5;

/** What the person chooses. */
export interface ProfileDraft {
  avatar: string;
  name: string;
  email: string;
}

export interface Profile extends ProfileDraft {
  salt: string;
  pass: string;
  wrong: number;
  /** Time (ms) before which no passcode is accepted. */
  until: number;
  /** Id of the platform passkey, when Face ID is on. */
  face?: string;
}

export type WelcomeStart = 'hello' | 'lock' | 'picture' | 'passcode';

/** Asks the app to show the welcome screen; `detail` is a `WelcomeStart`. */
export const WELCOME_EVENT = 'sunburn:welcome';

export function openWelcome(start: WelcomeStart): void {
  window.dispatchEvent(new CustomEvent<WelcomeStart>(WELCOME_EVENT, { detail: start }));
}

export function readProfile(): Profile | null {
  try {
    const data = JSON.parse(localStorage.getItem(PROFILE_KEY) ?? 'null') as Partial<Profile> | null;
    if (!data || typeof data.pass !== 'string' || typeof data.salt !== 'string') return null;
    return {
      avatar: String(data.avatar ?? ''),
      name: String(data.name ?? ''),
      email: String(data.email ?? ''),
      salt: data.salt,
      pass: data.pass,
      wrong: Number(data.wrong) || 0,
      until: Number(data.until) || 0,
      ...(typeof data.face === 'string' ? { face: data.face } : {}),
    };
  } catch {
    return null;
  }
}

export function writeProfile(profile: Profile | null): void {
  try {
    if (profile) localStorage.setItem(PROFILE_KEY, JSON.stringify(profile));
    else localStorage.removeItem(PROFILE_KEY);
  } catch {
    /* private mode */
  }
}

/** Unlocked until this tab is closed, so a reload does not ask again. */
export function isUnlocked(): boolean {
  try {
    return sessionStorage.getItem(UNLOCKED_KEY) === '1';
  } catch {
    return false;
  }
}

export function setUnlocked(on: boolean): void {
  try {
    if (on) sessionStorage.setItem(UNLOCKED_KEY, '1');
    else sessionStorage.removeItem(UNLOCKED_KEY);
  } catch {
    /* private mode */
  }
}

/**
 * The welcome screen belongs to the browser app: Google does not accept
 * sign-ins from the desktop shell's `file://` page.
 */
export function welcomeSupported(): boolean {
  return !window.openburn?.isElectron && !!globalThis.crypto?.subtle;
}

/** What to show when the app opens, or `null` to go straight in. */
export function initialWelcome(): WelcomeStart | null {
  if (!welcomeSupported() || isUnlocked()) return null;
  return readProfile() ? 'lock' : 'hello';
}

// ---------------------------------------------------------------------------
// Passcode
// ---------------------------------------------------------------------------

function toBase64(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes));
}

function fromBase64(text: string): Uint8Array<ArrayBuffer> {
  return Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
}

async function hashPasscode(code: string, salt: string): Promise<string> {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(code), 'PBKDF2', false, [
    'deriveBits',
  ]);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt: fromBase64(salt), iterations: ROUNDS },
    key,
    256,
  );
  return toBase64(new Uint8Array(bits));
}

/** Set a new passcode, which also clears earlier wrong tries. */
export async function withPasscode<T extends ProfileDraft>(
  profile: T,
  code: string,
): Promise<T & Profile> {
  const salt = toBase64(crypto.getRandomValues(new Uint8Array(16)));
  return { ...profile, salt, pass: await hashPasscode(code, salt), wrong: 0, until: 0 };
}

/** The profile after a try: `ok`, or one more wrong try and maybe a wait. */
export async function tryPasscode(
  profile: Profile,
  code: string,
  now = Date.now(),
): Promise<{ ok: boolean; profile: Profile }> {
  if (profile.until > now) return { ok: false, profile };
  if ((await hashPasscode(code, profile.salt)) === profile.pass) {
    return { ok: true, profile: { ...profile, wrong: 0, until: 0 } };
  }
  const wrong = profile.wrong + 1;
  const waitSeconds = wrong < FREE_TRIES ? 0 : Math.min(600, 30 * 2 ** (wrong - FREE_TRIES));
  return {
    ok: false,
    profile: { ...profile, wrong, until: waitSeconds ? now + waitSeconds * 1000 : 0 },
  };
}

// ---------------------------------------------------------------------------
// Face ID, Touch ID, Windows Hello… (a passkey that stays on this device)
// ---------------------------------------------------------------------------

/** What this device calls it. */
export function faceLabel(): string {
  const apple =
    /iP(hone|ad|od)/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  return apple ? 'Face ID' : 'face or fingerprint';
}

export async function canUseFace(): Promise<boolean> {
  try {
    return (
      (await window.PublicKeyCredential?.isUserVerifyingPlatformAuthenticatorAvailable()) ?? false
    );
  } catch {
    return false;
  }
}

/** Register this device; resolves to the id to store in the profile. */
export async function registerFace(name: string): Promise<string> {
  const credential = (await navigator.credentials.create({
    publicKey: {
      challenge: crypto.getRandomValues(new Uint8Array(32)),
      rp: { name: 'SunBurn' },
      user: {
        id: crypto.getRandomValues(new Uint8Array(16)),
        name: name || 'SunBurn',
        displayName: name || 'SunBurn',
      },
      pubKeyCredParams: [
        { type: 'public-key', alg: -7 },
        { type: 'public-key', alg: -257 },
      ],
      authenticatorSelection: {
        authenticatorAttachment: 'platform',
        userVerification: 'required',
        residentKey: 'discouraged',
      },
      attestation: 'none',
      timeout: 60_000,
    },
  })) as PublicKeyCredential | null;
  if (!credential) throw new Error('Nothing was registered.');
  return toBase64(new Uint8Array(credential.rawId));
}

/** Resolves only when the device recognised its owner. */
export async function verifyFace(face: string): Promise<void> {
  const credential = (await navigator.credentials.get({
    publicKey: {
      challenge: crypto.getRandomValues(new Uint8Array(32)),
      allowCredentials: [{ type: 'public-key', id: fromBase64(face), transports: ['internal'] }],
      userVerification: 'required',
      timeout: 60_000,
    },
  })) as PublicKeyCredential | null;
  const response = credential?.response as AuthenticatorAssertionResponse | undefined;
  // Bit 2 of the flags: the person was verified, not merely present.
  if (!response || !(new Uint8Array(response.authenticatorData)[32] & 4)) {
    throw new Error('Not verified.');
  }
}
