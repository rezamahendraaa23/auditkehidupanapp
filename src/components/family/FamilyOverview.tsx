import React from 'react';
import { useAppStore } from '../../store/useAppStore';
import { PrivacyAmount } from '../common/PrivacyAmount';
import { Ruas } from '../reka-ui/RekaUi';
import './family.css';

/**
 * Ringkasan, Keluarga view: one hairline row per member; tapping a row opens their books.
 * One pot ('single'): what each brought in and spent this period, since the money left is
 * shared. Each their own ('each'): an earner's own period; a non-earner's spending only.
 */
export const FamilyOverview: React.FC = () => {
  const { workspaceMode, familyView, setFamilyView, familyMemberSummaries, familyMe, familyPayMode } =
    useAppStore();
  if (workspaceMode !== 'family' || familyView !== 'all' || !familyMemberSummaries?.length) return null;

  const single = familyPayMode !== 'each';
  const familySpent = familyMemberSummaries.reduce((a, { summary }) => a + (summary?.totalExpense ?? 0), 0);

  return (
    <section aria-label="Ringkasan tiap anggota" className="mt-6">
      <div className="rk-sec" style={{ marginTop: 0 }}>
        <h2>Per anggota</h2>
        <span className="rk-k">{single ? 'periode keluarga' : 'periode masing-masing'}</span>
      </div>
      <div className="fm-over">
        {familyMemberSummaries.map(({ member, summary }) => {
          const isMe = familyMe?.id === member.id;
          const earns = member.earns !== false;
          const label = isMe ? 'kamu' : member.name;

          if (single || !earns) {
            const share = summary && familySpent > 0 ? (summary.totalExpense / familySpent) * 100 : 0;
            return (
              <button
                key={member.id}
                type="button"
                className="fm-over-r"
                onClick={() => setFamilyView(member.id)}
                aria-label={`Lihat catatan ${label}`}
              >
                <span aria-hidden="true" className="fm-dot" style={{ backgroundColor: member.color }} />
                <span className="fm-t">
                  <b>
                    {member.name}
                    {isMe && <span className="fm-me">kamu</span>}
                  </b>
                  {summary ? (
                    single ? (
                      <span className="num-tabular">
                        Pemasukan <PrivacyAmount amount={summary.totalIncome} compact />
                      </span>
                    ) : (
                      <span>Tidak gajian, pakai uang keluarga</span>
                    )
                  ) : (
                    <span>Belum ada catatan periode ini</span>
                  )}
                </span>
                {summary && (
                  <span className="fm-n">
                    <PrivacyAmount amount={summary.totalExpense} compact />
                    <small>pengeluaran</small>
                  </span>
                )}
                {summary && familySpent > 0 && (
                  <Ruas
                    pct={share}
                    slim
                    tone="ink"
                    label={`${member.name} memakai ${Math.round(share)}% dari pengeluaran keluarga`}
                  />
                )}
              </button>
            );
          }

          const spendable = summary ? summary.totalIncome + summary.adjustmentIncome : 0;
          const pct = summary && spendable > 0 ? (summary.totalExpense / spendable) * 100 : 0;
          const over = summary ? summary.remainingBalance < 0 : false;
          return (
            <button
              key={member.id}
              type="button"
              className="fm-over-r"
              onClick={() => setFamilyView(member.id)}
              aria-label={`Lihat buku ${label}`}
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
