import { Alert, Box, Button, Chip, MenuItem, Select, Stack, TextField, Typography } from '@mui/material';
import { useTheme } from '@mui/material/styles';
import { Activity, Copy, Save } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { usePatientContext } from '@/features/patients/pages/PatientWorkspace';
import { useSchedulingLookups } from '@/features/scheduling/components/lookups';
import { getErrorMessage } from '@/lib/api/apiError';
import { formatDate, todayLocal } from '@/lib/dates';
import { EmptyState, ErrorState, PageSkeleton } from '@/shared/components/States';
import { usePermission } from '@/shared/rbac/usePermission';
import { useChart, usePerio, usePerioMutations, type PerioExam } from '../../api';
import { LOWER_PERMANENT, LOWER_PRIMARY, UPPER_PERMANENT, UPPER_PRIMARY } from '../odontogram/teeth';
import { PerioArch, type PerioActions } from './PerioArch';
import { PerioLegend } from './PerioLegend';
import { PerioSummary } from './PerioSummary';
import { fitCellWidth, makeGeometry, PerioGeometryContext, usePerioNav } from './perioLayout';
import { computePerioSummary, examToDraft, isProbeable } from './perioMath';
import { usePerioExam, type PerioSaveInput } from './usePerioExam';

const CURRENT = 'current';
const noop = () => undefined;

/**
 * Periodontal chart (07 §6), same look and behaviour as Hakeemna's periodontogram.
 *
 * Today's exam is the editable one; earlier exams are read-only history. Tooth status
 * (missing, implant, pontic) comes from the patient's odontogram and is never written here.
 * Measurements are saved in one request with the Save button.
 */
export function PerioTab() {
  const theme = useTheme();
  const { t, i18n } = useTranslation('clinical');
  const { patient } = usePatientContext();
  const { can } = usePermission();
  const canWrite = can('clinical.perio.write');
  const exams = usePerio(patient.id);
  const muts = usePerioMutations(patient.id);
  const chart = useChart(patient.id, { enabled: can('clinical.chart.read') });
  const { dentistById } = useSchedulingLookups();

  const today = todayLocal();
  const list = useMemo(
    () => [...(exams.data ?? [])].sort((a, b) => b.examDate.localeCompare(a.examDate)),
    [exams.data],
  );
  const currentExam = useMemo(() => list.find((e) => e.examDate === today) ?? null, [list, today]);
  const previousExams = useMemo(() => list.filter((e) => e.examDate !== today), [list, today]);

  const { create, update } = muts;
  const onSave = useCallback(
    ({ teeth, notes, version }: PerioSaveInput): Promise<PerioExam> =>
      currentExam
        ? update.mutateAsync({ id: currentExam.id, version, teeth, notes })
        : create.mutateAsync({ examDate: today, teeth, notes }),
    [currentExam, create, update, today],
  );
  const exam = usePerioExam({ currentExam, onSave });

  // Which exam is on screen: today's (editable) or an earlier one (history).
  const [selected, setSelected] = useState<string>(CURRENT);
  const hasCurrent = canWrite || Boolean(currentExam);
  useEffect(() => {
    if (!hasCurrent && selected === CURRENT && previousExams[0]) setSelected(previousExams[0].id);
  }, [hasCurrent, selected, previousExams]);

  const viewingCurrent = selected === CURRENT;
  const shownExam = viewingCurrent ? currentExam : (list.find((e) => e.id === selected) ?? null);
  const draft = useMemo(
    () => (viewingCurrent ? exam.draft : examToDraft(shownExam)),
    [viewingCurrent, exam.draft, shownExam],
  );
  const editable = canWrite && viewingCurrent;

  // Warn before leaving the page with unsaved measurements.
  useEffect(() => {
    if (!exam.isDirty) return undefined;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [exam.isDirty]);

  /* teeth, from the chart's dentition and the odontogram's tooth records */
  const primary = chart.data?.dentition === 'primary';
  const upper = primary ? UPPER_PRIMARY : UPPER_PERMANENT;
  const lower = primary ? LOWER_PRIMARY : LOWER_PERMANENT;
  const odontoMap = useMemo(() => chart.data?.teeth ?? {}, [chart.data?.teeth]);
  const probeableFdis = useMemo(
    () => [...upper, ...lower].filter((fdi) => isProbeable(odontoMap[String(fdi)])),
    [upper, lower, odontoMap],
  );
  const summary = useMemo(() => computePerioSummary(draft, probeableFdis), [draft, probeableFdis]);
  const nav = usePerioNav(upper.length * 3);

  // Fill the width the chart is given, re-measured on every resize.
  const [chartEl, setChartEl] = useState<HTMLDivElement | null>(null);
  const [chartWidth, setChartWidth] = useState(0);
  useEffect(() => {
    if (!chartEl) return undefined;
    const measure = () => setChartWidth(chartEl.clientWidth);
    measure();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(measure);
    observer.observe(chartEl);
    return () => observer.disconnect();
  }, [chartEl]);
  const geometry = useMemo(
    () => makeGeometry(fitCellWidth(chartWidth, upper.length)),
    [chartWidth, upper.length],
  );

  const actions = useMemo<PerioActions>(
    () =>
      editable
        ? {
            setPd: exam.setPd,
            setGm: exam.setGm,
            toggleSiteFlag: exam.toggleSiteFlag,
            setToothField: exam.setToothField,
          }
        : { setPd: noop, setGm: noop, toggleSiteFlag: noop, setToothField: noop },
    [editable, exam.setPd, exam.setGm, exam.toggleSiteFlag, exam.setToothField],
  );

  if (exams.isLoading) return <PageSkeleton rows={5} />;
  if (exams.error) return <ErrorState error={exams.error} onRetry={() => void exams.refetch()} />;
  if (!canWrite && list.length === 0)
    return <EmptyState title={t('perio.empty')} description={t('perio.emptyHint')} />;

  /* status */
  let statusChip = null;
  if (viewingCurrent && canWrite) {
    if (exam.status === 'saving')
      statusChip = <Chip size="small" color="info" variant="outlined" label={t('perio.saving')} />;
    else if (exam.isDirty)
      statusChip = <Chip size="small" color="warning" variant="outlined" label={t('perio.unsaved')} />;
    else if (exam.status === 'saved')
      statusChip = <Chip size="small" color="success" variant="outlined" label={t('perio.savedChip')} />;
  }

  const lang = i18n.resolvedLanguage ?? 'ar';
  const examLabel = (e: PerioExam) => {
    const by = dentistById.get(e.examinerId)?.name;
    return `${formatDate(e.examDate, lang)}${by ? ` — ${by}` : ''}`;
  };

  return (
    <Stack spacing={2}>
      {/* top bar */}
      <Stack direction="row" alignItems="center" flexWrap="wrap" gap={1.5}>
        <Box sx={{ color: 'primary.main', display: 'flex' }}>
          <Activity size={20} aria-hidden />
        </Box>
        <Typography variant="subtitle1" fontWeight={700} component="h2">
          {t('perio.title')}
        </Typography>

        <Select
          size="small"
          value={selected}
          onChange={(e) => setSelected(e.target.value)}
          inputProps={{ 'aria-label': t('perio.exam') }}
          sx={{ minWidth: 220, '& .MuiSelect-select': { py: 0.6, fontSize: '0.8rem' } }}
        >
          {hasCurrent && (
            <MenuItem value={CURRENT}>
              {t('perio.today')}
              {currentExam ? ` — ${formatDate(currentExam.examDate, lang)}` : ` (${t('perio.new')})`}
            </MenuItem>
          )}
          {previousExams.map((e) => (
            <MenuItem key={e.id} value={e.id}>
              {examLabel(e)}
            </MenuItem>
          ))}
        </Select>

        {!viewingCurrent && (
          <Chip size="small" variant="outlined" label={t('perio.previousReadOnly')} />
        )}

        <Box sx={{ flex: 1 }} />

        {statusChip}

        {editable && previousExams[0] && (
          <Button
            size="small"
            variant="outlined"
            startIcon={<Copy size={16} />}
            onClick={() => previousExams[0] && exam.copyFrom(previousExams[0])}
          >
            {t('perio.copyPrevious')}
          </Button>
        )}

        {editable && exam.isDirty && (
          <Button size="small" color="inherit" onClick={exam.discard}>
            {t('perio.discard')}
          </Button>
        )}

        {editable && (
          <Button
            size="small"
            variant="contained"
            startIcon={<Save size={16} />}
            disabled={!exam.isDirty || exam.status === 'saving'}
            onClick={() => void exam.save()}
          >
            {t('perio.save')}
          </Button>
        )}
      </Stack>

      {exam.error && viewingCurrent && (
        <Alert severity="error">
          {exam.error.conflict ? t('perio.conflict') : getErrorMessage(exam.error.cause, t)}
        </Alert>
      )}

      <PerioSummary summary={summary} />

      {/* the chart: anatomical layout, always left-to-right, also in Arabic */}
      <Box
        dir="ltr"
        ref={setChartEl}
        sx={{
          border: '1px solid',
          borderColor: 'divider',
          borderRadius: '14px',
          backgroundColor: 'background.paper',
          overflowX: 'auto',
          py: 1,
        }}
      >
        <PerioGeometryContext.Provider value={geometry}>
          <Box sx={{ width: 'max-content', mx: 'auto' }}>
            <Typography
              variant="overline"
              sx={{ display: 'block', textAlign: 'center', color: 'text.secondary' }}
            >
              {t('perio.upperJaw')}
            </Typography>
            <PerioArch
              arch="upper"
              teeth={upper}
              draft={draft}
              odontoMap={odontoMap}
              readOnly={!editable}
              actions={actions}
              nav={nav}
            />
            <Box sx={{ height: 2, my: 1.5, backgroundColor: theme.palette.divider }} />
            <PerioArch
              arch="lower"
              teeth={lower}
              draft={draft}
              odontoMap={odontoMap}
              readOnly={!editable}
              actions={actions}
              nav={nav}
            />
            <Typography
              variant="overline"
              sx={{ display: 'block', textAlign: 'center', color: 'text.secondary' }}
            >
              {t('perio.lowerJaw')}
            </Typography>
          </Box>
        </PerioGeometryContext.Provider>
      </Box>

      <TextField
        size="small"
        multiline
        minRows={2}
        label={t('perio.notes')}
        value={viewingCurrent ? exam.notes : (shownExam?.notes ?? '')}
        onChange={(e) => editable && exam.changeNotes(e.target.value)}
        InputProps={{ readOnly: !editable }}
        inputProps={{ maxLength: 2000, dir: 'auto' }}
      />

      <PerioLegend />
    </Stack>
  );
}
