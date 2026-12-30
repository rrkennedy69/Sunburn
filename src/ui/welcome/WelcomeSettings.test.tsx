import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WELCOME_EVENT, isUnlocked, readProfile, setUnlocked, writeProfile } from '@/state/profile';
import { WelcomeSettings } from './WelcomeSettings';

const machine = vi.hoisted(() => ({ jobActive: false }));
vi.mock('@/serial/machine', () => ({
  useMachineSelector: (select: (s: typeof machine) => unknown) => select(machine),
}));

const profile = {
  avatar: 'fox',
  name: 'Sam',
  email: 'me@example.com',
  salt: 'c2FsdA==',
  pass: 'hash',
  wrong: 0,
  until: 0,
};
const asked: string[] = [];
const listen = (event: Event) => asked.push((event as CustomEvent<string>).detail);

beforeEach(() => {
  localStorage.clear();
  machine.jobActive = false;
  asked.length = 0;
  window.addEventListener(WELCOME_EVENT, listen);
});
afterEach(() => window.removeEventListener(WELCOME_EVENT, listen));

describe('ui/WelcomeSettings', () => {
  it('offers to set it up, or locks and removes it', async () => {
    const onLeave = vi.fn();
    const first = render(<WelcomeSettings onLeave={onLeave} />);
    await userEvent.click(screen.getByRole('button', { name: 'Set up' }));
    expect(asked).toEqual(['hello']);
    expect(onLeave).toHaveBeenCalled();
    first.unmount();

    writeProfile(profile);
    setUnlocked(true);
    render(<WelcomeSettings onLeave={onLeave} />);
    await userEvent.click(screen.getByRole('button', { name: 'Lock now' }));
    expect(asked).toEqual(['hello', 'lock']);
    expect(isUnlocked()).toBe(false);

    await userEvent.click(screen.getByRole('button', { name: 'Remove passcode' }));
    expect(readProfile()).not.toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Remove the passcode?' }));
    expect(readProfile()).toBeNull();
  });

  it('does not cover Stop while a job is running', () => {
    writeProfile(profile);
    machine.jobActive = true;
    render(<WelcomeSettings onLeave={() => undefined} />);
    expect(screen.getByRole('button', { name: 'Lock now' })).toBeDisabled();
    expect(screen.getByText(/while a job is running/)).toBeInTheDocument();
  });
});
