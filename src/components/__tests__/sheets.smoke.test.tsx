// @vitest-environment jsdom
/**
 * Mounts every popup closed -> open -> closed inside the real store. v1.1.5 shipped a
 * hook declared after an early return in QuickAddSheet: typecheck passed, but opening
 * the sheet crashed to a blank screen. Rendering is the only check that catches that.
 */
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render } from '@testing-library/react';
import { AppProvider } from '../../store/useAppStore';
import { QuickAddSheet } from '../modals/QuickAddSheet';
import { CategoryEditorModal } from '../modals/CategoryEditorModal';
import { BillEditorModal } from '../modals/BillEditorModal';
import { GoalEditorModal } from '../modals/GoalEditorModal';
import { FlowBreakdownSheet } from '../modals/FlowBreakdownSheet';
import { ConfirmDialog } from '../modals/ConfirmDialog';
import { AiAssistantScreen } from '../ai/AiAssistantScreen';
import { RekaPanel } from '../ai/RekaPanel';
import { FamilySheet } from '../family/FamilySheet';

// jsdom has no matchMedia / layout; the app only reads them
if (!window.matchMedia) {
  window.matchMedia = ((q: string) => ({
    matches: false,
    media: q,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia;
}
window.scrollTo = (() => {}) as typeof window.scrollTo;

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

type Renderer = (open: boolean) => React.ReactElement;

const sheets: Array<[string, Renderer]> = [
  ['QuickAddSheet', (open) => <QuickAddSheet open={open} onClose={() => {}} />],
  ['QuickAddSheet (income)', (open) => <QuickAddSheet open={open} initial={{ type: 'income' }} onClose={() => {}} />],
  ['CategoryEditorModal', (open) => <CategoryEditorModal open={open} editingCategory={null} onClose={() => {}} />],
  ['BillEditorModal', (open) => <BillEditorModal open={open} editingBill={null} onClose={() => {}} />],
  ['GoalEditorModal', (open) => <GoalEditorModal open={open} editingGoal={null} onClose={() => {}} />],
  [
    'FlowBreakdownSheet',
    (open) => (
      <FlowBreakdownSheet kind={open ? 'expense' : null} onClose={() => {}} onOpenCategoryHistory={() => {}} />
    ),
  ],
  [
    'ConfirmDialog',
    (open) => (
      <ConfirmDialog open={open} title="Hapus?" description="Yakin" confirmLabel="Ya" onConfirm={() => {}} onCancel={() => {}} />
    ),
  ],
  ['RekaPanel', (open) => <RekaPanel open={open} onClose={() => {}} onOpenChat={() => {}} onEditDraft={() => {}} />],
  ['AiAssistantScreen', (open) => <AiAssistantScreen open={open} onClose={() => {}} onEditDraft={() => {}} />],
  ['FamilySheet', (open) => <FamilySheet open={open} onClose={() => {}} onOpenBackupSetup={() => {}} />],
];

describe('popups mount, open and close without crashing', () => {
  for (const [name, make] of sheets) {
    it(name, async () => {
      const errors: unknown[] = [];
      const spy = vi.spyOn(console, 'error').mockImplementation((...args) => errors.push(args));

      // Effects run when an act() block ends, so each rerender gets its own act and the
      // waits for timers/animation frames come in a following one
      const wait = (ms: number) => act(async () => {
        await new Promise((r) => setTimeout(r, ms));
      });
      const { rerender } = render(<AppProvider>{make(false)}</AppProvider>);
      await act(async () => {
        rerender(<AppProvider>{make(true)}</AppProvider>);
      });
      await wait(50);
      expect(document.body.querySelector('[role="dialog"]')).not.toBeNull();

      await act(async () => {
        rerender(<AppProvider>{make(false)}</AppProvider>);
      });
      await wait(350);
      expect(document.body.querySelector('[role="dialog"]')).toBeNull();
      // Page scroll is unlocked again once the popup is gone
      expect(document.body.style.position).toBe('');

      spy.mockRestore();
      const hookErrors = errors.filter((e) => String(e).match(/hook|Rendered (more|fewer)/i));
      expect(hookErrors).toEqual([]);
    });
  }
});
