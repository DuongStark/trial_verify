import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { OtpInput } from './OtpInput';

function ControlledOtp({
  onComplete,
}: {
  onComplete?: (code: string) => void;
}) {
  const [val, setVal] = useState('');
  return <OtpInput value={val} onChange={setVal} onComplete={onComplete} />;
}

describe('OtpInput', () => {
  it('renders 6 numeric inputs and advances focus while typing digits', async () => {
    const user = userEvent.setup();
    const onComplete = vi.fn();
    render(<ControlledOtp onComplete={onComplete} />);

    const inputs = screen.getAllByRole('textbox');
    expect(inputs).toHaveLength(6);
    expect(inputs[0]).toHaveAttribute('inputmode', 'numeric');

    await user.click(inputs[0]);
    await user.keyboard('123456');

    expect(inputs.map((el) => (el as HTMLInputElement).value)).toEqual([
      '1',
      '2',
      '3',
      '4',
      '5',
      '6',
    ]);
    expect(onComplete).toHaveBeenCalledWith('123456');
  });

  it('populates all 6 digits on paste and ignores non-digits', async () => {
    const user = userEvent.setup();
    const onComplete = vi.fn();
    render(<ControlledOtp onComplete={onComplete} />);

    const inputs = screen.getAllByRole('textbox');
    await user.click(inputs[0]);
    await user.paste('ab98-76-54');

    expect(inputs.map((el) => (el as HTMLInputElement).value)).toEqual([
      '9',
      '8',
      '7',
      '6',
      '5',
      '4',
    ]);
    expect(onComplete).toHaveBeenCalledWith('987654');
  });

  it('moves focus back and deletes previous digit on Backspace', async () => {
    const user = userEvent.setup();
    render(<ControlledOtp />);

    const inputs = screen.getAllByRole('textbox');
    await user.click(inputs[0]);
    await user.keyboard('45{Backspace}{Backspace}');

    expect((inputs[0] as HTMLInputElement).value).toBe('');
    expect((inputs[1] as HTMLInputElement).value).toBe('');
  });
});
