import type React from 'react';
import { createPortal } from 'react-dom';

/**
 * Renders modals/sheets at document.body so they sit cleanly above BottomNav
 * and outside GPU-transformed containers (such as the 1:1 horizontal tab pager).
 */
export const ModalPortal: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  if (typeof document === 'undefined') return <>{children}</>;
  return createPortal(children, document.body);
};
