import React, { useState } from 'react';
import { useAppStore } from '../../store/useAppStore';
import { formatRupiah } from '../../engine/date';
import { PrivacyAmount } from '../common/PrivacyAmount';
import { Ruas } from '../reka-ui/RekaUi';
import { TransferSheet, type TransferInitial } from './TransferSheet';
import './family.css';

/**
 * Ringkasan, Keluarga view: one hairline row per member with what they hold right now;
 * tapping a row opens their books. A member's balance is what they recorded coming in,
 * plus money moved to them, minus money moved away, spending and savings, within the
 * running period. On one family pay date the balances add up to the family's; with each
 * their own pay date every earner's runs on their own period, so they need not.
 */
export const FamilyOverview: React.FC = () => {
  const {
    workspaceMode,
    familyView,
    setFamilyView,
    familyMemberSummaries,
    familyMe,
    familyPayMode,
    familyLink,
    familyKeepsNewRecords,
    state,
  } = useAppStore();
  const privacyHidden = state.settings.privacyHidden;
  const [transferOpen, setTransferOpen] = useState(false);
  const [transferInit, setTransferInit] = useState<TransferInitial | undefined>(undefined);
  if (workspaceMode !== 'family' || familyView !== 'all' || !familyMemberSummaries?.length) return null;

  const single = familyPayMode !== 'each';
  const familySpent = familyMemberSummaries.reduce((a, { summary }) => a + (summary?.totalExpense ?? 0), 0);
  const isPengelola = familyLink?.role === 'pengelola';
  const canTransfer = familyKeepsNewRecords && familyMemberSummaries.length > 1;

  // A balance below zero usually means the money came from someone else's salary. Suggest
  // the move that evens it out, from whoever holds the most.
  const short = familyMemberSummaries
    .filter(({ summary }) => summary && summary.remainingBalance < 0)
    .sort((a, b) => (a.summary?.remainingBalance ?? 0) - (b.summary?.remainingBalance ?? 0))[0];
  const richest = familyMemberSummaries
    .filter(({ member, summary }) => summary && summary.remainingBalance > 0 && member.id !== short?.member.id)
    .sort((a, b) => (b.summary?.remainingBalance ?? 0) - (a.summary?.remainingBalance ?? 0))[0];
  const suggest =
    canTransfer && short?.summary && richest?.summary && (isPengelola || richest.member.id === familyMe?.id)
      ? {
          from: richest.member,
          to: short.member,
          amount: Math.min(richest.summary.remainingBalance, -short.summary.remainingBalance),
        }
      : null;

  const openTransfer = (init?: TransferInitial) => {
    setTransferInit(init);
    setTransferOpen(true);
  };

  return (
    <section aria-label="Saldo tiap anggota" className="mt-6">
      <div className="rk-sec" style={{ marginTop: 0 }}>
        <h2>Per anggota</h2>
        {canTransfer ? (
          <button type="button" className="fm-textbtn" onClick={() => openTransfer()}>
            Pindahkan uang
          </button>
        ) : (
          <span className="rk-k">{single ? 'periode keluarga' : 'periode masing-masing'}</span>
        )}
      </div>

      {suggest && (
        <div className="fm-hint">
          <span>
            Saldo {suggest.to.id === familyMe?.id ? 'kamu' : suggest.to.name} minus. Kalau uangnya dari{' '}
            {suggest.from.id === familyMe?.id ? 'kamu' : suggest.from.name}, catat pindahan uangnya supaya saldo
            masing-masing cocok.
          </span>
          <button
            type="button"
            className="fm-textbtn"
            style={{ color: 'var(--text-primary)' }}
            onClick={() => openTransfer({ fromId: suggest.from.id, toId: suggest.to.id, amount: suggest.amount })}
            aria-label={`Pindahkan ${privacyHidden ? 'uang' : formatRupiah(suggest.amount)} dari ${suggest.from.name} ke ${suggest.to.name}`}
          >
            Catat
          </button>
        </div>
      )}

      <div className="fm-over">
        {familyMemberSummaries.map(({ member, summary }) => {
          const isMe = familyMe?.id === member.id;
          const earns = member.earns !== false;
          const label = isMe ? 'kamu' : member.name;
          const ownPeriod = !single && earns;
          const over = summary ? summary.remainingBalance < 0 : false;

          // What made the balance: only the parts that happened, in plain words
          const parts: React.ReactNode[] = [];
          if (summary) {
            const income = summary.totalIncome + summary.adjustmentIncome;
            if (income > 0) parts.push(<>Masuk <PrivacyAmount amount={income} compact /></>);
            if (summary.transferIn > 0) parts.push(<>terima <PrivacyAmount amount={summary.transferIn} compact /></>);
            if (summary.transferOut > 0) parts.push(<>kasih <PrivacyAmount amount={summary.transferOut} compact /></>);
            if (summary.totalExpense > 0) parts.push(<>pakai <PrivacyAmount amount={summary.totalExpense} compact /></>);
            if (summary.totalSavings > 0) parts.push(<>nabung <PrivacyAmount amount={summary.totalSavings} compact /></>);
          }

          const spendable = summary
            ? summary.totalIncome + summary.adjustmentIncome + summary.transferIn - summary.transferOut
            : 0;
          const usedPct = summary && spendable > 0 ? (summary.totalExpense / spendable) * 100 : 0;
          const share = summary && familySpent > 0 ? (summary.totalExpense / familySpent) * 100 : 0;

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
                {summary && parts.length > 0 ? (
                  <span className="num-tabular">
                    {parts.map((p, i) => (
                      <React.Fragment key={i}>
                        {i > 0 && ', '}
                        {p}
                      </React.Fragment>
                    ))}
                    {ownPeriod && `, sisa ${Math.max(0, summary.period.remainingDays)} hari`}
                  </span>
                ) : (
                  <span>{ownPeriod ? 'Belum ada periode berjalan' : 'Belum ada catatan periode ini'}</span>
                )}
              </span>
              {summary && (
                <span className={`fm-n ${over ? 'st-over' : ''}`}>
                  <PrivacyAmount amount={summary.remainingBalance} compact />
                  <small>saldo</small>
                </span>
              )}
              {summary && ownPeriod && spendable > 0 && (
                <Ruas
                  pct={usedPct}
                  slim
                  tone={over ? 'over' : usedPct >= 85 ? 'warn' : 'ink'}
                  label={`${member.name} sudah pakai ${Math.round(usedPct)}%`}
                />
              )}
              {summary && !ownPeriod && familySpent > 0 && (
                <Ruas
                  pct={share}
                  slim
                  tone="ink"
                  label={`${member.name} memakai ${Math.round(share)}% dari pengeluaran keluarga`}
                />
              )}
            </button>
          );
        })}
      </div>
      {!familyKeepsNewRecords && familyMemberSummaries.length > 1 && (
        <p className="fm-quiet">
          Pindahkan uang antar anggota bisa dipakai setelah pengelola memperbarui Apps Script di Google Sheet
          keluarga.
        </p>
      )}

      <TransferSheet open={transferOpen} onClose={() => setTransferOpen(false)} initial={transferInit} />
    </section>
  );
};
