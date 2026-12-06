import { Box, Popover, TextField, Tooltip, Typography } from '@mui/material';
import { alpha, useTheme } from '@mui/material/styles';
import { memo, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type { ToothState } from '../../api';
import { toothType } from '../odontogram/teeth';
import { PerioCell } from './PerioCell';
import { PerioGraph, PerioGraphAxis } from './PerioGraph';
import { pdSeverity, usePerioGeometry, type Arch, type PerioNav } from './perioLayout';
import {
  calOf,
  isImplant,
  isProbeable,
  screenSiteOrder,
  type Draft,
  type DraftTooth,
  type Side,
  type Site,
  type SiteKey,
  type ToothField,
} from './perioMath';
import { rootCount } from './toothShapes';

/** Same tooth-type colours as Hakeemna's odontogram row: incisor blue · canine red · posterior green. */
const NUMBER_COLORS = { incisor: '#1E88E5', canine: '#E53935', premolar: '#2E9E5B', molar: '#2E9E5B' };
const ROMAN = ['', 'I', 'II', 'III'];

export type PerioActions = {
  setPd: (fdi: number, site: SiteKey, value: number | null) => void;
  setGm: (fdi: number, site: SiteKey, value: number | null) => void;
  toggleSiteFlag: (fdi: number, site: SiteKey, flag: 'bop' | 'sup') => void;
  setToothField: <F extends ToothField>(fdi: number, field: F, value: DraftTooth[F]) => void;
};

/* ---------- row scaffolding ----------
 * Physical positions use inline `style`, never `sx`: the RTL style plugin would flip
 * left/right under the Arabic theme, and a dental chart's anatomy must not mirror.
 */
function Row({
  label,
  sublabel,
  height,
  teeth,
  children,
  shaded,
}: {
  label: ReactNode;
  sublabel?: string;
  height?: number;
  teeth: number[];
  children: (fdi: number, index: number) => ReactNode;
  shaded?: boolean;
}) {
  const theme = useTheme();
  const { ROW_H, LABEL_W, TOOTH_W, MIDLINE_GAP } = usePerioGeometry();
  const half = teeth.length / 2;
  return (
    <div style={{ display: 'flex', alignItems: 'stretch', height: height ?? ROW_H }}>
      <div
        style={{
          position: 'sticky',
          left: 0,
          zIndex: 2,
          width: LABEL_W,
          flexShrink: 0,
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'center',
          paddingLeft: 8,
          paddingRight: 6,
          boxSizing: 'border-box',
          background: theme.palette.background.paper,
          borderRight: `1px solid ${theme.palette.divider}`,
        }}
      >
        {typeof label === 'string' ? (
          <Typography variant="caption" sx={{ fontWeight: 700, lineHeight: 1.1 }} noWrap>
            {label}
          </Typography>
        ) : (
          label
        )}
        {sublabel && (
          <Typography
            variant="caption"
            sx={{ fontSize: 10, color: 'text.secondary', lineHeight: 1.1 }}
            noWrap
          >
            {sublabel}
          </Typography>
        )}
      </div>
      {teeth.map((fdi, index) => (
        <div
          key={fdi}
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            width: TOOTH_W,
            flexShrink: 0,
            marginLeft: index === half ? MIDLINE_GAP : 0,
            borderLeft: index === half ? `2px solid ${theme.palette.divider}` : undefined,
            background: shaded ? alpha(theme.palette.text.primary, 0.025) : undefined,
          }}
        >
          {children(fdi, index)}
        </div>
      ))}
    </div>
  );
}

/** A value cycled 0 → 1 → 2 → 3 → 0 by clicking (shift-click steps back). */
function GradeButton({
  value,
  text,
  title,
  disabled,
  onChange,
}: {
  value: number;
  text: string;
  title: string;
  disabled?: boolean;
  onChange: (value: number) => void;
}) {
  const theme = useTheme();
  const { ROW_H } = usePerioGeometry();
  const active = value > 0;
  return (
    <Tooltip title={title} placement="top" arrow disableInteractive>
      <span>
        <button
          type="button"
          disabled={disabled}
          aria-label={`${title}: ${value}`}
          onClick={(e) => onChange(e.shiftKey ? (value + 3) % 4 : (value + 1) % 4)}
          style={{
            minWidth: 30,
            height: ROW_H - 6,
            padding: '0 4px',
            border: `1px solid ${active ? theme.palette.warning.main : theme.palette.divider}`,
            borderRadius: 4,
            background: active ? alpha(theme.palette.warning.main, 0.16) : 'transparent',
            color: active ? theme.palette.warning.dark : theme.palette.text.disabled,
            fontSize: 11,
            fontWeight: 700,
            fontFamily: 'inherit',
            cursor: disabled ? 'default' : 'pointer',
          }}
        >
          {active ? text : '·'}
        </button>
      </span>
    </Tooltip>
  );
}

/** Bleeding (red) and suppuration (amber) toggles for one site. */
function SiteFlags({
  site,
  disabled,
  onToggle,
}: {
  site: Site | undefined;
  disabled: boolean;
  onToggle: (flag: 'bop' | 'sup') => void;
}) {
  const theme = useTheme();
  const { t } = useTranslation('clinical');
  const { CELL_W } = usePerioGeometry();
  const charted = Boolean(site?.pd);
  const dot = (flag: 'bop' | 'sup', color: string, title: string) => {
    const on = Boolean(site?.[flag]);
    return (
      <button
        type="button"
        aria-label={title}
        aria-pressed={on}
        title={title}
        disabled={disabled || !charted}
        onClick={() => onToggle(flag)}
        style={{
          width: 9,
          height: 9,
          padding: 0,
          borderRadius: '50%',
          border: `1.5px solid ${charted ? color : theme.palette.divider}`,
          background: on ? color : 'transparent',
          cursor: disabled || !charted ? 'default' : 'pointer',
          opacity: charted ? 1 : 0.4,
        }}
      />
    );
  };
  return (
    <div style={{ width: CELL_W, display: 'flex', justifyContent: 'center', gap: 2 }}>
      {dot('bop', theme.palette.error.main, t('perio.bleeding'))}
      {dot('sup', theme.palette.warning.main, t('perio.suppuration'))}
    </div>
  );
}

/* ---------- one arch ---------- */

type Props = {
  arch: Arch;
  teeth: number[];
  draft: Draft;
  odontoMap: Record<string, ToothState>;
  readOnly: boolean;
  actions: PerioActions;
  nav: PerioNav;
};

function PerioArchInner({ arch, teeth, draft, odontoMap, readOnly, actions, nav }: Props) {
  const theme = useTheme();
  const { t } = useTranslation('clinical');
  const { CELL_W, LABEL_W, ROW_H, FONT } = usePerioGeometry();
  const [notesAnchor, setNotesAnchor] = useState<{ el: HTMLElement; fdi: number } | null>(null);

  const lingualName = arch === 'upper' ? t('perio.palatal') : t('perio.lingual');
  const sideName = (side: Side) => (side === 'buccal' ? t('perio.buccal') : lingualName);
  const toothOf = (fdi: number): Partial<DraftTooth> => draft[fdi] ?? {};
  const odontoOf = (fdi: number) => odontoMap[String(fdi)];
  const probeableOf = (fdi: number) => isProbeable(odontoOf(fdi));

  /* header rows: number, mobility, furcation, plaque */
  const numberRow = (
    <Row key="num" label={t('perio.tooth')} teeth={teeth} height={ROW_H + 6}>
      {(fdi) => {
        const probeable = probeableOf(fdi);
        const hasNotes = Boolean(toothOf(fdi).notes);
        return (
          <button
            type="button"
            onClick={(e) => setNotesAnchor({ el: e.currentTarget, fdi })}
            title={t('perio.toothNotes')}
            aria-label={`${fdi} · ${t('perio.toothNotes')}`}
            style={{
              border: 'none',
              background: 'transparent',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: 3,
              padding: '2px 4px',
              fontFamily: 'inherit',
            }}
          >
            <span
              style={{
                fontSize: FONT + 1,
                fontWeight: 800,
                color: probeable ? NUMBER_COLORS[toothType(fdi)] : theme.palette.text.disabled,
                textDecoration: probeable ? 'none' : 'line-through',
              }}
            >
              {fdi}
            </span>
            {isImplant(odontoOf(fdi)) && (
              <span
                style={{
                  fontSize: 9,
                  fontWeight: 700,
                  padding: '0 3px',
                  borderRadius: 3,
                  color: theme.palette.info.dark,
                  background: alpha(theme.palette.info.main, 0.16),
                }}
              >
                {t('perio.imp')}
              </span>
            )}
            {hasNotes && (
              <span
                style={{
                  width: 6,
                  height: 6,
                  borderRadius: '50%',
                  background: theme.palette.primary.main,
                }}
              />
            )}
          </button>
        );
      }}
    </Row>
  );

  const mobilityRow = (
    <Row key="mob" label={t('perio.mobility')} teeth={teeth} shaded>
      {(fdi) => (
        <GradeButton
          value={toothOf(fdi).mobility ?? 0}
          text={`M${toothOf(fdi).mobility ?? 0}`}
          title={`${t('perio.mobility')} (0–3)`}
          disabled={readOnly || !probeableOf(fdi)}
          onChange={(v) => actions.setToothField(fdi, 'mobility', v)}
        />
      )}
    </Row>
  );

  const furcationRow = (
    <Row key="fur" label={t('perio.furcation')} teeth={teeth} shaded>
      {(fdi) =>
        rootCount(fdi) > 1 ? (
          <GradeButton
            value={toothOf(fdi).furcation ?? 0}
            text={`F${ROMAN[toothOf(fdi).furcation ?? 0]}`}
            title={`${t('perio.furcation')} (I–III)`}
            disabled={readOnly || !probeableOf(fdi) || isImplant(odontoOf(fdi))}
            onChange={(v) => actions.setToothField(fdi, 'furcation', v)}
          />
        ) : null
      }
    </Row>
  );

  const plaqueRow = (
    <Row key="plq" label={t('perio.plaque')} teeth={teeth} shaded>
      {(fdi) => {
        const on = Boolean(toothOf(fdi).plaque);
        const disabled = readOnly || !probeableOf(fdi);
        return (
          <button
            type="button"
            aria-pressed={on}
            aria-label={`${fdi} · ${t('perio.plaque')}`}
            title={t('perio.plaque')}
            disabled={disabled}
            onClick={() => actions.setToothField(fdi, 'plaque', !on)}
            style={{
              width: 14,
              height: 14,
              padding: 0,
              borderRadius: 3,
              border: `1.5px solid ${probeableOf(fdi) ? theme.palette.info.main : theme.palette.divider}`,
              background: on ? theme.palette.info.main : 'transparent',
              cursor: disabled ? 'default' : 'pointer',
            }}
          />
        );
      }}
    </Row>
  );

  const header = [numberRow, mobilityRow, furcationRow, plaqueRow];

  /* side rows */
  const siteCells = (
    side: Side,
    fdi: number,
    index: number,
    render: (key: SiteKey, col: number) => ReactNode,
  ) =>
    screenSiteOrder(fdi, side).map((key, k) => (
      <div key={key} style={{ width: CELL_W, display: 'flex', justifyContent: 'center' }}>
        {render(key, index * 3 + k)}
      </div>
    ));

  const inputRow = (side: Side, kind: 'pd' | 'gm') => {
    const rowId = `${arch}-${side}-${kind}`;
    return (
      <Row
        key={rowId}
        label={kind === 'pd' ? t('perio.pd') : t('perio.gm')}
        sublabel={sideName(side)}
        teeth={teeth}
      >
        {(fdi, index) =>
          siteCells(side, fdi, index, (key, col) => {
            const site = toothOf(fdi).sites?.[key];
            const value = kind === 'pd' ? site?.pd : site?.gm;
            return (
              <PerioCell
                kind={kind}
                value={value ?? null}
                // GM belongs to a probed site; it opens once PD is entered.
                disabled={!probeableOf(fdi) || (kind === 'gm' && !site?.pd)}
                readOnly={readOnly}
                severity={kind === 'pd' ? pdSeverity(site?.pd) : null}
                inputRef={nav.register(rowId, col)}
                label={t('perio.siteLabel', {
                  tooth: fdi,
                  site: key,
                  what: kind === 'pd' ? t('perio.pocketDepth') : t('perio.gingivalMargin'),
                })}
                onCommit={(v) =>
                  kind === 'pd' ? actions.setPd(fdi, key, v) : actions.setGm(fdi, key, v)
                }
                onToggle={(flag) => actions.toggleSiteFlag(fdi, key, flag)}
                onNavigate={(dir) => nav.move(rowId, col, dir)}
                onAdvance={() => nav.advance(rowId, col)}
              />
            );
          })
        }
      </Row>
    );
  };

  const calRow = (side: Side) => (
    <Row key={`${side}-cal`} label={t('perio.cal')} sublabel={sideName(side)} teeth={teeth} shaded>
      {(fdi, index) =>
        siteCells(side, fdi, index, (key) => {
          const cal = probeableOf(fdi) ? calOf(toothOf(fdi).sites?.[key]) : null;
          return (
            <span
              style={{
                fontSize: FONT - 1,
                fontWeight: cal !== null && cal >= 5 ? 700 : 500,
                color:
                  cal !== null && cal >= 5 ? theme.palette.error.main : theme.palette.text.secondary,
              }}
            >
              {cal ?? ''}
            </span>
          );
        })
      }
    </Row>
  );

  const flagsRow = (side: Side) => (
    <Row
      key={`${side}-flags`}
      label={`${t('perio.bop')} · ${t('perio.sup')}`}
      sublabel={sideName(side)}
      teeth={teeth}
    >
      {(fdi, index) =>
        siteCells(side, fdi, index, (key) => (
          <SiteFlags
            site={probeableOf(fdi) ? toothOf(fdi).sites?.[key] : undefined}
            disabled={readOnly || !probeableOf(fdi)}
            onToggle={(flag) => actions.toggleSiteFlag(fdi, key, flag)}
          />
        ))
      }
    </Row>
  );

  const graph = (side: Side) => (
    <div key={`${side}-graph`} style={{ display: 'flex' }}>
      <div
        style={{
          position: 'sticky',
          left: 0,
          zIndex: 2,
          width: LABEL_W,
          flexShrink: 0,
          background: theme.palette.background.paper,
          borderRight: `1px solid ${theme.palette.divider}`,
        }}
      >
        <PerioGraphAxis arch={arch} width={LABEL_W - 1} />
      </div>
      <PerioGraph arch={arch} side={side} teeth={teeth} draft={draft} odontoMap={odontoMap} />
    </div>
  );

  // Outer side rows read outward-in (CAL, GM, PD, flags) above the graphs and inward-out
  // below them, so PD always sits next to the drawing it describes.
  const sideAbove = (side: Side) => [calRow(side), inputRow(side, 'gm'), inputRow(side, 'pd'), flagsRow(side)];
  const sideBelow = (side: Side) => [flagsRow(side), inputRow(side, 'pd'), inputRow(side, 'gm'), calRow(side)];

  const body =
    arch === 'upper'
      ? [...header, ...sideAbove('buccal'), graph('buccal'), graph('lingual'), ...sideBelow('lingual')]
      : [...sideAbove('lingual'), graph('lingual'), graph('buccal'), ...sideBelow('buccal'), ...[...header].reverse()];

  const notesTooth = notesAnchor ? toothOf(notesAnchor.fdi) : null;

  return (
    <>
      {body}
      <Popover
        open={Boolean(notesAnchor)}
        anchorEl={notesAnchor?.el}
        onClose={() => setNotesAnchor(null)}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
        transformOrigin={{ vertical: 'top', horizontal: 'center' }}
      >
        {notesAnchor && (
          <Box sx={{ p: 2, width: 280 }} dir="auto">
            <Typography variant="subtitle2" sx={{ mb: 1 }}>
              {t('perio.tooth')} {notesAnchor.fdi} — {t('perio.notes')}
            </Typography>
            <TextField
              fullWidth
              multiline
              minRows={3}
              size="small"
              autoFocus={!readOnly}
              value={notesTooth?.notes ?? ''}
              InputProps={{ readOnly }}
              inputProps={{ maxLength: 500, 'aria-label': t('perio.toothNotes') }}
              placeholder={readOnly ? '' : t('perio.toothNotesPlaceholder')}
              onChange={(e) => actions.setToothField(notesAnchor.fdi, 'notes', e.target.value)}
            />
          </Box>
        )}
      </Popover>
    </>
  );
}

export const PerioArch = memo(PerioArchInner);
