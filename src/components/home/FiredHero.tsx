import React from 'react';
import { OWNER_NAMES } from '../../engine/owner';
import { calcTeamOvr } from '../../engine/ratings';
import { formatMoney } from '../../utils/format';
import { Hero, HeroProps, Logo, PlayNow, PlayerName, teamOf } from './shared';

/** Sacked: why, and who will have you. */
export const FiredHero: React.FC<HeroProps & { onTakeJob: (tid: number) => void }> = ({
  state,
  play,
  badge,
  onTakeJob,
  onSelectPlayer,
}) => {
  const report = state.owner!.reports[state.owner!.reports.length - 1];
  return (
    <Hero
      title="You have been let go"
      sub={
        report
          ? `Season ${report.season} report card: ${report.grade} (${report.score}). Results ${report.results}/30, players ${report.players}/20, goals ${report.goals}/30, ${report.aim ? 'season aim' : 'promises'} ${report.promises}/20.${report.imperativeMet ? '' : ' You missed the must.'}`
          : undefined
      }
    >
      <ul className="preview-list">
        {state.owner!.jobOffers!.map((offer) => {
          const team = teamOf(state, offer.tid);
          const best = state.players.filter((p) => p.tid === offer.tid).sort((a, b) => b.ratings.ovr - a.ratings.ovr)[0];
          return (
            <li key={offer.tid} style={{ flexWrap: 'nowrap' }}>
              <Logo team={team} size={26} />
              <span style={{ flex: 1, minWidth: 0 }}>
                <strong>{team.name}</strong>
                <div className="preview-sub">
                  OVR {calcTeamOvr(state.players, offer.tid)} · {formatMoney(team.cash)} · {OWNER_NAMES[offer.type]}
                </div>
                {best && (
                  <div className="preview-sub">
                    Best: <PlayerName pid={best.pid} ign={best.ign} onSelect={onSelectPlayer} /> {best.role} {best.ratings.ovr}
                  </div>
                )}
              </span>
              <button type="button" className="btn btn-sm btn-primary" onClick={() => onTakeJob(offer.tid)}>
                Take job
              </button>
            </li>
          );
        })}
      </ul>
      <p className="preview-sub">
        Pressing {play.id === 'start' ? 'Start season' : 'Play'} takes the job at {teamOf(state, state.owner!.jobOffers![0].tid).name}.
      </p>
      <PlayNow play={play} badge={badge} />
    </Hero>
  );
};
