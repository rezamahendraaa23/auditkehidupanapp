import React from 'react';
import type { AuditRecommendation } from '../../types/finance';
import { AppIcon } from '../icons/Icons';

interface RecommendationCardProps {
  item: AuditRecommendation;
}

export const RecommendationCard: React.FC<RecommendationCardProps> = ({ item }) => {
  const pillStyle =
    item.severity === 'danger'
      ? { backgroundColor: 'var(--danger-bg)', color: 'var(--danger-fg)' }
      : item.severity === 'warning'
        ? { backgroundColor: 'var(--warn-bg)', color: 'var(--warn-fg)' }
        : item.severity === 'positive'
          ? { backgroundColor: 'var(--safe-bg)', color: 'var(--safe-fg)' }
          : { backgroundColor: 'var(--info-bg)', color: 'var(--info-fg)' };

  const iconName =
    item.severity === 'danger' || item.severity === 'warning'
      ? 'alert'
      : item.severity === 'positive'
        ? 'check'
        : 'target';

  return (
    <article
      className="rounded-[18px] border p-4"
      style={{
        backgroundColor: 'var(--bg-surface)',
        borderColor: 'var(--border-subtle)',
      }}
    >
      <div className="flex items-start justify-between gap-2.5">
        <div className="flex items-start gap-2.5">
          <div
            className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl"
            style={pillStyle}
          >
            <AppIcon name={iconName} size={16} />
          </div>
          <h3 className="font-display text-[15px] font-semibold leading-snug">
            {item.title}
          </h3>
        </div>
        <span
          className="num-tabular shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-semibold"
          style={pillStyle}
        >
          {item.metricLabel}
        </span>
      </div>

      <p
        className="mt-2 pl-[42px] text-[13px] leading-relaxed"
        style={{ color: 'var(--text-secondary)' }}
      >
        {item.detail}
      </p>
    </article>
  );
};
