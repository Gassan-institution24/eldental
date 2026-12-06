import { alpha, useTheme } from '@mui/material/styles';
import { memo, useEffect, useState, type ChangeEvent, type KeyboardEvent } from 'react';
import { usePerioGeometry, type Direction, type Severity } from './perioLayout';

const ARROWS: Record<string, Direction> = {
  ArrowLeft: 'left',
  ArrowRight: 'right',
  ArrowUp: 'up',
  ArrowDown: 'down',
};

type Props = {
  kind: 'pd' | 'gm';
  value: number | null;
  disabled?: boolean;
  readOnly?: boolean;
  severity: Severity;
  inputRef?: (el: HTMLInputElement | null) => void;
  label: string;
  onCommit: (value: number | null) => void;
  onToggle: (flag: 'bop' | 'sup') => void;
  onNavigate: (direction: Direction) => void;
  onAdvance: () => void;
};

/**
 * One measurement cell (PD or GM) for one probing site. A plain <input>: the chart holds a
 * few hundred of them, and a full MUI TextField each would be far heavier than needed.
 *
 * PD entry is built for speed: a single digit 2–9 is committed and the cursor jumps to the
 * next site; "1" waits for a second digit (10–15) or Enter/→. GM accepts a leading "-"
 * (enlargement) and does not auto-advance. In any cell, "b" toggles bleeding and "s"
 * suppuration for that site.
 */
function PerioCellInner({
  kind,
  value,
  disabled,
  readOnly,
  severity,
  inputRef,
  label,
  onCommit,
  onToggle,
  onNavigate,
  onAdvance,
}: Props) {
  const theme = useTheme();
  const { CELL_W, ROW_H, FONT } = usePerioGeometry();
  const shown = value === null ? '' : String(value);
  // GM needs a local draft so a lone "-" can be typed before its digits.
  const [text, setText] = useState(shown);
  useEffect(() => setText(shown), [shown]);

  const handleChange = (event: ChangeEvent<HTMLInputElement>) => {
    if (readOnly) return;
    const raw = event.target.value;
    if (kind === 'pd') {
      const digits = raw.replace(/\D/g, '').slice(0, 2);
      if (!digits) {
        onCommit(null);
        return;
      }
      onCommit(Number(digits));
      if (digits.length === 2 || digits !== '1') onAdvance();
      return;
    }
    if (!/^-?\d{0,2}$/.test(raw)) return;
    setText(raw);
    if (raw === '') onCommit(null);
    else if (raw !== '-') onCommit(Number(raw));
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    const dir = ARROWS[event.key];
    if (dir) {
      event.preventDefault();
      onNavigate(dir);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      onAdvance();
    } else if (!readOnly && (event.key === 'b' || event.key === 'B')) {
      event.preventDefault();
      onToggle('bop');
    } else if (!readOnly && (event.key === 's' || event.key === 'S')) {
      event.preventDefault();
      onToggle('sup');
    }
  };

  let color = theme.palette.text.primary;
  if (severity === 'alert') color = theme.palette.error.main;
  else if (severity === 'warn') color = theme.palette.warning.dark;

  let background = theme.palette.background.paper;
  if (disabled) background = 'transparent';
  else if (severity === 'alert') background = alpha(theme.palette.error.main, 0.12);
  else if (severity === 'warn') background = alpha(theme.palette.warning.main, 0.14);

  return (
    <input
      ref={inputRef}
      value={kind === 'gm' ? text : shown}
      disabled={disabled}
      readOnly={readOnly}
      inputMode="numeric"
      autoComplete="off"
      aria-label={label}
      title={label}
      onFocus={(e) => e.target.select()}
      onChange={handleChange}
      onKeyDown={handleKeyDown}
      style={{
        width: CELL_W,
        height: ROW_H - 4,
        padding: 0,
        margin: 0,
        border: `1px solid ${disabled ? 'transparent' : theme.palette.divider}`,
        borderRadius: 4,
        textAlign: 'center',
        fontSize: FONT,
        fontWeight: severity ? 700 : 500,
        fontFamily: 'inherit',
        color,
        backgroundColor: background,
        outline: 'none',
        cursor: readOnly || disabled ? 'default' : 'text',
      }}
    />
  );
}

export const PerioCell = memo(PerioCellInner);
