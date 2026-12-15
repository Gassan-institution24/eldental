import { Box, Typography, useTheme, type BoxProps, type TypographyProps } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { Link as RouterLink } from 'react-router-dom';
import { brand } from '@/theme/tokens';

const asset = (file: URL) => file.href;

/**
 * The smart-tooth logo (16_UX_UI_AND_VALIDATION.md §2). The files animate themselves, so they
 * work in a plain <img> under the page CSP. `ltr`/`rtl` start the tooth on the reading side.
 */
const LOGO = {
  light: {
    ltr: asset(new URL('../assets/brand/logo-moving-light-ltr.svg', import.meta.url)),
    rtl: asset(new URL('../assets/brand/logo-moving-light-rtl.svg', import.meta.url)),
    still: asset(new URL('../assets/brand/logo-still-light.svg', import.meta.url)),
  },
  dark: {
    ltr: asset(new URL('../assets/brand/logo-moving-dark-ltr.svg', import.meta.url)),
    rtl: asset(new URL('../assets/brand/logo-moving-dark-rtl.svg', import.meta.url)),
    still: asset(new URL('../assets/brand/logo-still-dark.svg', import.meta.url)),
  },
  color: {
    ltr: asset(new URL('../assets/brand/logo-moving-color-ltr.svg', import.meta.url)),
    rtl: asset(new URL('../assets/brand/logo-moving-color-rtl.svg', import.meta.url)),
    still: asset(new URL('../assets/brand/logo-still-color.svg', import.meta.url)),
  },
} as const;
const MARK = asset(new URL('../assets/brand/mark-moving.svg', import.meta.url));
const MARK_STILL = asset(new URL('../assets/brand/mark-still.svg', import.meta.url));
/** Width / height of the logo files. */
const LOGO_RATIO = 1159 / 404;

type MovingImageProps = { src: string; still: string; alt: string; width: number; height: number };

/** An animated image that stays still for people who ask their device for less motion. */
function MovingImage({ src, still, alt, width, height }: MovingImageProps) {
  return (
    <Box component="picture" sx={{ display: 'block', flexShrink: 0, lineHeight: 0 }}>
      <source media="(prefers-reduced-motion: reduce)" srcSet={still} />
      <img src={src} alt={alt} width={width} height={height} style={{ display: 'block' }} />
    </Box>
  );
}

/** The tooth alone, for narrow places such as the collapsed sidebar. */
export function LogoMark({ size = 36 }: { size?: number }) {
  const { t } = useTranslation();
  return (
    <MovingImage src={MARK} still={MARK_STILL} alt={t('appName')} width={size} height={size} />
  );
}

type LogoProps = {
  to?: string;
  subtitle?: string;
  size?: number;
  /** On a dark surface, whatever the theme. */
  light?: boolean;
  /** On a coloured surface: the whole name is white. */
  onColor?: boolean;
};

/** The moving logo: the tooth wakes up and turns into the name. Optionally links home. */
export function Logo({ to, subtitle, size = 36, light, onColor }: LogoProps) {
  const { t } = useTranslation();
  const theme = useTheme();
  const onDark = light || onColor;
  const files = LOGO[onColor ? 'color' : light || theme.palette.mode === 'dark' ? 'dark' : 'light'];
  const height = Math.round(size * 1.15);
  const content = (
    <Box sx={{ minWidth: 0 }}>
      <MovingImage
        src={theme.direction === 'rtl' ? files.rtl : files.ltr}
        still={files.still}
        alt={t('appName')}
        width={Math.round(height * LOGO_RATIO)}
        height={height}
      />
      {subtitle && (
        <Typography
          variant="caption"
          noWrap
          display="block"
          dir="auto"
          sx={{ color: onDark ? 'rgba(255,255,255,.7)' : 'text.secondary', lineHeight: 1.4 }}
        >
          {subtitle}
        </Typography>
      )}
    </Box>
  );
  if (!to) return content;
  return (
    <Box
      component={RouterLink}
      to={to}
      sx={{ textDecoration: 'none', color: 'inherit', display: 'inline-flex', minWidth: 0 }}
      aria-label={t('appName')}
    >
      {content}
    </Box>
  );
}

/** Text filled with the brand gradient. */
export function GradientText({
  children,
  ...rest
}: TypographyProps & { component?: React.ElementType }) {
  return (
    <Typography
      component="span"
      {...rest}
      sx={{
        backgroundImage: brand.gradient,
        WebkitBackgroundClip: 'text',
        backgroundClip: 'text',
        color: 'transparent',
        font: 'inherit',
        ...rest.sx,
      }}
    >
      {children}
    </Typography>
  );
}

/** Soft blurred colour blobs + dot grid used behind heroes and the auth panel. */
export function GlowBackdrop({ sx, dense }: BoxProps & { dense?: boolean }) {
  return (
    <Box
      aria-hidden
      sx={{ position: 'absolute', inset: 0, overflow: 'hidden', pointerEvents: 'none', ...sx }}
    >
      <Box
        sx={{
          position: 'absolute',
          width: 520,
          height: 520,
          borderRadius: '50%',
          top: -160,
          insetInlineStart: -120,
          background: brand.indigo,
          opacity: dense ? 0.45 : 0.22,
          filter: 'blur(110px)',
        }}
      />
      <Box
        sx={{
          position: 'absolute',
          width: 460,
          height: 460,
          borderRadius: '50%',
          top: 40,
          insetInlineEnd: -140,
          background: brand.cyan,
          opacity: dense ? 0.35 : 0.18,
          filter: 'blur(120px)',
        }}
      />
      <Box
        sx={{
          position: 'absolute',
          width: 380,
          height: 380,
          borderRadius: '50%',
          bottom: -160,
          insetInlineStart: '35%',
          background: brand.violet,
          opacity: dense ? 0.4 : 0.16,
          filter: 'blur(120px)',
        }}
      />
      <Box
        sx={(theme) => ({
          position: 'absolute',
          inset: 0,
          backgroundImage: `radial-gradient(${theme.palette.mode === 'dark' || dense ? 'rgba(255,255,255,.07)' : 'rgba(15,23,42,.06)'} 1px, transparent 1px)`,
          backgroundSize: '22px 22px',
          maskImage: 'radial-gradient(ellipse at center, #000 30%, transparent 75%)',
        })}
      />
    </Box>
  );
}
