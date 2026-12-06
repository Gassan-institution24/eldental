import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AppThemeProvider } from '@/app/providers/AppThemeProvider';
import { todayLocal } from '@/lib/dates';
import type { Patient } from '@/features/patients/api/patients';
import type { Chart, PerioExam, PerioTooth } from '../api';
import {
  computePerioSummary,
  draftToTeeth,
  examToDraft,
  isProbeable,
  screenSiteOrder,
} from '../components/perio/perioMath';
import { PerioTab } from '../components/perio/PerioTab';

/** Periodontal chart: Hakeemna's periodontogram on Dentrue's perio exams. */

const state = vi.hoisted(() => ({
  exams: [] as PerioExam[],
  chart: { dentition: 'permanent', teeth: {}, entries: [] } as Chart,
  canWrite: true,
  create: vi.fn(),
  update: vi.fn(),
}));

vi.mock('@/shared/rbac/usePermission', () => ({
  usePermission: () => ({ can: (p: string) => p !== 'clinical.perio.write' || state.canWrite }),
}));
vi.mock('@/features/patients/pages/PatientWorkspace', () => ({
  usePatientContext: () => ({ patient: { id: 'p1', fullName: 'Hala Odeh' } as Patient }),
}));
vi.mock('@/features/scheduling/components/lookups', () => ({
  useSchedulingLookups: () => ({ dentistById: new Map([['d1', { id: 'd1', name: 'Dr Ahmad' }]]) }),
}));
vi.mock('../api', async (orig) => ({
  ...(await orig<typeof import('../api')>()),
  usePerio: () => ({ data: state.exams, isLoading: false, error: null }),
  usePerioMutations: () => ({
    create: { mutateAsync: state.create },
    update: { mutateAsync: state.update },
  }),
  useChart: () => ({ data: state.chart }),
}));

const six = <T,>(v: T) => [v, v, v, v, v, v];
const tooth = (over: Partial<PerioTooth> = {}): PerioTooth => ({
  pocketDepth: six(0),
  recession: six(0),
  bleeding: six(false),
  suppuration: six(false),
  mobility: 0,
  furcation: 0,
  ...over,
});
const exam = (over: Partial<PerioExam>): PerioExam => ({
  id: 'e1',
  version: 0,
  patientId: 'p1',
  examDate: '2026-01-10',
  examinerId: 'd1',
  teeth: {},
  notes: '',
  summary: { sites: 0, bopPercent: 0, sites4mm: 0, sites6mm: 0, meanPd: 0, meanCal: 0 },
  createdAt: '2026-01-10T09:00:00Z',
  ...over,
});

function wrap(node: ReactNode) {
  const router = createMemoryRouter([{ path: '*', element: node }]);
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <AppThemeProvider>
        <RouterProvider router={router} />
      </AppThemeProvider>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  state.exams = [];
  state.chart = { dentition: 'permanent', teeth: {}, entries: [] };
  state.canWrite = true;
  state.create.mockReset().mockImplementation((b: { teeth: Record<string, PerioTooth> }) =>
    Promise.resolve(exam({ id: 'new', examDate: todayLocal(), teeth: b.teeth })),
  );
  state.update.mockReset();
});

describe('perio math', () => {
  it('orders sites distal-first on the patient right, mesial-first on the left', () => {
    expect(screenSiteOrder(16, 'buccal')).toEqual(['DB', 'B', 'MB']);
    expect(screenSiteOrder(26, 'buccal')).toEqual(['MB', 'B', 'DB']);
    expect(screenSiteOrder(36, 'lingual')).toEqual(['ML', 'L', 'DL']);
  });

  it('round-trips the API arrays and drops GM/BOP on unprobed sites', () => {
    const api = { '16': tooth({ pocketDepth: [5, 3, 0, 0, 0, 0], recession: [2, 0, 0, 0, 0, 0], bleeding: [true, false, false, false, false, false], plaque: true }) };
    const draft = examToDraft({ teeth: api });
    expect(draft[16]?.sites).toEqual({ MB: { pd: 5, gm: 2, bop: true }, B: { pd: 3 } });
    expect(draftToTeeth(draft)['16']).toMatchObject({ pocketDepth: [5, 3, 0, 0, 0, 0], recession: [2, 0, 0, 0, 0, 0], plaque: true });
  });

  it('summarises only charted sites of teeth in the mouth', () => {
    const draft = examToDraft({
      teeth: {
        '16': tooth({ pocketDepth: [6, 2, 0, 0, 0, 0], recession: [1, 0, 0, 0, 0, 0], bleeding: [true, false, false, false, false, false] }),
        '26': tooth({ pocketDepth: six(9) }),
      },
    });
    const s = computePerioSummary(draft, [16, 11]);
    expect(s).toMatchObject({ chartedSites: 2, bleedingSites: 1, bopPercent: 50, maxPd: 6, maxCal: 7, sitesPd6: 1 });
  });

  it('missing, unerupted and pontic teeth cannot be probed', () => {
    expect(isProbeable({ status: 'missing', conditions: [] })).toBe(false);
    expect(isProbeable({ status: 'present', conditions: [{ code: 'bridge_pontic', kind: 'existing', entryId: 'x', notedAt: '' }] })).toBe(false);
    expect(isProbeable({ status: 'implant', conditions: [] })).toBe(true);
  });
});

describe('PerioTab', () => {
  it('types a pocket depth, jumps to the next site, toggles bleeding and saves today’s exam', async () => {
    wrap(<PerioTab />);
    const first = await screen.findByLabelText('18 DB Pocket Depth');
    fireEvent.change(first, { target: { value: '5' } });
    // A single digit commits and the cursor moves on to the next site.
    expect(screen.getByLabelText('18 B Pocket Depth')).toHaveFocus();
    fireEvent.keyDown(screen.getByLabelText('18 DB Pocket Depth'), { key: 'b' });
    expect(screen.getByText('Unsaved changes')).toBeInTheDocument();
    // Summary updates live.
    expect(screen.getAllByText('5 mm').length).toBeGreaterThan(0);

    fireEvent.click(screen.getByRole('button', { name: /Save Periodontal Chart/ }));
    await waitFor(() => expect(state.create).toHaveBeenCalledTimes(1));
    const body = state.create.mock.calls[0]?.[0] as { examDate: string; teeth: Record<string, PerioTooth> };
    expect(body.examDate).toBe(todayLocal());
    // 18 is on the patient's right: the first buccal cell is DB (index 2 in MB, B, DB).
    expect(body.teeth['18']).toMatchObject({ pocketDepth: [0, 0, 5, 0, 0, 0], bleeding: [false, false, true, false, false, false] });
    expect(await screen.findByText('Saved')).toBeInTheDocument();
  });

  it('shows earlier exams read only and copies the previous one into today', async () => {
    state.exams = [exam({ teeth: { '36': tooth({ pocketDepth: [4, 0, 0, 0, 0, 0] }) } })];
    wrap(<PerioTab />);
    fireEvent.click(await screen.findByRole('button', { name: /Copy previous exam/ }));
    expect(screen.getByLabelText('36 MB Pocket Depth')).toHaveValue('4');
    expect(screen.getByText('Unsaved changes')).toBeInTheDocument();
  });

  it('greys out a missing tooth', async () => {
    state.chart = { dentition: 'permanent', teeth: { '46': { status: 'missing', conditions: [] } }, entries: [] };
    wrap(<PerioTab />);
    expect(await screen.findByLabelText('46 DB Pocket Depth')).toBeDisabled();
  });

  it('is read only without the write permission', async () => {
    state.canWrite = false;
    state.exams = [exam({ teeth: { '11': tooth({ pocketDepth: [3, 0, 0, 0, 0, 0] }) } })];
    wrap(<PerioTab />);
    expect(await screen.findByText('Previous exam — read only')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Save Periodontal Chart/ })).toBeNull();
    expect(screen.getByLabelText('11 MB Pocket Depth')).toHaveAttribute('readonly');
  });
});
