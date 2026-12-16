import React from 'react';
import type { PeriodSummary } from '../../types/finance';
import { PrivacyAmount } from '../common/PrivacyAmount';
import { Ruas } from '../reka-ui/RekaUi';

interface DailySafeSpendCardProps {
  summary: PeriodSummary;
  onOpen?: () => void;
}

/**
 * "Batas aman" figure of the Rincian grid: how much can go out per day until payday, what
 * went out today, and a hairline of today against that limit.
 */
export const DailySafeSpendCard: React.FC<DailySafeSpendCardProps> = ({ summary, onOpen }) => {
  const spentToday = summary.categories.reduce((s, c) => s + c.spentToday, 0);
  const pct = summary.dailySafeSpend > 0 ? (spentToday / summary.dailySafeSpend) * 100 : spentToday > 0 ? 100 : 0;
  const statusText =
    summary.pacingStatus === 'hemat'
      ? 'Lebih hemat'
      : summary.pacingStatus === 'cepat'
        ? 'Agak cepat'
        : 'Sesuai laju';

  const body = (
    <>
      <span className="rk-k">Batas aman</span>
      <span className="rk-qv">
        <PrivacyAmount amount={summary.dailySafeSpend} compact />
        <small> /hari</small>
      </span>
      <span className="rk-qs">
        {summary.period.isActive ? (
          <>
            Hari ini kepake <PrivacyAmount amount={spentToday} compact />
          </>
        ) : (
          statusText
        )}
      </span>
      <span className="rk-spacer" />
      <Ruas
        pct={pct}
        tone={pct > 100 ? 'over' : 'ink'}
        slim
        label={`${statusText}. Hari ini ${Math.round(pct)}% dari batas aman`}
      />
    </>
  );

  return onOpen ? (
    <button type="button" className="rk-q rk-press" onClick={onOpen}>
      {body}
    </button>
  ) : (
    <div className="rk-q">{body}</div>
  );
};
