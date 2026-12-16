import React from 'react';
import { PrivacyText } from '../common/PrivacyAmount';
import type { AuditRecommendation } from '../../types/finance';

interface RecommendationCardProps {
  item: AuditRecommendation;
}

const TONE: Record<AuditRecommendation['severity'], string> = {
  danger: 'st-over',
  warning: 'st-warn',
  positive: 'st-ok',
  info: '',
};

/** One piece of advice from Réka as a plain text block between hairlines */
export const RecommendationCard: React.FC<RecommendationCardProps> = ({ item }) => (
  <article className="rk-note">
    <div className="rk-note-head">
      <b><PrivacyText text={item.title} /></b>
      {item.metricLabel && (
        <span className={`num-tabular ${TONE[item.severity] || ''}`} style={TONE[item.severity] ? undefined : { color: 'var(--text-muted)' }}>
          <PrivacyText text={item.metricLabel} />
        </span>
      )}
    </div>
    <PrivacyText text={item.detail} />
  </article>
);
