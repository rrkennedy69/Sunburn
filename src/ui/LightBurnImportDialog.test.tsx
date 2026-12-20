import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { parseLightBurnConfigFiles } from '@/io/lightburnConfig/parse';
import { SAMPLE_CLB, SAMPLE_LBDEV, SAMPLE_RUIDA_LBDEV, encode } from '@/io/lightburnConfig/fixtures';
import { LightBurnImportDialog } from './LightBurnImportDialog';

describe('LightBurnImportDialog', () => {
  it('lists found devices and materials and lets the user import them', async () => {
    const preview = parseLightBurnConfigFiles([
      { name: 'laser.lbdev', bytes: encode(SAMPLE_LBDEV) },
      { name: 'lib.clb', bytes: encode(SAMPLE_CLB) },
    ]);
    const onImported = vi.fn();
    render(<LightBurnImportDialog preview={preview} onClose={() => undefined} onImported={onImported} />);

    expect(screen.getByText('LightBurn Migration / Import Preview')).toBeInTheDocument();
    expect(screen.getByText(/Ortur LM2Pro/)).toBeInTheDocument();
    expect(screen.getByText(/Plywood — Cut/)).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Import selected' }));
    expect(onImported).toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Close' })).toBeInTheDocument();
  });

  it('shows the GRBL-only note for a Ruida device', () => {
    const preview = parseLightBurnConfigFiles([{ name: 'ruida.lbdev', bytes: encode(SAMPLE_RUIDA_LBDEV) }]);
    render(<LightBurnImportDialog preview={preview} onClose={() => undefined} />);
    expect(screen.getByText(/live control is GRBL only/)).toBeInTheDocument();
  });
});
