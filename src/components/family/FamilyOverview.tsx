import React from 'react';
import { useAppStore } from '../../store/useAppStore';
import { PrivacyAmount } from '../common/PrivacyAmount';
import { Ruas } from '../reka-ui/RekaUi';
import './family.css';

/**
 * Ringkasan, Keluarga view: each member's own running pay period in one hairline row.
 * Tapping a row opens that member's books.
 */
export const FamilyOverview: React.FC = () => {
  const { workspaceMode, familyView, setFamilyView, familyMemberSummaries, familyMe } = useAppStore();
  if (workspaceMode !== 'family' || familyView !== 'all' || !familyMemberSummaries?.length) return null;

  return (
    <section aria-label="Periode tiap anggota" className="mt-6">
      <div className="rk-sec" style={{ marginTop: 0 }}>
        <h2>Per anggota</h2>
        <span className="rk-k">periode masing-masing</span>
      </div>
      <div className="fm-over">
        {familyMemberSummaries.map(({ member, summary }) => {
          const isMe = familyMe?.id === member.id;
          const spendable = summary ? summary.totalIncome + summary.adjustmentIncome : 0;
          const pct = summary && spendable > 0 ? (summary.totalExpense / spendable) * 100 : 0;
          const over = summary ? summary.remainingBalance < 0 : false;
          return (
            <button
              key={member.id}
              type="button"
              className="fm-over-r"
              onClick={() => setFamilyView(member.id)}
              aria-label={`Lihat buku ${isMe ? 'kamu' : member.name}`}
            >
              <span aria-hidden="true" className="fm-dot" style={{ backgroundColor: member.color }} />
              <span className="fm-t">
                <b>
                  {member.name}
                  {isMe && <span className="fm-me">kamu</span>}
                </b>
                {summary ? (
                  <span className="num-tabular">
                    Terpakai <PrivacyAmount amount={summary.totalExpense} compact />, sisa{' '}
                    {Math.max(0, summary.period.remainingDays)} hari
                  </span>
                ) : (
                  <span>Belum ada periode berjalan</span>
                )}
              </span>
              {summary && (
                <span className={`fm-n ${over ? 'st-over' : ''}`}>
                  <PrivacyAmount amount={summary.remainingBalance} compact />
                  <small>sisa uang</small>
                </span>
              )}
              {summary && spendable > 0 && (
                <Ruas
                  pct={pct}
                  slim
                  tone={over ? 'over' : pct >= 85 ? 'warn' : 'ink'}
                  label={`${member.name} sudah pakai ${Math.round(pct)}%`}
                />
              )}
            </button>
          );
        })}
      </div>
    </section>
  );
};
