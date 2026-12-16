import React, { useLayoutEffect, useRef } from 'react';
import { useAppStore } from '../store/useAppStore';
import { GrainAmount } from '../components/reka-ui/RekaUi';
import { PrivacyAmount } from '../components/common/PrivacyAmount';
import './anggaranKalender.css';

/** Text tabs with one accent hairline that slides under the active tab (transform only). */
export function TextTabs<T extends string>({
  label,
  tabs,
  active,
  onChange,
}: {
  label: string;
  tabs: ReadonlyArray<{ id: T; label: string }>;
  active: T;
  onChange: (id: T) => void;
}) {
  const rootRef = useRef<HTMLDivElement>(null);
  const barRef = useRef<HTMLSpanElement>(null);
  const labels = tabs.map((t) => t.label).join('|');

  useLayoutEffect(() => {
    const place = () => {
      const root = rootRef.current;
      const bar = barRef.current;
      const on = root?.querySelector<HTMLElement>('[aria-selected="true"]');
      if (!bar || !on) return;
      bar.style.transform = `translate3d(${on.offsetLeft}px, 0, 0) scaleX(${on.offsetWidth})`;
      bar.style.opacity = '1';
    };
    place();
    // Fonts can arrive after the first layout and change the label widths
    void document.fonts?.ready.then(place);
    window.addEventListener('resize', place);
    return () => window.removeEventListener('resize', place);
  }, [active, labels]);

  return (
    <div ref={rootRef} className="ak-tabs" role="tablist" aria-label={label}>
      {tabs.map((t) => (
        <button
          key={t.id}
          type="button"
          role="tab"
          aria-selected={t.id === active}
          onClick={() => onChange(t.id)}
        >
          {t.label}
        </button>
      ))}
      <span ref={barRef} className="ak-tabs-bar" aria-hidden="true" />
    </div>
  );
}

/** A big thin rupiah figure with grain separators; hidden amounts fall back to the blurred text. */
export const ThinAmount: React.FC<{
  value: number;
  size: number;
  className?: string;
  style?: React.CSSProperties;
}> = ({ value, size, className = '', style }) => {
  const { state } = useAppStore();
  const css = { fontSize: size, ...style };
  if (state.settings.privacyHidden) {
    return (
      <span className={`ak-big ${className}`} style={css}>
        <PrivacyAmount amount={value} />
      </span>
    );
  }
  return <GrainAmount value={value} roll className={`ak-big ${className}`} style={css} />;
};

export const Dot: React.FC<{ color: string }> = ({ color }) => (
  <span className="ak-dot" style={{ backgroundColor: color }} aria-hidden="true" />
);

export const statusClass = (status: string): string =>
  status === 'exceeded' ? 'ak-over' : status === 'warning' ? 'ak-warn' : status === 'safe' ? 'ak-ok' : '';
