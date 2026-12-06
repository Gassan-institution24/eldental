import { useCallback, useEffect, useRef, useState } from 'react';
import { isApiError } from '@/lib/api/apiError';
import type { PerioExam, PerioTooth } from '../../api';
import {
  blankTooth,
  clampGm,
  clampPd,
  draftToTeeth,
  examToDraft,
  type Draft,
  type DraftTooth,
  type SiteKey,
  type ToothField,
} from './perioMath';

export type PerioSaveInput = { teeth: Record<string, PerioTooth>; notes: string; version?: number };
type Status = 'idle' | 'dirty' | 'saving' | 'saved' | 'error';

/**
 * Editing state for today's periodontal exam. Measurements stay here until the dentist
 * presses Save: one request for the whole exam, never one per keystroke. A refetch only
 * refreshes this state while nothing is unsaved, so typed values are never thrown away.
 */
export function usePerioExam({
  currentExam,
  onSave,
}: {
  currentExam: PerioExam | null;
  onSave: (input: PerioSaveInput) => Promise<PerioExam>;
}) {
  const [draft, setDraft] = useState<Draft>(() => examToDraft(currentExam));
  const [notes, setNotes] = useState(currentExam?.notes ?? '');
  const [version, setVersion] = useState<number | undefined>(currentExam?.version);
  const [status, setStatus] = useState<Status>('idle');
  const [error, setError] = useState<{ conflict: boolean; cause: unknown } | null>(null);

  const dirtyRef = useRef(false);
  const markDirty = useCallback(() => {
    dirtyRef.current = true;
    setStatus('dirty');
  }, []);

  // Follow the server copy only while there is nothing unsaved.
  const serverStamp = currentExam ? `${currentExam.id}|${currentExam.version}` : 'none';
  const latest = useRef(currentExam);
  latest.current = currentExam;
  useEffect(() => {
    if (dirtyRef.current) return;
    setDraft(examToDraft(latest.current));
    setNotes(latest.current?.notes ?? '');
    setVersion(latest.current?.version);
  }, [serverStamp]);

  /* edits */
  const updateTooth = useCallback(
    (fdi: number, updater: (tooth: DraftTooth) => DraftTooth) => {
      setDraft((prev) => {
        const tooth = prev[fdi] ?? blankTooth();
        return { ...prev, [fdi]: updater({ ...tooth, sites: { ...tooth.sites } }) };
      });
      markDirty();
    },
    [markDirty],
  );

  // PD opens and closes a site: clearing it removes the site's GM, BOP and suppuration too.
  const setPd = useCallback(
    (fdi: number, key: SiteKey, value: number | null) =>
      updateTooth(fdi, (tooth) => {
        const pd = clampPd(value);
        if (pd === null) delete tooth.sites[key];
        else tooth.sites[key] = { ...(tooth.sites[key] ?? {}), pd };
        return tooth;
      }),
    [updateTooth],
  );

  const setGm = useCallback(
    (fdi: number, key: SiteKey, value: number | null) =>
      updateTooth(fdi, (tooth) => {
        const site = tooth.sites[key];
        if (!site?.pd) return tooth;
        const gm = clampGm(value);
        const next = { ...site };
        if (gm === null) delete next.gm;
        else next.gm = gm;
        tooth.sites[key] = next;
        return tooth;
      }),
    [updateTooth],
  );

  const toggleSiteFlag = useCallback(
    (fdi: number, key: SiteKey, flag: 'bop' | 'sup') =>
      updateTooth(fdi, (tooth) => {
        const site = tooth.sites[key];
        if (!site?.pd) return tooth;
        const next = { ...site };
        if (next[flag]) delete next[flag];
        else next[flag] = true;
        tooth.sites[key] = next;
        return tooth;
      }),
    [updateTooth],
  );

  const setToothField = useCallback(
    <F extends ToothField>(fdi: number, field: F, value: DraftTooth[F]) =>
      updateTooth(fdi, (tooth) => ({ ...tooth, [field]: value })),
    [updateTooth],
  );

  const changeNotes = useCallback(
    (value: string) => {
      setNotes(value);
      markDirty();
    },
    [markDirty],
  );

  // Start today's exam from an earlier one's values (the dentist then re-probes).
  const copyFrom = useCallback(
    (exam: PerioExam) => {
      setDraft(examToDraft(exam));
      markDirty();
    },
    [markDirty],
  );

  const discard = useCallback(() => {
    dirtyRef.current = false;
    setDraft(examToDraft(latest.current));
    setNotes(latest.current?.notes ?? '');
    setVersion(latest.current?.version);
    setError(null);
    setStatus('idle');
  }, []);

  /* save: one request for the whole exam */
  const save = useCallback(async () => {
    setStatus('saving');
    setError(null);
    try {
      const saved = await onSave({ teeth: draftToTeeth(draft), notes, version });
      dirtyRef.current = false;
      // Take the server's copy: it is what was actually stored after validation.
      setDraft(examToDraft(saved));
      setNotes(saved.notes ?? '');
      setVersion(saved.version);
      setStatus('saved');
    } catch (err) {
      const conflict = isApiError(err) && err.status === 409;
      setError({ conflict, cause: err });
      setStatus('error');
    }
  }, [onSave, draft, notes, version]);

  return {
    draft,
    notes,
    status,
    error,
    isDirty: status === 'dirty' || (status === 'error' && dirtyRef.current),
    setPd,
    setGm,
    toggleSiteFlag,
    setToothField,
    changeNotes,
    copyFrom,
    discard,
    save,
  };
}
