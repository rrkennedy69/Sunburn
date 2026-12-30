import { useEffect, useState } from 'react';
import {
  canUseFace,
  faceLabel,
  openWelcome,
  readProfile,
  registerFace,
  setUnlocked,
  writeProfile,
} from '@/state/profile';
import { useMachineSelector } from '@/serial/machine';
import { Avatar } from './avatars';

/** Settings → Welcome screen. */
export function WelcomeSettings({ onLeave }: { onLeave: () => void }) {
  const [profile, setProfile] = useState(readProfile);
  const [faceAvailable, setFaceAvailable] = useState(false);
  const [note, setNote] = useState('');
  const [removing, setRemoving] = useState(false);
  // The screen covers Stop, so it never opens over a running job.
  const jobActive = useMachineSelector((s) => s.jobActive);
  const label = faceLabel();

  useEffect(() => {
    let cancelled = false;
    void canUseFace().then((can) => !cancelled && setFaceAvailable(can));
    return () => {
      cancelled = true;
    };
  }, []);

  const save = (next: typeof profile) => {
    writeProfile(next);
    setProfile(next);
    setRemoving(false);
  };

  const toggleFace = async () => {
    const now = readProfile();
    if (!now) return;
    setNote('');
    if (now.face) {
      const { face: _face, ...rest } = now;
      save(rest);
      return;
    }
    try {
      const face = await registerFace(now.name);
      save({ ...(readProfile() ?? now), face });
    } catch {
      setNote(`${label} was not turned on.`);
    }
  };

  const go = (start: Parameters<typeof openWelcome>[0]) => {
    onLeave();
    openWelcome(start);
  };

  return (
    <>
      <h4 style={{ margin: '14px 0 8px' }}>Welcome screen</h4>
      {profile ? (
        <>
          <div className="welcome-settings-who">
            <span className="welcome-mini">
              <Avatar id={profile.avatar} />
            </span>
            <span>
              {profile.name || profile.email}
              <span className="hint"> · asks for your passcode each time SunBurn is opened</span>
            </span>
          </div>
          <div className="welcome-settings-row">
            <button type="button" className="btn" disabled={jobActive} onClick={() => go('picture')}>
              Change picture or name
            </button>
            <button type="button" className="btn" disabled={jobActive} onClick={() => go('passcode')}>
              Change passcode
            </button>
            {(profile.face || faceAvailable) && (
              <button type="button" className="btn" onClick={() => void toggleFace()}>
                {profile.face ? 'Turn off' : 'Turn on'} {label}
              </button>
            )}
            <button
              type="button"
              className="btn"
              disabled={jobActive}
              onClick={() => {
                setUnlocked(false);
                go('lock');
              }}
            >
              Lock now
            </button>
            <button
              type="button"
              className="btn"
              onClick={() => (removing ? save(null) : setRemoving(true))}
            >
              {removing ? 'Remove the passcode?' : 'Remove passcode'}
            </button>
          </div>
        </>
      ) : (
        <div className="welcome-settings-row">
          <button type="button" className="btn" disabled={jobActive} onClick={() => go('hello')}>
            Set up
          </button>
          <span className="hint">Choose a picture and a passcode after signing in with Google.</span>
        </div>
      )}
      {jobActive && <p className="hint">Not available while a job is running, so Stop stays in reach.</p>}
      {note && <p className="hint">{note}</p>}
    </>
  );
}
