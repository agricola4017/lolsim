import { AcademyLinks, KidLinks } from './AcademyLinks';
import React, { useState } from 'react';
import { Hint } from './Hint';
import {
  ACADEMY_LEVELS,
  ACADEMY_MOLD_INFO,
  ACADEMY_MOLDS,
  ACADEMY_SIZE,
  AcademyLevel,
  academyLevel,
  academyProblem,
  CALL_UP_AGE,
  callUpProblem,
  getAcademy,
  lastGrowth,
  openKidOffer,
  matchPay,
  poachFee,
  PRO_YEARS,
  proDealProblem,
  PROMISING_POT,
  proPay,
  SEND_DOWN_MAX_AGE,
  willGraduate,
} from '../engine/academy';
import { eligibleLoanClubs } from '../engine/academyLoans';
import { choicesOf } from '../engine/decisions';
import { potMid, potText } from '../engine/scouting';
import { AcademyMold, LeagueState, Player, Role, ROLES } from '../types';
import { formatMoney, ordinal } from '../utils/format';

interface Props {
  state: LeagueState;
  onLevel: (level: AcademyLevel) => void;
  onScoutRole?: (role?: Role) => void;
  onMold?: (pid: number, mold?: AcademyMold, secondaryRole?: Role) => void;
  onSignPro: (pid: number) => void;
  onSendDown: (pid: number) => void;
  onCallUp: (pid: number) => void;
  onRelease: (pid: number) => void;
  onSendLoan?: (pid: number, clubId: string) => { ok: boolean; error?: string };
  onRecallLoan?: (pid: number) => void;
  onSelectPlayer: (pid: number) => void;
  onChange?: (make: (prev: LeagueState) => LeagueState) => void;
}

const LEVELS: AcademyLevel[] = [1, 2, 3];

/** What is next for a kid, in one line. */
/** How a kid did the last time Academy Worlds was played, this season or the one before. */
function worldsFinish(state: LeagueState, p: Player): string {
  const worlds = state.academyWorlds;
  if (!worlds || state.season - worlds.season > 1) return '';
  const index = worlds.sides.findIndex((s) => s.picks.some((x) => x.pid === p.pid));
  if (index < 0) return '';
  const { gain } = worlds.sides[index].picks.find((x) => x.pid === p.pid)!;
  const place = ordinal(worlds.order.indexOf(index) + 1);
  return `${place} at Academy Worlds with ${worlds.sides[index].name}${gain ? `, +${gain} OVR` : ''}. `;
}

function nextStep(state: LeagueState, p: Player): string {
  if (p.age === 19) {
    return willGraduate(p) ? 'Turns 20 after this season, then joins your roster.' : 'Turns 20 after this season, then leaves.';
  }
  if (p.proDeal) return `Signed through Season ${p.contract.exp}. Nobody can take them.`;
  if (p.age < CALL_UP_AGE) return `Can sign a professional deal at ${CALL_UP_AGE}.`;
  return potMid(state, p) >= PROMISING_POT
    ? 'No professional deal, so a rival may ask about them after the season.'
    : 'No professional deal.';
}

export const AcademyPanel: React.FC<Props> = ({
  state,
  onLevel,
  onScoutRole,
  onMold,
  onSignPro,
  onSendDown,
  onCallUp,
  onRelease,
  onSendLoan,
  onRecallLoan,
  onSelectPlayer,
  onChange,
}) => {
  const [loanPid, setLoanPid] = useState<number | null>(null);
  const [loanClubId, setLoanClubId] = useState<string>('');
  const [loanNote, setLoanNote] = useState<{ ok: boolean; text: string } | null>(null);
  const tid = state.userTid;
  const team = state.teams.find((t) => t.tid === tid);
  const choices = choicesOf(state, team);
  if (state.settings.spectatorMode || !team) return null;
  const academy = getAcademy(state, tid);
  const bench = state.players.filter((p) => p.tid === tid && p.rosterSlot >= 5 && p.age <= SEND_DOWN_MAX_AGE);
  const level = academyLevel(state, tid);
  const plan = team.academyPlan ?? 1;
  const record = team.academyRecord?.season === state.season ? team.academyRecord : undefined;
  const next = Math.sign(plan - level) + level;

  const name = (p: Player) => (
    <button type="button" className="player-link" data-pid={p.pid} onClick={() => onSelectPlayer(p.pid)}>
      {p.ign}
    </button>
  );
  const button = (label: string, act: () => void, problem?: string, primary?: boolean) => (
    <button
      type="button"
      className={`btn btn-sm${primary ? ' btn-primary' : ''}`}
      disabled={Boolean(problem)}
      title={problem}
      onClick={act}
    >
      {label}
    </button>
  );

  return (
    <div className="card" id="academy" style={{ marginTop: 14 }}>
      <div className="card-title">
        <span>Academy</span>
        <span className="preview-sub">
          {academy.length} of {ACADEMY_SIZE} places{record && ` · second team ${record.wins}-${record.losses}`}
        </span>
      </div>
      <Hint short="Kids of 15 and 16. They take seasons to be ready.">
        Scout raw 15–16 year olds and mold them into the exact player your club needs. Prospects start weak and take
        seasons to develop — use Free Agency for ready-now starters, and the Academy to groom successors to your mold.
      </Hint>

      {onScoutRole && (
        <div className="row-wrap" style={{ gap: 6, marginTop: 8, marginBottom: 8, alignItems: 'center' }}>
          <span className="preview-sub" style={{ fontWeight: 700 }}>Youth Scouting Focus:</span>
          <button
            type="button"
            className={`btn btn-sm${!team.academyScoutRole ? ' btn-primary' : ''}`}
            aria-pressed={!team.academyScoutRole}
            onClick={() => onScoutRole(undefined)}
          >
            Any
          </button>
          {ROLES.map((r) => (
            <button
              key={r}
              type="button"
              className={`btn btn-sm${team.academyScoutRole === r ? ' btn-primary' : ''}`}
              aria-pressed={team.academyScoutRole === r}
              onClick={() => onScoutRole(r)}
            >
              {r}
            </button>
          ))}
        </div>
      )}

      {loanNote && (
        <div
          className="card"
          style={{
            marginTop: 8,
            marginBottom: 8,
            padding: '8px 12px',
            borderColor: loanNote.ok ? 'var(--accent-green)' : 'var(--accent-red)',
            background: loanNote.ok ? 'var(--row-success)' : 'var(--row-danger)',
          }}
        >
          <div className="row-wrap" style={{ justifyContent: 'space-between' }}>
            <span style={{ fontSize: 13 }}>{loanNote.text}</span>
            <button type="button" className="btn btn-sm" onClick={() => setLoanNote(null)}>
              Dismiss
            </button>
          </div>
        </div>
      )}

      <ul className="preview-list">
        {academy.length === 0 && <li>Nobody is in the academy. Draft a kid in the second round this offseason.</li>}
        {academy.map((p) => {
          const grew = lastGrowth(p);
          const picked = choices?.staff === 'grow' && choices.growPids?.includes(p.pid);
          const early = p.age < CALL_UP_AGE;
          const loanOpts = !early && !p.loan ? eligibleLoanClubs(state, tid, p.pid) : [];
          const pickerOpen = loanPid === p.pid;
          const selectedOpt = loanOpts.find((o) => o.club.id === loanClubId) ?? loanOpts[0];
          return (
            <li key={p.pid} style={{ flexWrap: 'wrap' }}>
              {name(p)}
              <span className="preview-sub">
                {p.role} · age {p.age} · {p.ratings.ovr} OVR · {potText(state, p)} POT · {formatMoney(p.contract.amount)}
              </span>
              {grew && grew.to !== grew.from && (
                <strong style={{ color: grew.to > grew.from ? 'var(--accent-green)' : 'var(--accent-red)' }}>
                  {grew.from} → {grew.to}
                </strong>
              )}
              <span className="preview-sub" style={{ flexBasis: '100%' }}>
                {picked && 'Your staff are working on them this season. '}
                {p.loan
                  ? `On loan: ${p.loan.clubName} (${p.loan.league}) · ${p.loan.matchesPlayed} GP (${p.loan.wins}–${p.loan.losses}). `
                  : ''}
                {worldsFinish(state, p)}
                {nextStep(state, p)}
              </span>
              {onMold && (
                <div className="row-wrap" style={{ gap: 6, flexBasis: '100%', alignItems: 'center' }}>
                  <label className="preview-sub" htmlFor={`mold-${p.pid}`} style={{ fontWeight: 600 }}>
                    Mold:
                  </label>
                  <select
                    id={`mold-${p.pid}`}
                    className="select"
                    value={p.academyMold ?? ''}
                    title={p.academyMold ? ACADEMY_MOLD_INFO[p.academyMold].desc : 'General balanced development'}
                    onChange={(e) => {
                      const val = e.target.value as AcademyMold | '';
                      onMold(p.pid, val || undefined, val === 'flex_sub' ? p.academySecondaryRole : undefined);
                    }}
                  >
                    <option value="">General (balanced)</option>
                    {ACADEMY_MOLDS.map((m) => (
                      <option key={m} value={m}>
                        {ACADEMY_MOLD_INFO[m].label}
                      </option>
                    ))}
                  </select>
                  {p.academyMold === 'flex_sub' && (
                    <select
                      className="select"
                      aria-label={`Secondary role for ${p.ign}`}
                      value={p.academySecondaryRole ?? ROLES[(ROLES.indexOf(p.role) + 1) % ROLES.length]}
                      onChange={(e) => onMold(p.pid, 'flex_sub', e.target.value as Role)}
                    >
                      {ROLES.filter((r) => r !== p.role).map((r) => (
                        <option key={r} value={r}>
                          2nd: {r}
                        </option>
                      ))}
                    </select>
                  )}
                  {p.academyMold && (
                    <span className="preview-sub">
                      {ACADEMY_MOLD_INFO[p.academyMold].desc}
                      {p.academyMoldYears ? ` (${p.academyMoldYears} yr)` : ''}
                    </span>
                  )}
                </div>
              )}
              {onChange && <KidLinks state={state} kid={p} onChange={onChange} />}
              <span className="row-wrap" style={{ gap: 6 }}>
                {!p.proDeal &&
                  !early &&
                  button(`Sign for ${PRO_YEARS} seasons`, () => onSignPro(p.pid), proDealProblem(state, p), true)}
                {!early && button('Call up', () => onCallUp(p.pid), callUpProblem(state, p))}
                {p.loan && onRecallLoan && (state.phase === 'PRESEASON' || state.phase === 'REGULAR_SEASON') &&
                  button('Recall', () => {
                    onRecallLoan(p.pid);
                    setLoanNote({ ok: true, text: `Recalled ${p.ign} from ${p.loan!.clubName}.` });
                  })}
                {!early && !p.loan && onSendLoan && loanOpts.length > 0 &&
                  button(pickerOpen ? 'Hide loan' : 'Loan abroad', () => {
                    if (pickerOpen) {
                      setLoanPid(null);
                    } else {
                      setLoanPid(p.pid);
                      setLoanClubId(loanOpts[0].club.id);
                    }
                  })}
                {button('Release', () => onRelease(p.pid))}
              </span>
              {pickerOpen && onSendLoan && selectedOpt && (
                <div className="loan-picker">
                  <select
                    className="select"
                    value={selectedOpt.club.id}
                    aria-label={`Select host club for ${p.ign}`}
                    onChange={(e) => setLoanClubId(e.target.value)}
                  >
                    {loanOpts.map((opt) => (
                      <option key={opt.club.id} value={opt.club.id}>
                        {opt.league} · {opt.club.name} ({opt.fee > 0 ? `pay ${formatMoney(opt.fee)}` : `earn ${formatMoney(-opt.fee)}`})
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={() => {
                      const res = onSendLoan(p.pid, selectedOpt.club.id);
                      if (res.ok) {
                        setLoanPid(null);
                        setLoanNote({
                          ok: true,
                          text: `${p.ign} loaned to ${selectedOpt.club.name} (${selectedOpt.league}).`,
                        });
                      } else {
                        setLoanNote({ ok: false, text: res.error ?? 'Could not send on loan.' });
                      }
                    }}
                  >
                    Confirm Loan
                  </button>
                  <button type="button" className="btn" onClick={() => setLoanPid(null)}>
                    Cancel
                  </button>
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {academy.some((p) => !p.proDeal && p.age >= CALL_UP_AGE) && (
        <p className="preview-sub">
          A professional deal pays {formatMoney(proPay(state) / 2)} a season in the academy and{' '}
          {formatMoney(proPay(state))} on the roster. A kid you call up gets one too.
        </p>
      )}

      {bench.length > 0 && academy.length < ACADEMY_SIZE && (
        <>
          <div className="card-title" style={{ marginTop: 12 }}>From your bench</div>
          <ul className="preview-list">
            {bench.map((p) => (
              <li key={p.pid}>
                {name(p)}
                <span className="preview-sub">
                  {p.role} · age {p.age} · {p.ratings.ovr} OVR · {potText(state, p)} POT
                </span>
                <span style={{ marginLeft: 'auto' }}>
                  {button('Send down', () => onSendDown(p.pid), academyProblem(state, tid, p))}
                </span>
              </li>
            ))}
          </ul>
          <p className="preview-sub">They train there only if they arrive in the first half of the season.</p>
        </>
      )}

      {onChange && <AcademyLinks state={state} onChange={onChange} onSelectPlayer={onSelectPlayer} />}

      <div className="card-title" style={{ marginTop: 12 }}>
        <span>Academy level</span>
        <span className="preview-sub">now level {level}</span>
      </div>
      <div className="row-wrap" style={{ gap: 6 }} role="group" aria-label="Academy level to pay for">
        {LEVELS.map((l) => (
          <button
            key={l}
            type="button"
            className={`btn btn-sm${plan === l ? ' btn-primary' : ''}`}
            aria-pressed={plan === l}
            onClick={() => onLevel(l)}
          >
            Level {l} · {ACADEMY_LEVELS[l].cost ? formatMoney(ACADEMY_LEVELS[l].cost) : 'free'}
          </button>
        ))}
      </div>
      <Hint short={next === level ? `You stay at level ${level}.` : `You move to level ${next} next season.`}>
        Paid as each season starts, one level a year. At level {plan}, players improve {ACADEMY_LEVELS[plan].growth} times
        as fast until {ACADEMY_LEVELS[plan].upTo} OVR, and you read a kid’s POT to within {ACADEMY_LEVELS[plan].spread}.
      </Hint>
    </div>
  );
};

/** A rival wants one of your kids: match, or take the fee. */
export const KidOfferCard: React.FC<{
  state: LeagueState;
  onAnswer: (match: boolean) => void;
  onSelectPlayer: (pid: number) => void;
}> = ({ state, onAnswer, onSelectPlayer }) => {
  const offer = openKidOffer(state);
  if (!offer) return null;
  const { kid, buyer, canMatch } = offer;
  const pay = matchPay(state);
  return (
    <div className="card" style={{ borderColor: 'var(--accent-amber)' }}>
      <div className="card-title">{buyer.name} want your academy player</div>
      <p style={{ margin: '0 0 10px' }}>
        <button type="button" className="player-link" data-pid={kid.pid} onClick={() => onSelectPlayer(kid.pid)}>
          {kid.ign}
        </button>{' '}
        <span className="preview-sub">
          {kid.role} · age {kid.age} · {kid.ratings.ovr} OVR · {potText(state, kid)} POT
        </span>
      </p>
      <p className="preview-sub" style={{ marginBottom: 10 }}>
        Match with a {PRO_YEARS}-season deal at {formatMoney(pay / 2)} in the academy and {formatMoney(pay)} on the
        roster, or let them go for a {formatMoney(poachFee(state))} fee.{' '}
        {canMatch ? 'If you don’t answer, you match.' : 'You can’t afford to match.'}
      </p>
      <div className="row-wrap" style={{ gap: 8 }}>
        <button type="button" className="btn btn-primary" disabled={!canMatch} onClick={() => onAnswer(true)}>
          Match the Offer
        </button>
        <button type="button" className="btn" onClick={() => onAnswer(false)}>
          Let Them Go
        </button>
      </div>
    </div>
  );
};
