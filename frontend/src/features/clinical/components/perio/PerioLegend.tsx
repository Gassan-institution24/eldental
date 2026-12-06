import { Box, Stack, Typography } from '@mui/material';
import { alpha, useTheme } from '@mui/material/styles';
import { useTranslation } from 'react-i18next';

/** What every mark on the periodontal chart means, including the GM sign convention. */
export function PerioLegend() {
  const theme = useTheme();
  const { t } = useTranslation('clinical');

  const line = (color: string, dashed?: boolean) => (
    <svg width={22} height={10} aria-hidden="true">
      <line
        x1={0}
        x2={22}
        y1={5}
        y2={5}
        stroke={color}
        strokeWidth={2}
        strokeDasharray={dashed ? '4 3' : undefined}
      />
    </svg>
  );
  const dot = (fill: string, stroke: string) => (
    <svg width={12} height={12} aria-hidden="true">
      <circle cx={6} cy={6} r={4} fill={fill} stroke={stroke} strokeWidth={1.5} />
    </svg>
  );
  const swatch = (color: string) => (
    <Box
      sx={{
        width: 16,
        height: 12,
        borderRadius: 0.5,
        backgroundColor: alpha(color, 0.18),
        border: `1px solid ${alpha(color, 0.5)}`,
      }}
    />
  );

  const items = [
    { k: 'pd', icon: <b>{t('perio.pd')}</b> },
    { k: 'gm', icon: <b>{t('perio.gm')}</b> },
    { k: 'cal', icon: <b>{t('perio.cal')}</b> },
    { k: 'marginLine', icon: line(theme.palette.primary.main) },
    { k: 'pocketLine', icon: line(theme.palette.error.main) },
    { k: 'cej', icon: line(theme.palette.text.disabled, true) },
    { k: 'bop', icon: dot(theme.palette.error.main, theme.palette.error.main) },
    { k: 'sup', icon: dot('none', theme.palette.warning.main) },
    { k: 'pd45', icon: swatch(theme.palette.warning.main) },
    { k: 'pd6', icon: swatch(theme.palette.error.main) },
    { k: 'mobility', icon: <b dir="ltr">M1–3</b> },
    { k: 'furcation', icon: <b dir="ltr">F I–III</b> },
  ];

  return (
    <Stack spacing={0.75}>
      <Box
        sx={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fill, minmax(230px, 1fr))',
          columnGap: 2,
          rowGap: 0.5,
        }}
      >
        {items.map((item) => (
          <Stack key={item.k} direction="row" alignItems="center" spacing={1}>
            <Box
              sx={{
                minWidth: 44,
                display: 'flex',
                justifyContent: 'center',
                fontSize: 11,
                color: 'text.secondary',
              }}
            >
              {item.icon}
            </Box>
            <Typography variant="caption" color="text.secondary">
              {t(`perio.legend.${item.k}`)}
            </Typography>
          </Stack>
        ))}
      </Box>
      <Typography variant="caption" color="text.disabled">
        {t('perio.keyboard')}
      </Typography>
    </Stack>
  );
}
