import { Box, Stack, Typography } from '@mui/material';
import { alpha, useTheme } from '@mui/material/styles';
import { useTranslation } from 'react-i18next';
import type { PerioSummaryData } from './perioMath';

type Tone = 'warning' | 'error' | null;

/** Highlight for a statistic: warning from `warnAt`, error from `alertAt`. */
const toneFor = (value: number | null, warnAt: number, alertAt: number): Tone => {
  if (value === null) return null;
  if (value >= alertAt) return 'error';
  if (value >= warnAt) return 'warning';
  return null;
};

/** Derived statistics for the exam on screen, recomputed from the measurements every render. */
export function PerioSummary({ summary }: { summary: PerioSummaryData }) {
  const theme = useTheme();
  const { t } = useTranslation('clinical');
  const mm = t('perio.mm');
  const fmt = (value: number | null, suffix = '') => (value === null ? '—' : `${value}${suffix}`);

  const tiles: { k: string; value: string; sub?: string; tone?: Tone }[] = [
    { k: 'charted', value: fmt(summary.chartedSites) },
    {
      k: 'bop',
      value: fmt(summary.bopPercent, '%'),
      sub: `${summary.bleedingSites} ${t('perio.sitesUnit')}`,
      tone: toneFor(summary.bopPercent, 10, 30),
    },
    { k: 'maxPd', value: fmt(summary.maxPd, ` ${mm}`), tone: toneFor(summary.maxPd, 4, 6) },
    { k: 'avgPd', value: fmt(summary.avgPd, ` ${mm}`) },
    { k: 'maxCal', value: fmt(summary.maxCal, ` ${mm}`), tone: toneFor(summary.maxCal, 3, 5) },
    { k: 'avgCal', value: fmt(summary.avgCal, ` ${mm}`) },
    { k: 'pd4', value: fmt(summary.sitesPd4), tone: toneFor(summary.sitesPd4, 1, Infinity) },
    { k: 'pd5', value: fmt(summary.sitesPd5), tone: toneFor(summary.sitesPd5, 1, Infinity) },
    { k: 'pd6', value: fmt(summary.sitesPd6), tone: toneFor(summary.sitesPd6, Infinity, 1) },
    { k: 'sup', value: fmt(summary.suppurationSites), sub: t('perio.sitesUnit') },
    { k: 'plaque', value: fmt(summary.plaquePercent, '%'), sub: t('perio.ofTeeth') },
  ];

  return (
    <Box
      sx={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(118px, 1fr))', gap: 1 }}
    >
      {tiles.map((tile) => {
        const color = tile.tone ? theme.palette[tile.tone].main : null;
        return (
          <Stack
            key={tile.k}
            sx={{
              px: 1.25,
              py: 0.9,
              borderRadius: 1.5,
              border: '1px solid',
              borderColor: color ? alpha(color, 0.5) : 'divider',
              backgroundColor: color ? alpha(color, 0.07) : 'background.paper',
            }}
          >
            <Typography variant="caption" color="text.secondary" noWrap>
              {t(`perio.stats.${tile.k}`)}
            </Typography>
            <Typography
              variant="subtitle1"
              dir="ltr"
              sx={{ fontWeight: 800, color: color ?? 'text.primary', lineHeight: 1.3, textAlign: 'start' }}
            >
              {tile.value}
            </Typography>
            {tile.sub && (
              <Typography variant="caption" color="text.disabled" sx={{ fontSize: 10 }}>
                {tile.sub}
              </Typography>
            )}
          </Stack>
        );
      })}
    </Box>
  );
}
