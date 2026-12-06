import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  Grid,
  MenuItem,
  Stack,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
} from '@mui/material';
import { FilePen, Lock, Plus, Save } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { z } from 'zod';
import { usePatientContext } from '@/features/patients/pages/PatientWorkspace';
import { useSchedulingLookups } from '@/features/scheduling/components/lookups';
import { formatDateTime } from '@/lib/dates';
import { freeText, optional } from '@/shared/generated/validation/fields';
import { useConfirm } from '@/shared/components/ConfirmDialog';
import { EmptyState, ErrorState, PageSkeleton } from '@/shared/components/States';
import { Form } from '@/shared/form/Form';
import { RHFTextField } from '@/shared/form/RHFTextField';
import { useAppForm } from '@/shared/form/useAppForm';
import { useNotify } from '@/shared/hooks/useNotify';
import { usePermission } from '@/shared/rbac/usePermission';
import {
  noteTemplatesApi,
  useNoteMutations,
  useNotes,
  type ClinicalNote,
} from '../api';

/* ---------------- notes (07 §5) ---------------- */

const SOAP = ['subjective', 'objective', 'assessment', 'plan'] as const;
const noteSchema = z
  .object({
    format: z.enum(['soap', 'free']),
    subjective: optional(freeText(5000)),
    objective: optional(freeText(5000)),
    assessment: optional(freeText(5000)),
    plan: optional(freeText(5000)),
    text: optional(freeText(10000)),
  })
  .superRefine((v, ctx) => {
    const filled = v.format === 'free' ? Boolean(v.text) : SOAP.some((k) => Boolean(v[k]));
    if (!filled)
      ctx.addIssue({
        code: 'custom',
        path: [v.format === 'free' ? 'text' : 'subjective'],
        message: 'required',
      });
  });
type NoteValues = z.input<typeof noteSchema>;

export function NotesTab() {
  const { t, i18n } = useTranslation('clinical');
  const { patient } = usePatientContext();
  const notes = useNotes(patient.id);
  const muts = useNoteMutations(patient.id);
  const sched = useSchedulingLookups();
  const notify = useNotify();
  const confirm = useConfirm();
  const { can, session } = usePermission();
  const [editing, setEditing] = useState<{ note?: ClinicalNote; amend?: boolean } | null>(null);

  if (notes.isLoading) return <PageSkeleton rows={4} />;
  if (notes.error) return <ErrorState error={notes.error} onRetry={() => void notes.refetch()} />;
  const list = notes.data ?? [];
  const mine = (n: ClinicalNote) => n.authorId === session?.staff?.id;

  return (
    <Stack spacing={4}>
      <Stack direction="row" justifyContent="space-between" alignItems="center">
        <Typography variant="h5">{t('notes.title')}</Typography>
        {can('clinical.note.write') && !editing && (
          <Button variant="contained" startIcon={<Plus size={16} />} onClick={() => setEditing({})}>
            {t('notes.new')}
          </Button>
        )}
      </Stack>
      {editing && (
        <NoteEditor note={editing.note} amend={editing.amend} onDone={() => setEditing(null)} />
      )}
      {list.length === 0 && !editing ? (
        <EmptyState title={t('notes.empty')} />
      ) : (
        list.map((n) => (
          <Card key={n.id} variant="outlined" sx={{ opacity: n.amendedById ? 0.6 : 1 }}>
            <CardContent>
              <Stack
                direction="row"
                justifyContent="space-between"
                alignItems="center"
                spacing={2}
                flexWrap="wrap"
                useFlexGap
              >
                <Stack direction="row" spacing={1.5} alignItems="center">
                  <Typography variant="subtitle2">
                    {sched.dentistById.get(n.authorId)?.name ?? t('notes.author')}
                  </Typography>
                  <Typography variant="caption" color="text.secondary">
                    {formatDateTime(n.createdAt, i18n.language)}
                  </Typography>
                  {n.signedAt ? (
                    <Chip
                      size="small"
                      color="success"
                      icon={<Lock size={12} />}
                      label={t('notes.signed')}
                    />
                  ) : (
                    <Chip size="small" color="warning" label={t('notes.draft')} />
                  )}
                  {n.amendsNoteId && (
                    <Chip size="small" variant="outlined" label={t('notes.amendment')} />
                  )}
                  {n.amendedById && (
                    <Chip size="small" variant="outlined" label={t('notes.superseded')} />
                  )}
                </Stack>
                <Stack direction="row" spacing={1}>
                  {!n.signedAt && mine(n) && can('clinical.note.write') && (
                    <Button
                      size="small"
                      startIcon={<FilePen size={14} />}
                      onClick={() => setEditing({ note: n })}
                    >
                      {t('notes.edit')}
                    </Button>
                  )}
                  {!n.signedAt && mine(n) && can('clinical.note.sign') && (
                    <Button
                      size="small"
                      variant="outlined"
                      startIcon={<Lock size={14} />}
                      onClick={async () => {
                        const r = await confirm({
                          title: t('notes.signTitle'),
                          body: t('notes.signBody'),
                        });
                        if (r.confirmed)
                          await muts.sign
                            .mutateAsync(n.id)
                            .then(() => notify.success(t('notes.signedDone')), notify.error);
                      }}
                    >
                      {t('notes.sign')}
                    </Button>
                  )}
                  {n.signedAt && !n.amendedById && can('clinical.note.write') && (
                    <Button size="small" onClick={() => setEditing({ note: n, amend: true })}>
                      {t('notes.amend')}
                    </Button>
                  )}
                </Stack>
              </Stack>
              <Box sx={{ mt: 2 }}>
                {n.format === 'free' ? (
                  <Typography variant="body2" sx={{ whiteSpace: 'pre-wrap' }} dir="auto">
                    {n.text}
                  </Typography>
                ) : (
                  <Grid container spacing={2}>
                    {SOAP.filter((k) => n.content[k]).map((k) => (
                      <Grid item xs={12} md={6} key={k}>
                        <Typography variant="overline" color="text.secondary">
                          {t(`notes.soap.${k}`)}
                        </Typography>
                        <Typography variant="body2" sx={{ whiteSpace: 'pre-wrap' }} dir="auto">
                          {n.content[k]}
                        </Typography>
                      </Grid>
                    ))}
                  </Grid>
                )}
              </Box>
            </CardContent>
          </Card>
        ))
      )}
      {list.some(
        (n) => !n.signedAt && mine(n) && Date.now() - new Date(n.createdAt).getTime() > 86_400_000,
      ) && <Alert severity="warning">{t('notes.unsignedOld')}</Alert>}
    </Stack>
  );
}

function NoteEditor({
  note,
  amend,
  onDone,
}: {
  note?: ClinicalNote;
  amend?: boolean;
  onDone: () => void;
}) {
  const { t } = useTranslation('clinical');
  const { t: tc } = useTranslation();
  const { patient } = usePatientContext();
  const notify = useNotify();
  const muts = useNoteMutations(patient.id);
  const templates = noteTemplatesApi.useAll();
  const form = useAppForm<NoteValues>({
    schema: noteSchema,
    defaultValues: {
      format: note?.format ?? 'soap',
      subjective: note?.content.subjective ?? '',
      objective: note?.content.objective ?? '',
      assessment: note?.content.assessment ?? '',
      plan: note?.content.plan ?? '',
      text: note?.text ?? '',
    },
  });
  const format = form.watch('format');
  const fill = (s?: string) => (s ?? '').replace(/\{\{\s*patient\.name\s*\}\}/g, patient.fullName);
  const applyTemplate = (id: string) => {
    const tpl = (templates.data ?? []).find((x) => x.id === id);
    if (!tpl) return;
    form.reset(
      {
        format: tpl.format,
        subjective: fill(tpl.content?.subjective),
        objective: fill(tpl.content?.objective),
        assessment: fill(tpl.content?.assessment),
        plan: fill(tpl.content?.plan),
        text: fill(tpl.text),
      },
      { keepDefaultValues: true },
    );
  };
  const onSubmit = async (v: NoteValues) => {
    const body =
      v.format === 'free'
        ? { text: v.text }
        : { content: Object.fromEntries(SOAP.map((k) => [k, v[k] ?? ''])) };
    if (note && amend) await muts.amend.mutateAsync({ id: note.id, ...body });
    else if (note) await muts.update.mutateAsync({ id: note.id, version: note.version, ...body });
    else await muts.create.mutateAsync({ format: v.format, ...body });
    notify.success(t('notes.saved'));
    onDone();
  };
  return (
    <Card variant="outlined" sx={{ borderColor: 'primary.main' }}>
      <CardContent>
        <Form form={form} name="clinical.note" id="note-form" onSubmit={onSubmit}>
          <Stack spacing={3}>
            <Stack
              direction={{ xs: 'column', sm: 'row' }}
              spacing={2}
              justifyContent="space-between"
            >
              <Typography variant="h6">
                {amend ? t('notes.amendTitle') : note ? t('notes.edit') : t('notes.new')}
              </Typography>
              <Stack direction="row" spacing={2}>
                {!note && (templates.data ?? []).length > 0 && (
                  <TextField
                    select
                    size="small"
                    label={t('notes.template')}
                    value=""
                    onChange={(e) => applyTemplate(e.target.value)}
                    sx={{ minWidth: 200 }}
                  >
                    {(templates.data ?? [])
                      .filter((x) => x.isActive)
                      .map((x) => (
                        <MenuItem key={x.id} value={x.id}>
                          {x.name}
                        </MenuItem>
                      ))}
                  </TextField>
                )}
                {!note && (
                  <ToggleButtonGroup
                    size="small"
                    exclusive
                    value={format}
                    onChange={(_e, v: 'soap' | 'free' | null) => v && form.setValue('format', v)}
                  >
                    <ToggleButton value="soap">{t('notes.soapFormat')}</ToggleButton>
                    <ToggleButton value="free">{t('notes.freeFormat')}</ToggleButton>
                  </ToggleButtonGroup>
                )}
              </Stack>
            </Stack>
            {format === 'free' ? (
              <RHFTextField
                name="text"
                label={t('notes.text')}
                multiline
                minRows={6}
                maxLength={10000}
                required
              />
            ) : (
              <Grid container spacing={3}>
                {SOAP.map((k) => (
                  <Grid item xs={12} md={6} key={k}>
                    <RHFTextField
                      name={k}
                      label={t(`notes.soap.${k}`)}
                      multiline
                      minRows={3}
                      maxLength={5000}
                    />
                  </Grid>
                ))}
              </Grid>
            )}
            <Stack direction="row" spacing={2} justifyContent="flex-end">
              <Button onClick={onDone}>{tc('actions.cancel')}</Button>
              <Button
                type="submit"
                variant="contained"
                startIcon={<Save size={16} />}
                disabled={form.formState.isSubmitting}
              >
                {tc('actions.save')}
              </Button>
            </Stack>
          </Stack>
        </Form>
      </CardContent>
    </Card>
  );
}

/* ---------------- perio (07 §6) ---------------- */

export { PerioTab } from '../components/perio/PerioTab';
