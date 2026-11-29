import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { store, type WorkspaceApi } from '@/state/store';
import { WorkspaceContext } from './common';
import { MenuBar } from './MenuBar';
import { MainToolbar } from './Toolbars';
import { WelcomeDialog } from './WelcomeDialog';

function workspace(): WorkspaceApi {
  return {
    openDocument: vi.fn(async () => false),
    openLightBurn: vi.fn(async () => undefined),
    importFile: vi.fn(async () => undefined),
    newDocument: vi.fn(),
    openPath: vi.fn(async () => false),
  } as unknown as WorkspaceApi;
}

afterEach(() => {
  act(() => {
    store.setState({ dirty: false });
  });
});

describe('file picker gesture', () => {
  it('starts Open, Open LightBurn, and Import in the menu click, even if the document is dirty', () => {
    act(() => {
      store.setState({ dirty: true });
    });
    const api = workspace();
    render(
      <WorkspaceContext.Provider value={api}>
        <MenuBar />
      </WorkspaceContext.Provider>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'File' }));
    fireEvent.click(screen.getByRole('button', { name: /^Open…/ }));
    fireEvent.click(screen.getByRole('button', { name: 'File' }));
    fireEvent.click(screen.getByRole('button', { name: /Open LightBurn Project/ }));
    fireEvent.click(screen.getByRole('button', { name: 'File' }));
    fireEvent.click(screen.getByRole('button', { name: /^Import…/ }));

    expect(api.openDocument).toHaveBeenCalledTimes(1);
    expect(api.openLightBurn).toHaveBeenCalledTimes(1);
    expect(api.importFile).toHaveBeenCalledTimes(1);
  });

  it('starts Open and Import from the toolbar click without waiting', () => {
    act(() => {
      store.setState({ dirty: true });
    });
    const api = workspace();
    render(
      <WorkspaceContext.Provider value={api}>
        <MainToolbar />
      </WorkspaceContext.Provider>,
    );

    fireEvent.click(screen.getByTitle('Open (Ctrl+O)'));
    fireEvent.click(screen.getByTitle('Import artwork (Ctrl+I)'));

    expect(api.openDocument).toHaveBeenCalledTimes(1);
    expect(api.importFile).toHaveBeenCalledTimes(1);
  });

  it('starts Open Project from the welcome dialog in the tap', () => {
    const api = workspace();
    render(
      <WorkspaceContext.Provider value={api}>
        <WelcomeDialog onClose={() => undefined} />
      </WorkspaceContext.Provider>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Open Project…' }));
    expect(api.openDocument).toHaveBeenCalledTimes(1);
  });
});
