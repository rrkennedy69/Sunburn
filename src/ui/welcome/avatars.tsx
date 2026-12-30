interface AvatarArt {
  id: string;
  label: string;
  background: string;
  /** Drawn inside a 64 x 64 circle. Constant markup, never user input. */
  art: string;
}

/** The pictures of PrintCaddy's welcome screen, with a sun for SunBurn. */
export const AVATARS: AvatarArt[] = [
  {
    id: 'sun',
    label: 'Sun',
    background: '#fbe3bd',
    art: '<path d="M32 7v9M32 48v9M7 32h9M48 32h9M14.3 14.3l6.4 6.4M43.3 43.3l6.4 6.4M49.7 14.3l-6.4 6.4M20.7 43.3l-6.4 6.4" stroke="#c47a2c" stroke-width="5" stroke-linecap="round"/><circle cx="32" cy="32" r="14" fill="#f0a63f"/><circle cx="27" cy="30" r="2.2" fill="#22282b"/><circle cx="37" cy="30" r="2.2" fill="#22282b"/><path d="M27 36q5 5 10 0" stroke="#22282b" stroke-width="2" fill="none" stroke-linecap="round"/>',
  },
  {
    id: 'robot',
    label: 'Robot',
    background: '#cfe0f5',
    art: '<path d="M32 12v7" stroke="#5b6b7b" stroke-width="3"/><circle cx="32" cy="11" r="3.5" fill="#e0574c"/><rect x="14" y="19" width="36" height="29" rx="8" fill="#8fa3b8"/><rect x="19" y="25" width="26" height="13" rx="6" fill="#22303c"/><circle cx="26" cy="31.5" r="3" fill="#7fe3ff"/><circle cx="38" cy="31.5" r="3" fill="#7fe3ff"/><path d="M25 43h14" stroke="#22303c" stroke-width="2.5" stroke-linecap="round"/>',
  },
  {
    id: 'cat',
    label: 'Cat',
    background: '#ffe1c2',
    art: '<path d="M15 14 28 22H36L49 14V38Q49 52 32 52T15 38z" fill="#f0964a"/><path d="M18 19 25 23 18 28zM46 19 39 23 46 28z" fill="#ffd0a8"/><circle cx="24" cy="32" r="3" fill="#22282b"/><circle cx="40" cy="32" r="3" fill="#22282b"/><path d="M30 38h4l-2 2.500z" fill="#b2433b"/><path d="M32 41q-3 4-6 1M32 41q3 4 6 1M12 36h8M12 41l8-1M52 36h-8M52 41l-8-1" stroke="#22282b" stroke-width="1.6" fill="none" stroke-linecap="round"/>',
  },
  {
    id: 'dog',
    label: 'Dog',
    background: '#e6dccf',
    art: '<ellipse cx="32" cy="34" rx="16" ry="18" fill="#c99a63"/><path d="M18 18Q8 20 10 38q6 4 10-6zM46 18q10 2 8 20-6 4-10-6z" fill="#7a5230"/><circle cx="24" cy="32" r="3" fill="#22282b"/><circle cx="40" cy="32" r="3" fill="#22282b"/><ellipse cx="32" cy="42" rx="8" ry="6.5" fill="#f3e2c8"/><ellipse cx="32" cy="39" rx="3.5" ry="2.5" fill="#22282b"/><path d="M32 41v4" stroke="#22282b" stroke-width="1.6"/>',
  },
  {
    id: 'fox',
    label: 'Fox',
    background: '#d5ecd9',
    art: '<path d="M12 14 26 21H38L52 14 48 38 32 53 16 38z" fill="#e8703a"/><path d="M16 38 28 36 32 53zM48 38 36 36 32 53z" fill="#fff3e6"/><circle cx="24" cy="31" r="2.8" fill="#22282b"/><circle cx="40" cy="31" r="2.8" fill="#22282b"/><circle cx="32" cy="50" r="3" fill="#22282b"/>',
  },
  {
    id: 'owl',
    label: 'Owl',
    background: '#dcd3ee',
    art: '<path d="M16 14 26 18H38L48 14V40Q46 53 32 53T16 40z" fill="#7b62a8"/><circle cx="24" cy="30" r="8" fill="#fff"/><circle cx="40" cy="30" r="8" fill="#fff"/><circle cx="25" cy="30" r="3.5" fill="#22282b"/><circle cx="39" cy="30" r="3.5" fill="#22282b"/><path d="M29 36h6l-3 5z" fill="#f2b33d"/><path d="M25 45q3 3 7 0 4 3 7 0" stroke="#c9b8ea" stroke-width="2" fill="none"/>',
  },
  {
    id: 'astronaut',
    label: 'Astronaut',
    background: '#c9d3f2',
    art: '<circle cx="32" cy="31" r="19" fill="#f4f6fa"/><rect x="17" y="20" width="30" height="21" rx="10.5" fill="#24324f"/><path d="M21 27q3-4 9-4" stroke="#8fb7ff" stroke-width="3" fill="none" stroke-linecap="round"/><rect x="10" y="27" width="5" height="9" rx="2.5" fill="#e0574c"/><rect x="49" y="27" width="5" height="9" rx="2.5" fill="#e0574c"/><path d="M22 50h20" stroke="#aab6c8" stroke-width="4" stroke-linecap="round"/>',
  },
  {
    id: 'dragon',
    label: 'Dragon',
    background: '#f6d3d3',
    art: '<path d="M18 12 24 21H40L46 12 47 34Q46 53 32 53T17 34z" fill="#c8453f"/><path d="M28 21l4-8 4 8z" fill="#f2b33d"/><circle cx="24" cy="30" r="4" fill="#ffe28a"/><circle cx="40" cy="30" r="4" fill="#ffe28a"/><path d="M24 27v6M40 27v6" stroke="#22282b" stroke-width="2"/><ellipse cx="32" cy="43" rx="9" ry="6" fill="#e8706a"/><circle cx="29" cy="42" r="1.5" fill="#22282b"/><circle cx="35" cy="42" r="1.5" fill="#22282b"/>',
  },
  {
    id: 'octopus',
    label: 'Octopus',
    background: '#cdeef0',
    art: '<path d="M16 32Q16 13 32 13T48 32V46q-3 6-6 0-3 6-6 0-4 6-8 0-3 6-6 0-3 6-6 0-3 3-4 0z" fill="#e07aa6"/><circle cx="24" cy="32" r="3" fill="#22282b"/><circle cx="40" cy="32" r="3" fill="#22282b"/><path d="M28 38q4 4 8 0" stroke="#22282b" stroke-width="2" fill="none" stroke-linecap="round"/>',
  },
  {
    id: 'ghost',
    label: 'Ghost',
    background: '#3b3f54',
    art: '<path d="M16 32Q16 12 32 12T48 32V52L42.6 47 37.3 52 32 47 26.7 52 21.4 47 16 52z" fill="#f6f7fb"/><circle cx="24" cy="32" r="3" fill="#22282b"/><circle cx="40" cy="32" r="3" fill="#22282b"/><ellipse cx="32" cy="40" rx="3" ry="4" fill="#22282b"/>',
  },
  {
    id: 'pumpkin',
    label: 'Pumpkin',
    background: '#453a52',
    art: '<path d="M32 20q0-8 6-9" stroke="#5c8a3a" stroke-width="4" fill="none" stroke-linecap="round"/><ellipse cx="21" cy="35" rx="10" ry="15" fill="#e07a22"/><ellipse cx="43" cy="35" rx="10" ry="15" fill="#e07a22"/><ellipse cx="32" cy="35" rx="11" ry="16" fill="#f3933a"/><path d="M21 28l7 4h-8zM43 28l-7 4h8zM20 39l5 3 4-2 3 3 3-3 4 2 5-3q-3 9-12 9t-12-9z" fill="#22282b"/>',
  },
  {
    id: 'rocket',
    label: 'Rocket',
    background: '#fbe6b5',
    art: '<path d="M32 9Q44 20 42 40H22Q20 20 32 9z" fill="#f4f6fa"/><path d="M32 9q7 6 9 14H23q2-8 9-14z" fill="#e0574c"/><circle cx="32" cy="29" r="5" fill="#2f80d8" stroke="#24324f" stroke-width="2"/><path d="M22 32 14 44l8-2zM42 32l8 12-8-2z" fill="#e0574c"/><path d="M27 42h10l-5 13z" fill="#f2a33d"/>',
  },
];

export const DEFAULT_AVATAR = AVATARS[0].id;

export function Avatar({ id }: { id: string }) {
  const avatar = AVATARS.find((a) => a.id === id) ?? AVATARS[0];
  return (
    <svg viewBox="0 0 64 64" aria-hidden="true">
      <circle cx="32" cy="32" r="32" fill={avatar.background} />
      <g dangerouslySetInnerHTML={{ __html: avatar.art }} />
    </svg>
  );
}
