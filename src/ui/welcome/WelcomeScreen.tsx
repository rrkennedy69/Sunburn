import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import {
  PASSCODE_LENGTH,
  canUseFace,
  faceLabel,
  readProfile,
  registerFace,
  setUnlocked,
  tryPasscode,
  verifyFace,
  withPasscode,
  writeProfile,
  type Profile,
  type ProfileDraft,
  type WelcomeStart,
} from '@/state/profile';
import { readGoogleClientId, writeGoogleClientId } from '@/sync/clientId';
import { DriveClient, browserDriveFetch } from '@/sync/driveClient';
import { readDriveSession, rememberDriveToken } from '@/sync/driveSession';
import {
  PopupBlockedError,
  loadGoogleIdentity,
  requestDriveGrant,
  type DriveGrant,
} from '@/sync/googleAuth';
import { SunMark } from '../SunMark';
import { AVATARS, Avatar, DEFAULT_AVATAR } from './avatars';

/** Everything the screen asks of Google, so tests can stand in for it. */
export interface WelcomeGoogle {
  prepare: () => Promise<void>;
  session: () => string | null;
  signIn: (clientId: string, options?: { hint?: string; choose?: boolean }) => Promise<DriveGrant>;
  email: (token: string) => Promise<string>;
}

const browserGoogle: WelcomeGoogle = {
  prepare: loadGoogleIdentity,
  session: readDriveSession,
  signIn: (clientId, options) =>
    requestDriveGrant(clientId, {
      prompt: options?.choose ? 'select_account' : '',
      hint: options?.hint,
    }),
  email: (token) => new DriveClient(token, browserDriveFetch).email(),
};

type Step =
  | { id: 'hello' }
  | { id: 'picture'; draft: ProfileDraft; saved?: Profile }
  | { id: 'passcode'; draft: ProfileDraft | Profile; after: 'face' | 'connect' | 'close' }
  | { id: 'face'; profile: Profile }
  | { id: 'lock'; profile: Profile }
  | { id: 'forgot'; profile: Profile }
  | { id: 'connect'; profile: Profile };

interface Props {
  start: WelcomeStart;
  onDone: () => void;
  google?: WelcomeGoogle;
}

function firstStep(start: WelcomeStart): Step {
  const profile = readProfile();
  if (!profile || start === 'hello') return { id: 'hello' };
  if (start === 'picture') return { id: 'picture', draft: profile, saved: profile };
  if (start === 'passcode') return { id: 'passcode', draft: profile, after: 'close' };
  return { id: 'lock', profile };
}

/**
 * The welcome screen, as in PrintCaddy: who you are, your passcode or Face ID,
 * and then Google Drive is connected. It shows each time SunBurn is opened anew.
 * The tap that unlocks it is also what a browser wants before Google may ask.
 */
export function WelcomeScreen({ start, onDone, google = browserGoogle }: Props) {
  const [step, setStep] = useState<Step>(() => firstStep(start));
  const root = useRef<HTMLDivElement>(null);

  const open = useCallback(() => {
    setUnlocked(true);
    onDone();
  }, [onDone]);

  // The app behind the glass cannot be clicked, tabbed to or typed into.
  useEffect(() => {
    const behind = document.getElementById('root');
    const before = document.activeElement as HTMLElement | null;
    if (behind) behind.inert = true;
    // Capture listeners on `window` (the number pad) still hear the key.
    const onKey = (event: KeyboardEvent) => event.stopPropagation();
    window.addEventListener('keydown', onKey, true);
    // Fetch Google's script early: loading it after the tap can cost the popup.
    if (readGoogleClientId()) void google.prepare().catch(() => undefined);
    return () => {
      window.removeEventListener('keydown', onKey, true);
      if (behind) behind.inert = false;
      before?.focus?.();
    };
  }, [google]);

  useEffect(() => {
    root.current?.focus();
  }, [step.id]);

  return createPortal(
    <div
      ref={root}
      className="welcome-lock"
      data-welcome
      role="dialog"
      aria-modal="true"
      aria-label="Welcome to SunBurn"
      tabIndex={-1}
    >
      <div className="welcome-card" key={step.id}>
        {step.id === 'hello' && (
          <HelloStep
            google={google}
            onSignedIn={(email) =>
              setStep({ id: 'picture', draft: { avatar: DEFAULT_AVATAR, name: '', email } })
            }
            onSkip={open}
          />
        )}
        {step.id === 'picture' && (
          <PictureStep
            draft={step.draft}
            onCancel={step.saved ? open : undefined}
            onPick={(draft) => {
              if (step.saved) {
                writeProfile({ ...step.saved, avatar: draft.avatar, name: draft.name });
                open();
              } else setStep({ id: 'passcode', draft, after: 'face' });
            }}
          />
        )}
        {step.id === 'passcode' && (
          <PasscodeStep
            draft={step.draft}
            onCancel={step.after === 'close' ? open : undefined}
            onChosen={async (profile) => {
              if (step.after === 'face' && (await canUseFace())) {
                setStep({ id: 'face', profile });
                return;
              }
              writeProfile(profile);
              if (step.after === 'close') open();
              else setStep({ id: 'connect', profile });
            }}
          />
        )}
        {step.id === 'face' && (
          <FaceStep
            profile={step.profile}
            onDone={(profile) => {
              writeProfile(profile);
              setStep({ id: 'connect', profile });
            }}
          />
        )}
        {step.id === 'lock' && (
          <LockStep
            profile={step.profile}
            onUnlock={(profile) => setStep({ id: 'connect', profile })}
            onForgot={() => setStep({ id: 'forgot', profile: step.profile })}
          />
        )}
        {step.id === 'forgot' && (
          <ForgotStep
            profile={step.profile}
            google={google}
            onConfirmed={() => setStep({ id: 'passcode', draft: step.profile, after: 'connect' })}
            onBack={() => setStep({ id: 'lock', profile: readProfile() ?? step.profile })}
          />
        )}
        {step.id === 'connect' && (
          <ConnectStep profile={step.profile} google={google} onOpen={open} />
        )}
      </div>
    </div>,
    document.body,
  );
}

// ---------------------------------------------------------------------------
// Pieces
// ---------------------------------------------------------------------------

interface Note {
  text: string;
  bad?: boolean;
}

function Heading({ title, note }: { title: string; note?: Note }) {
  return (
    <>
      <h1>{title}</h1>
      <p className={note?.bad ? 'welcome-text bad' : 'welcome-text'} role="status">
        {note?.text}
      </p>
    </>
  );
}

function MainButton({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" className="welcome-main" onClick={onClick}>
      {children}
    </button>
  );
}

function LinkButton({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" className="welcome-link" onClick={onClick}>
      {children}
    </button>
  );
}

/** Tells late answers (Google, Face ID) that their page is gone. */
function useAttempt(): { start: () => () => boolean } {
  const turn = useRef(0);
  useEffect(
    () => () => {
      turn.current += 1;
    },
    [],
  );
  const start = useCallback(() => {
    turn.current += 1;
    const mine = turn.current;
    return () => mine === turn.current;
  }, []);
  return { start };
}

/** Number pad. `onCode` resolves to `false` to shake and start over. */
function PasscodePad({
  disabled,
  onCode,
  corner,
}: {
  disabled?: boolean;
  onCode: (code: string) => Promise<boolean>;
  corner?: ReactNode;
}) {
  const [typed, setTyped] = useState('');
  const [shaking, setShaking] = useState(false);
  const code = useRef('');
  const busy = useRef(false);

  const press = (key: string) => {
    if (disabled || busy.current) return;
    if (key === 'back') code.current = code.current.slice(0, -1);
    else code.current += key;
    setTyped(code.current);
    setShaking(false);
    if (code.current.length < PASSCODE_LENGTH) return;
    busy.current = true;
    void onCode(code.current).then((ok) => {
      busy.current = false;
      code.current = '';
      setTyped('');
      setShaking(!ok);
    });
  };

  const latest = useRef(press);
  latest.current = press;
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if (/^[0-9]$/.test(event.key)) latest.current(event.key);
      else if (event.key === 'Backspace') latest.current('back');
      else return;
      event.preventDefault();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, []);

  return (
    <div className="welcome-pad-wrap">
      <div className={shaking ? 'welcome-dots shake' : 'welcome-dots'} aria-hidden="true">
        {Array.from({ length: PASSCODE_LENGTH }, (_, i) => (
          <i key={i} className={i < typed.length ? 'on' : ''} />
        ))}
      </div>
      <div className="welcome-pad">
        {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((digit) => (
          <button key={digit} type="button" className="welcome-key" onClick={() => press(digit)}>
            {digit}
          </button>
        ))}
        {corner || <span />}
        <button type="button" className="welcome-key" onClick={() => press('0')}>
          0
        </button>
        <button
          type="button"
          className="welcome-key"
          aria-label="Delete the last digit"
          onClick={() => press('back')}
        >
          ⌫
        </button>
      </div>
    </div>
  );
}

function FaceIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      width="30"
      height="30"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      aria-hidden="true"
    >
      <path d="M3 8V5.5A2.5 2.5 0 0 1 5.5 3H8M16 3h2.5A2.5 2.5 0 0 1 21 5.5V8M21 16v2.5a2.5 2.5 0 0 1-2.5 2.5H16M8 21H5.5A2.5 2.5 0 0 1 3 18.5V16M8.5 9v1.5M15.5 9v1.5M12 9v4h-1M8.8 15.8a4.8 4.8 0 0 0 6.4 0" />
    </svg>
  );
}

// ---------------------------------------------------------------------------
// The first time
// ---------------------------------------------------------------------------

function HelloStep({
  google,
  onSignedIn,
  onSkip,
}: {
  google: WelcomeGoogle;
  onSignedIn: (email: string) => void;
  onSkip: () => void;
}) {
  const [needsId] = useState(() => !readGoogleClientId());
  const [clientId, setClientId] = useState(readGoogleClientId);
  const [note, setNote] = useState<Note>({
    text: 'Sign in with Google to see the projects you keep in Google Drive, and protect SunBurn with a passcode.',
  });
  const attempt = useAttempt();

  const signIn = async () => {
    const id = clientId.trim();
    if (!id) {
      setNote({ text: 'Add a Google client ID first. The README explains how to create one.', bad: true });
      return;
    }
    if (needsId) writeGoogleClientId(id);
    const current = attempt.start();
    setNote({ text: 'Waiting for Google…' });
    try {
      let token = google.session();
      if (!token) {
        const grant = await google.signIn(id);
        rememberDriveToken(grant.token, grant.expiresIn);
        token = grant.token;
      }
      const email = await google.email(token);
      if (current()) onSignedIn(email);
    } catch (err) {
      if (current()) setNote({ text: (err as Error).message, bad: true });
    }
  };

  return (
    <>
      <SunMark size={84} />
      <Heading title="Welcome to SunBurn" note={note} />
      {needsId && (
        <input
          className="welcome-name"
          aria-label="Google client ID"
          placeholder="….apps.googleusercontent.com"
          spellCheck={false}
          value={clientId}
          onChange={(event) => setClientId(event.target.value)}
        />
      )}
      <MainButton onClick={() => void signIn()}>Sign in with Google</MainButton>
      <LinkButton onClick={onSkip}>Use Without Signing In</LinkButton>
    </>
  );
}

function PictureStep({
  draft,
  onPick,
  onCancel,
}: {
  draft: ProfileDraft;
  onPick: (draft: ProfileDraft) => void;
  onCancel?: () => void;
}) {
  const [avatar, setAvatar] = useState(draft.avatar || DEFAULT_AVATAR);
  const [name, setName] = useState(draft.name);
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        onPick({ ...draft, avatar, name: name.trim() });
      }}
    >
      <h1>Choose your picture</h1>
      <div className="welcome-avatars" role="group" aria-label="Pictures">
        {AVATARS.map(({ id, label }) => (
          <button
            key={id}
            type="button"
            className="welcome-avatar"
            aria-label={label}
            aria-pressed={id === avatar}
            onClick={() => setAvatar(id)}
          >
            <Avatar id={id} />
          </button>
        ))}
      </div>
      <input
        className="welcome-name"
        aria-label="Your name"
        placeholder="Your name (optional)"
        autoComplete="given-name"
        maxLength={24}
        value={name}
        onChange={(event) => setName(event.target.value)}
      />
      <button type="submit" className="welcome-main">
        {onCancel ? 'Save' : 'Next'}
      </button>
      {onCancel && <LinkButton onClick={onCancel}>Cancel</LinkButton>}
    </form>
  );
}

function PasscodeStep({
  draft,
  onChosen,
  onCancel,
}: {
  draft: ProfileDraft | Profile;
  onChosen: (profile: Profile) => Promise<void>;
  onCancel?: () => void;
}) {
  const [note, setNote] = useState<Note>({ text: `${PASSCODE_LENGTH} digits you will remember.` });
  const first = useRef('');

  const onCode = async (code: string): Promise<boolean> => {
    if (!first.current) {
      first.current = code;
      setNote({ text: 'Once more, to be sure.' });
      return true;
    }
    if (code !== first.current) {
      first.current = '';
      setNote({ text: 'Those were not the same. Choose again.', bad: true });
      return false;
    }
    await onChosen(await withPasscode(draft, code));
    return true;
  };

  return (
    <>
      <div className="welcome-face">
        <Avatar id={draft.avatar} />
      </div>
      <Heading title="Choose a passcode" note={note} />
      <PasscodePad onCode={onCode} />
      {onCancel && <LinkButton onClick={onCancel}>Cancel</LinkButton>}
    </>
  );
}

function FaceStep({ profile, onDone }: { profile: Profile; onDone: (profile: Profile) => void }) {
  const label = faceLabel();
  const [note, setNote] = useState<Note>({
    text: 'Open SunBurn with a look. Your passcode still works.',
  });
  const attempt = useAttempt();
  const turnOn = async () => {
    const current = attempt.start();
    setNote({ text: `Waiting for ${label}…` });
    try {
      const face = await registerFace(profile.name);
      if (current()) onDone({ ...profile, face });
    } catch {
      if (current()) setNote({ text: 'It was not turned on. Try again, or go on without it.', bad: true });
    }
  };
  return (
    <>
      <div className="welcome-face">
        <Avatar id={profile.avatar} />
      </div>
      <Heading title={`Use ${label}?`} note={note} />
      <MainButton onClick={() => void turnOn()}>Turn On</MainButton>
      <LinkButton onClick={() => onDone(profile)}>Not Now</LinkButton>
    </>
  );
}

// ---------------------------------------------------------------------------
// Coming back
// ---------------------------------------------------------------------------

function LockStep({
  profile: initial,
  onUnlock,
  onForgot,
}: {
  profile: Profile;
  onUnlock: (profile: Profile) => void;
  onForgot: () => void;
}) {
  const [profile, setProfile] = useState(initial);
  const label = faceLabel();
  const [note, setNote] = useState<Note>({
    text: initial.face
      ? `Tap your picture for ${label}, or enter your passcode.`
      : 'Enter your passcode.',
  });
  const [now, setNow] = useState(() => Date.now());
  const attempt = useAttempt();
  const wait = Math.ceil((profile.until - now) / 1000);
  const waiting = wait > 0;

  useEffect(() => {
    if (!waiting) return;
    const timer = window.setInterval(() => setNow(Date.now()), 500);
    return () => {
      window.clearInterval(timer);
      setNote({ text: 'Enter your passcode.' });
    };
  }, [waiting]);

  const useFace = async () => {
    if (!profile.face) return;
    const current = attempt.start();
    setNote({ text: `Waiting for ${label}…` });
    try {
      await verifyFace(profile.face);
      if (!current()) return;
      const opened = { ...profile, wrong: 0, until: 0 };
      writeProfile(opened);
      onUnlock(opened);
    } catch {
      if (current()) setNote({ text: 'That did not work. Enter your passcode.', bad: true });
    }
  };

  const onCode = async (code: string): Promise<boolean> => {
    attempt.start(); // a pending Face ID answer no longer counts
    const result = await tryPasscode(profile, code);
    writeProfile(result.profile);
    if (result.ok) {
      onUnlock(result.profile);
      return true;
    }
    setProfile(result.profile);
    setNow(Date.now());
    setNote({ text: 'That is not your passcode.', bad: true });
    return false;
  };

  const picture = <Avatar id={profile.avatar} />;
  return (
    <>
      {profile.face ? (
        <button
          type="button"
          className="welcome-face"
          aria-label={`Use ${label}`}
          onClick={() => void useFace()}
        >
          {picture}
        </button>
      ) : (
        <div className="welcome-face">{picture}</div>
      )}
      <Heading
        title={profile.name ? `Welcome back, ${profile.name}` : 'Welcome back'}
        note={waiting ? { text: `Too many wrong tries. Wait ${wait} s.`, bad: true } : note}
      />
      <PasscodePad
        disabled={waiting}
        onCode={onCode}
        corner={
          profile.face && (
            <button
              type="button"
              className="welcome-key"
              aria-label={`Use ${label}`}
              onClick={() => void useFace()}
            >
              <FaceIcon />
            </button>
          )
        }
      />
      <LinkButton onClick={onForgot}>Forgot passcode?</LinkButton>
    </>
  );
}

function ForgotStep({
  profile,
  google,
  onConfirmed,
  onBack,
}: {
  profile: Profile;
  google: WelcomeGoogle;
  onConfirmed: () => void;
  onBack: () => void;
}) {
  const [note, setNote] = useState<Note>({
    text: `Sign in to ${profile.email} and choose a new one.`,
  });
  const attempt = useAttempt();
  const confirm = async () => {
    const current = attempt.start();
    setNote({ text: 'Waiting for Google…' });
    try {
      // Always ask Google again: an earlier session proves nothing about now.
      const grant = await google.signIn(readGoogleClientId(), { hint: profile.email, choose: true });
      const email = await google.email(grant.token);
      if (!current()) return;
      if (email.toLowerCase() !== profile.email.toLowerCase()) {
        setNote({ text: `That is another account. Use ${profile.email}.`, bad: true });
        return;
      }
      rememberDriveToken(grant.token, grant.expiresIn);
      onConfirmed();
    } catch {
      if (current()) setNote({ text: 'Google did not confirm it. Try again.', bad: true });
    }
  };
  return (
    <>
      <div className="welcome-face">
        <Avatar id={profile.avatar} />
      </div>
      <Heading title="Forgot your passcode?" note={note} />
      <MainButton onClick={() => void confirm()}>Sign in with Google</MainButton>
      <LinkButton onClick={onBack}>Back</LinkButton>
    </>
  );
}

// ---------------------------------------------------------------------------
// Opening: connect Google Drive, then go in
// ---------------------------------------------------------------------------

function ConnectStep({
  profile,
  google,
  onOpen,
}: {
  profile: Profile;
  google: WelcomeGoogle;
  onOpen: () => void;
}) {
  const [state, setState] = useState<'busy' | 'offline' | 'done' | 'blocked' | 'failed'>('busy');
  const attempt = useAttempt();

  const connect = useCallback(async () => {
    const current = attempt.start();
    const leaveIn = (ms: number) => window.setTimeout(() => current() && onOpen(), ms);
    setState('busy');
    if (!google.session()) {
      if (!navigator.onLine) {
        setState('offline');
        leaveIn(1400);
        return;
      }
      try {
        const grant = await google.signIn(readGoogleClientId(), { hint: profile.email });
        rememberDriveToken(grant.token, grant.expiresIn);
      } catch (err) {
        if (current()) setState(err instanceof PopupBlockedError ? 'blocked' : 'failed');
        return;
      }
      if (!current()) return;
    }
    setState('done');
    leaveIn(500);
  }, [attempt.start, google, onOpen, profile.email]);

  useEffect(() => {
    void connect();
  }, [connect]);

  const face = (
    <div className="welcome-face">
      <Avatar id={profile.avatar} />
    </div>
  );
  if (state === 'blocked' || state === 'failed') {
    const blocked = state === 'blocked';
    return (
      <>
        {face}
        <Heading
          title={blocked ? 'One more tap' : 'Google Drive did not connect'}
          note={{
            text: blocked
              ? 'Your browser wants a tap before it connects Google Drive.'
              : 'Projects on this device still open. You can connect later.',
          }}
        />
        <MainButton onClick={() => void connect()}>{blocked ? 'Connect and Open' : 'Try Again'}</MainButton>
        <LinkButton onClick={onOpen}>Open Anyway</LinkButton>
      </>
    );
  }
  const text = {
    busy: 'Connecting to Google Drive…',
    offline: 'You are offline. Projects on this device still open.',
    done: 'Google Drive is connected.',
  }[state];
  return (
    <>
      {face}
      <Heading title={profile.name ? `Hello, ${profile.name}` : 'Hello'} note={{ text }} />
      <div className={state === 'done' ? 'welcome-bar done' : 'welcome-bar'} />
      <LinkButton onClick={onOpen}>Open Without Waiting</LinkButton>
    </>
  );
}
