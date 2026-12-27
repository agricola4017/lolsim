import { getPlayerAdvancedStats } from '../engine/analytics';
import { computeGoatRankings } from '../engine/history';
import { summarizeImpact } from '../engine/impact';
import { isUnseenProspect } from '../engine/origin';
import { museumRooms } from '../engine/round2/museum';
import { userWorldsRun } from '../engine/worldsFinish';
import { ARCHETYPE_LABELS, LeagueState, Player, ROLES } from '../types';
import { renderPlayerAvatarMarkup } from './avatarSvg';
import { renderTeamCrestMarkup } from './crestSvg';
import { aggregateStats, formatKda, formatPct } from './format';

export interface ShareCardArtifact {
  svg: string;
  filename: string;
  title: string;
  summary: string;
}

const FONT = "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";

export function escapeXml(str: string): string {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function truncateSvgText(str: string, max: number): string {
  const s = String(str ?? '').trim();
  if (s.length <= max) return s;
  return `${s.slice(0, Math.max(1, max - 1)).trimEnd()}…`;
}

function safeHex(color: string | undefined, fallback: string): string {
  return color && /^#[0-9a-fA-F]{3,8}$/.test(color) ? color : fallback;
}

function statTile(x: number, y: number, w: number, label: string, value: string, accent = '#f8fafc'): string {
  return `<rect x="${x}" y="${y}" width="${w}" height="96" rx="14" fill="#1e293b" stroke="#334155" stroke-width="1.5"/>` +
    `<text x="${x + w / 2}" y="${y + 34}" text-anchor="middle" font-family="${FONT}" font-size="14" font-weight="700" fill="#94a3b8" letter-spacing="1.2">${escapeXml(label)}</text>` +
    `<text x="${x + w / 2}" y="${y + 72}" text-anchor="middle" font-family="${FONT}" font-size="30" font-weight="800" fill="${escapeXml(accent)}">${escapeXml(value)}</text>`;
}

function sparklineSvg(points: { season: number; ovr: number }[], x: number, y: number, w: number, h: number, stroke: string): string {
  if (points.length === 0) return '';
  const vals = points.map((p) => p.ovr);
  const min = Math.min(...vals) - 4;
  const max = Math.max(...vals) + 4;
  const span = Math.max(1, max - min);
  const coords = points.map((pt, i) => {
    const px = points.length === 1 ? x + w / 2 : x + (i / (points.length - 1)) * w;
    const py = y + h - ((pt.ovr - min) / span) * h;
    return { px, py, pt };
  });
  const path = coords.map((c, i) => `${i === 0 ? 'M' : 'L'} ${c.px.toFixed(1)} ${c.py.toFixed(1)}`).join(' ');
  const dots = coords
    .map(
      (c) =>
        `<circle cx="${c.px.toFixed(1)}" cy="${c.py.toFixed(1)}" r="5" fill="${escapeXml(stroke)}" stroke="#0f172a" stroke-width="2"/>`
    )
    .join('');
  const first = coords[0];
  const last = coords[coords.length - 1];
  const labels =
    `<text x="${x}" y="${y + h + 24}" font-family="${FONT}" font-size="13" fill="#94a3b8">S${first.pt.season} (${first.pt.ovr})</text>` +
    (coords.length > 1
      ? `<text x="${x + w}" y="${y + h + 24}" text-anchor="end" font-family="${FONT}" font-size="13" fill="#e2e8f0" font-weight="700">S${last.pt.season} (${last.pt.ovr})</text>`
      : '');
  return `<path d="${path}" fill="none" stroke="${escapeXml(stroke)}" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>${dots}${labels}`;
}

export function buildDynastyCardSvg(state: LeagueState, tid: number): ShareCardArtifact {
  const team = state.teams.find((t) => t.tid === tid) ?? state.teams[0];
  const pri = safeHex(team.color, '#2563eb');
  const sec = safeHex(team.secondaryColor, '#93c5fd');

  const history = team.history ?? [];
  const allWins = history.reduce((s, h) => s + h.wins, 0) + team.wins;
  const allLosses = history.reduce((s, h) => s + h.losses, 0) + team.losses;
  const winPct = allWins + allLosses > 0 ? formatPct(allWins / (allWins + allLosses)) : '0%';
  const domesticTitles = state.awards.filter((a) => a.championTid === team.tid).length;
  const worldsTitles = (state.worldsHistory ?? []).filter((w) => w.championId === `reg-${team.tid}`).length;
  const banners = (state.dynasties ?? []).filter((d) => d.tid === team.tid);
  const latestBanner = banners[banners.length - 1];
  const firstSeason = history[0]?.season ?? state.season;
  const retired = team.retiredNumbers ?? [];

  const rooms = team.tid === state.userTid ? museumRooms(state) : [];
  const cases = rooms.flatMap((r) => r.cases);
  const filledCases = cases.filter((c) => c.filled).length;

  const legends = state.players
    .map((p) => {
      const teamLines = p.stats.filter((s) => s.tid === team.tid);
      if (teamLines.length === 0) return null;
      const gp = teamLines.reduce((s, l) => s + l.gp, 0);
      const titles = p.awards.filter((a) => a.tid === team.tid && /Champion/i.test(a.type)).length;
      const score = gp + titles * 25 + p.peakOvr * 0.8;
      return { p, gp, titles, score };
    })
    .filter((x): x is NonNullable<typeof x> => Boolean(x))
    .sort((a, b) => b.score - a.score)
    .slice(0, 3);

  const starters = ROLES.map((role, slot) =>
    state.players.find((p) => p.tid === team.tid && p.rosterSlot === slot) ??
    state.players.find((p) => p.tid === team.tid && p.role === role)
  ).filter((p): p is Player => Boolean(p));

  const starterMarkup = starters
    .slice(0, 5)
    .map((p, i) => {
      const cx = 64 + i * 170;
      const av = renderPlayerAvatarMarkup(p.avatar, pri, sec, `d${i}`);
      return `<g transform="translate(${cx}, 890)">` +
        `<g transform="scale(1.55)">${av}</g>` +
        `<text x="62" y="152" text-anchor="middle" font-family="${FONT}" font-size="18" font-weight="800" fill="#f8fafc">${escapeXml(truncateSvgText(p.ign, 11))}</text>` +
        `<text x="62" y="176" text-anchor="middle" font-family="${FONT}" font-size="13" font-weight="700" fill="#94a3b8">${escapeXml(p.role)} · ${p.ratings.ovr} OVR</text>` +
        `</g>`;
    })
    .join('');

  const legendMarkup = legends.length > 0
    ? legends
        .map(
          (l, i) =>
            `<g transform="translate(64, ${600 + i * 48})">` +
            `<text x="0" y="24" font-family="${FONT}" font-size="20" font-weight="800" fill="${i === 0 ? '#fbbf24' : '#e2e8f0'}">#${i + 1} ${escapeXml(truncateSvgText(l.p.ign, 18))}</text>` +
            `<text x="280" y="24" font-family="${FONT}" font-size="16" fill="#94a3b8">${escapeXml(l.p.role)} · Peak ${l.p.peakOvr}</text>` +
            `<text x="832" y="24" text-anchor="end" font-family="${FONT}" font-size="16" font-weight="700" fill="#cbd5e1">${l.gp} GP${l.titles > 0 ? ` · ${l.titles} Title${l.titles === 1 ? '' : 's'}` : ''}</text>` +
            `</g>`
        )
        .join('')
    : `<text x="64" y="636" font-family="${FONT}" font-size="17" fill="#64748b">Play matches to carve franchise legends.</text>`;

  const retiredLine =
    retired.length > 0
      ? retired
          .slice(0, 8)
          .map((r) => `#${r.number} ${r.ign}`)
          .join('   ·   ')
      : 'No retired numbers yet';

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="960" height="1200" viewBox="0 0 960 1200">` +
    `<defs>` +
    `<linearGradient id="dyn-bg" x1="0" y1="0" x2="1" y2="1">` +
    `<stop offset="0%" stop-color="#0f172a"/><stop offset="55%" stop-color="#111827"/><stop offset="100%" stop-color="${escapeXml(pri)}" stop-opacity="0.45"/>` +
    `</linearGradient>` +
    `</defs>` +
    `<rect width="960" height="1200" fill="#0f172a"/>` +
    `<rect width="960" height="1200" fill="url(#dyn-bg)"/>` +
    `<rect x="28" y="28" width="904" height="1144" rx="28" fill="none" stroke="${escapeXml(sec)}" stroke-opacity="0.35" stroke-width="2"/>` +
    `<text x="64" y="84" font-family="${FONT}" font-size="15" font-weight="800" fill="${escapeXml(sec)}" letter-spacing="2.4">${escapeXml(truncateSvgText(state.name.toUpperCase(), 38))} · FRANCHISE DYNASTY</text>` +
    `<text x="896" y="84" text-anchor="end" font-family="${FONT}" font-size="15" font-weight="700" fill="#94a3b8">S${firstSeason}–S${state.season}</text>` +
    `<g transform="translate(64, 124) scale(4.2)">${renderTeamCrestMarkup(team.abbrev, pri, sec, team.icon)}</g>` +
    `<text x="206" y="182" font-family="${FONT}" font-size="52" font-weight="900" fill="#ffffff">${escapeXml(truncateSvgText(team.name, 22))}</text>` +
    `<text x="206" y="220" font-family="${FONT}" font-size="22" font-weight="700" fill="#cbd5e1">${escapeXml(team.abbrev)} · ${escapeXml(team.region)}${latestBanner ? ` · ${escapeXml(truncateSvgText(latestBanner.name, 24))}` : ''}</text>` +
    `<line x1="64" y1="286" x2="896" y2="286" stroke="#334155" stroke-width="1.5"/>` +
    statTile(64, 320, 196, 'ALL-TIME W–L', `${allWins}–${allLosses}`, '#f8fafc') +
    statTile(276, 320, 196, 'WIN RATE', winPct, '#38bdf8') +
    statTile(488, 320, 196, 'LEAGUE TITLES', String(domesticTitles), domesticTitles > 0 ? '#fbbf24' : '#f8fafc') +
    statTile(700, 320, 196, 'WORLDS TITLES', String(worldsTitles), worldsTitles > 0 ? '#f59e0b' : '#f8fafc') +
    `<rect x="64" y="446" width="832" height="84" rx="14" fill="#1e293b" stroke="#334155" stroke-width="1.5"/>` +
    `<text x="90" y="480" font-family="${FONT}" font-size="13" font-weight="800" fill="#94a3b8" letter-spacing="1.4">RETIRED NUMBERS${cases.length > 0 ? `   ·   MUSEUM ${filledCases}/${cases.length}` : ''}</text>` +
    `<text x="90" y="511" font-family="${FONT}" font-size="18" font-weight="700" fill="#e2e8f0">${escapeXml(truncateSvgText(retiredLine, 68))}</text>` +
    `<text x="64" y="582" font-family="${FONT}" font-size="16" font-weight="800" fill="${escapeXml(sec)}" letter-spacing="2">FRANCHISE LEGENDS</text>` +
    legendMarkup +
    `<line x1="64" y1="812" x2="896" y2="812" stroke="#334155" stroke-width="1.5"/>` +
    `<text x="64" y="856" font-family="${FONT}" font-size="16" font-weight="800" fill="${escapeXml(sec)}" letter-spacing="2">ACTIVE STARTING FIVE</text>` +
    starterMarkup +
    `<text x="480" y="1136" text-anchor="middle" font-family="${FONT}" font-size="14" font-weight="700" fill="#64748b" letter-spacing="1.8">LOLSIM · SEASON ${state.season}</text>` +
    `</svg>`;

  return {
    svg,
    filename: 'lolsim-card-dynasty.png',
    title: `${team.name} — Dynasty Poster`,
    summary: `${allWins}–${allLosses} (${winPct}) · ${domesticTitles} League · ${worldsTitles} Worlds`,
  };
}

export function buildPlayerCardSvg(state: LeagueState, pid: number): ShareCardArtifact {
  const player = state.players.find((p) => p.pid === pid) ?? state.players[0];
  const unseen = isUnseenProspect(state, player);
  const team = player.tid >= 0 ? state.teams.find((t) => t.tid === player.tid) : undefined;
  const pri = safeHex(team?.color, '#2563eb');
  const sec = safeHex(team?.secondaryColor, '#93c5fd');

  const regLines = player.stats.filter((s) => !s.playoffs);
  const agg = aggregateStats(regLines);
  const impact = summarizeImpact(regLines);
  const adv = getPlayerAdvancedStats(player, undefined, false);
  const goat = computeGoatRankings(state).find((g) => g.pid === player.pid);

  const champCounts = new Map<string, number>();
  for (const s of player.stats) {
    for (const [cid, count] of Object.entries(s.champsPlayed ?? {})) {
      champCounts.set(cid, (champCounts.get(cid) ?? 0) + count);
    }
  }
  const topChamps = state.champions
    .filter((c) => c.roles.includes(player.role))
    .map((c) => ({
      name: c.name,
      mastery: player.champMastery[c.id] ?? 0,
      games: champCounts.get(c.id) ?? 0,
    }))
    .sort((a, b) => b.games - a.games || b.mastery - a.mastery)
    .slice(0, 3);

  const titles = player.awards.filter((a) => /^Champion$/i.test(a.type)).length;
  const worlds = player.awards.filter((a) => /Worlds Champion/i.test(a.type)).length;
  const mvps = player.awards.filter((a) => /Regular Season MVP/i.test(a.type)).length;
  const fmvps = player.awards.filter((a) => /Finals MVP/i.test(a.type)).length;
  const allLg = player.awards.filter((a) => /All-League/i.test(a.type)).length;

  const teamLabel = team
    ? `${team.name} (${team.abbrev})`
    : player.tid === -4
      ? 'Playing Abroad'
      : player.tid === -3
        ? 'Academy Prospect'
        : player.tid === -1
          ? 'Free Agent'
          : `Retired${player.retiredYear ? ` (S${player.retiredYear})` : ''}`;

  const histPoints = unseen
    ? []
    : [...player.ratingsHistory, player.ratings]
        .reduce<{ season: number; ovr: number }[]>((acc, r) => {
          const ex = acc.find((x) => x.season === r.season);
          if (ex) ex.ovr = r.ovr;
          else acc.push({ season: r.season, ovr: r.ovr });
          return acc;
        }, [])
        .sort((a, b) => a.season - b.season);

  const awardChips = [
    worlds > 0 ? `${worlds}× Worlds` : '',
    titles > 0 ? `${titles}× Title` : '',
    mvps > 0 ? `${mvps}× MVP` : '',
    fmvps > 0 ? `${fmvps}× FMVP` : '',
    allLg > 0 ? `${allLg}× All-League` : '',
  ].filter(Boolean);

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="960" height="1200" viewBox="0 0 960 1200">` +
    `<defs>` +
    `<linearGradient id="pl-bg" x1="0" y1="0" x2="1" y2="1">` +
    `<stop offset="0%" stop-color="#0f172a"/><stop offset="60%" stop-color="#111827"/><stop offset="100%" stop-color="${escapeXml(pri)}" stop-opacity="0.5"/>` +
    `</linearGradient>` +
    `</defs>` +
    `<rect width="960" height="1200" fill="#0f172a"/>` +
    `<rect width="960" height="1200" fill="url(#pl-bg)"/>` +
    `<rect x="28" y="28" width="904" height="1144" rx="28" fill="none" stroke="${escapeXml(sec)}" stroke-opacity="0.35" stroke-width="2"/>` +
    `<text x="64" y="84" font-family="${FONT}" font-size="15" font-weight="800" fill="${escapeXml(sec)}" letter-spacing="2.4">${escapeXml(truncateSvgText(state.name.toUpperCase(), 34))} · CAREER CARD</text>` +
    `<text x="896" y="84" text-anchor="end" font-family="${FONT}" font-size="15" font-weight="700" fill="${player.hof ? '#fbbf24' : '#94a3b8'}">${player.hof ? 'HALL OF FAME' : goat ? `GOAT #${goat.rank}` : `SEASON ${state.season}`}</text>` +
    `<g transform="translate(64, 128) scale(2.45)">${renderPlayerAvatarMarkup(player.avatar, pri, sec, 'p0')}</g>` +
    `<text x="292" y="182" font-family="${FONT}" font-size="56" font-weight="900" fill="#ffffff">${escapeXml(truncateSvgText(player.ign, 16))}</text>` +
    `<text x="292" y="220" font-family="${FONT}" font-size="22" font-weight="600" fill="#cbd5e1">${player.number !== undefined ? `#${player.number} · ` : ''}${escapeXml(truncateSvgText(`${player.firstName} ${player.lastName}`, 28))}</text>` +
    `<text x="292" y="256" font-family="${FONT}" font-size="19" font-weight="700" fill="${escapeXml(sec)}">${escapeXml(player.role)} · ${escapeXml(player.region)} · ${escapeXml(truncateSvgText(teamLabel, 28))}</text>` +
    `<text x="292" y="288" font-family="${FONT}" font-size="17" fill="#94a3b8">${unseen ? `Age ${player.age} · Ratings unseen` : `${escapeXml(ARCHETYPE_LABELS[player.archetype])} · Age ${player.age}`}</text>` +
    `<line x1="64" y1="358" x2="896" y2="358" stroke="#334155" stroke-width="1.5"/>` +
    statTile(64, 392, 196, 'CURRENT OVR', unseen ? '?' : String(player.ratings.ovr), '#38bdf8') +
    statTile(276, 392, 196, 'PEAK OVR', unseen ? '?' : String(player.peakOvr), '#fbbf24') +
    statTile(488, 392, 196, 'CAREER GP', String(agg.gp), '#f8fafc') +
    statTile(700, 392, 196, 'WIN–LOSS', `${agg.wins}–${agg.losses}`, '#f8fafc') +
    statTile(64, 506, 196, 'CAREER KDA', agg.gp > 0 ? formatKda(agg.kills, agg.deaths, agg.assists) : '—', '#f8fafc') +
    statTile(276, 506, 196, 'CAREER DPM', agg.gp > 0 ? String(Math.round(agg.dpm)) : '—', '#f8fafc') +
    statTile(488, 506, 196, 'IMPACT', impact ? String(Math.round(impact.impact)) : '—', '#34d399') +
    statTile(700, 506, 196, 'VORP', agg.gp > 0 ? adv.vorp.toFixed(1) : '—', '#a78bfa') +
    `<rect x="64" y="636" width="832" height="92" rx="14" fill="#1e293b" stroke="#334155" stroke-width="1.5"/>` +
    `<text x="90" y="672" font-family="${FONT}" font-size="13" font-weight="800" fill="#94a3b8" letter-spacing="1.4">HONOURS &amp; AWARDS</text>` +
    `<text x="90" y="706" font-family="${FONT}" font-size="20" font-weight="800" fill="${awardChips.length > 0 ? '#fbbf24' : '#64748b'}">${escapeXml(truncateSvgText(awardChips.length > 0 ? awardChips.join('   ·   ') : 'Chasing first career trophy', 64))}</text>` +
    `<rect x="64" y="756" width="832" height="148" rx="14" fill="#1e293b" stroke="#334155" stroke-width="1.5"/>` +
    `<text x="90" y="792" font-family="${FONT}" font-size="13" font-weight="800" fill="#94a3b8" letter-spacing="1.4">SIGNATURE CHAMPIONS</text>` +
    topChamps
      .map(
        (c, i) =>
          `<text x="${90 + i * 270}" y="838" font-family="${FONT}" font-size="24" font-weight="800" fill="#f8fafc">${escapeXml(truncateSvgText(c.name, 14))}</text>` +
          `<text x="${90 + i * 270}" y="870" font-family="${FONT}" font-size="15" fill="#94a3b8">${unseen ? `${c.games} GP` : `${c.games} GP · Mastery ${c.mastery}`}</text>`
      )
      .join('') +
    `<text x="64" y="952" font-family="${FONT}" font-size="14" font-weight="800" fill="${escapeXml(sec)}" letter-spacing="1.8">OVR TRAJECTORY</text>` +
    (unseen || histPoints.length === 0
      ? `<text x="64" y="1012" font-family="${FONT}" font-size="18" fill="#64748b">Ratings curve hidden until drafted.</text>`
      : sparklineSvg(histPoints, 64, 976, 832, 92, '#38bdf8')) +
    `<text x="480" y="1136" text-anchor="middle" font-family="${FONT}" font-size="14" font-weight="700" fill="#64748b" letter-spacing="1.8">LOLSIM · SEASON ${state.season}</text>` +
    `</svg>`;

  return {
    svg,
    filename: 'lolsim-card-player.png',
    title: `${player.ign} — Career Card`,
    summary: unseen
      ? `${player.role} prospect`
      : `${player.role} · ${player.ratings.ovr} OVR (Peak ${player.peakOvr})`,
  };
}

export function buildWorldsChampionCardSvg(state: LeagueState): ShareCardArtifact | null {
  const run = userWorldsRun(state);
  if (!run || run.place !== 1) return null;
  const { club, series } = run;
  const final = series[series.length - 1];
  const pri = safeHex(club.color, '#d97706');
  const sec = safeHex(club.secondaryColor, '#fde68a');

  const startersMarkup = club.starters
    .slice(0, 5)
    .map((p, i) => {
      const cx = 64 + i * 170;
      return `<g transform="translate(${cx}, 530)">` +
        `<g transform="scale(1.6)">${renderPlayerAvatarMarkup(p.avatar, pri, sec, `w${i}`)}</g>` +
        `<text x="64" y="156" text-anchor="middle" font-family="${FONT}" font-size="19" font-weight="800" fill="#f8fafc">${escapeXml(truncateSvgText(p.ign, 11))}</text>` +
        `<text x="64" y="182" text-anchor="middle" font-family="${FONT}" font-size="14" font-weight="700" fill="#fbbf24">${escapeXml(ROLES[i] ?? p.role)}</text>` +
        `</g>`;
    })
    .join('');

  const pathMarkup = series
    .slice(0, 6)
    .map(
      (s, i) =>
        `<g transform="translate(64, ${812 + i * 44})">` +
        `<text x="0" y="24" font-family="${FONT}" font-size="19" font-weight="700" fill="#e2e8f0">${escapeXml(truncateSvgText(s.name, 26))}</text>` +
        `<text x="380" y="24" font-family="${FONT}" font-size="18" fill="#94a3b8">vs ${escapeXml(truncateSvgText(s.foe, 20))}</text>` +
        `<text x="832" y="24" text-anchor="end" font-family="${FONT}" font-size="19" font-weight="800" fill="#fbbf24">${s.won ? 'W' : 'L'} ${escapeXml(s.score)}</text>` +
        `</g>`
    )
    .join('');

  const mvpName = state.worlds?.finalsMvpIgn ?? club.starters[0]?.ign ?? 'MVP';

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="960" height="1200" viewBox="0 0 960 1200">` +
    `<defs>` +
    `<linearGradient id="wc-bg" x1="0" y1="0" x2="1" y2="1">` +
    `<stop offset="0%" stop-color="#0f172a"/><stop offset="45%" stop-color="#1e1b0e"/><stop offset="100%" stop-color="${escapeXml(pri)}" stop-opacity="0.55"/>` +
    `</linearGradient>` +
    `</defs>` +
    `<rect width="960" height="1200" fill="#0f172a"/>` +
    `<rect width="960" height="1200" fill="url(#wc-bg)"/>` +
    `<rect x="28" y="28" width="904" height="1144" rx="28" fill="none" stroke="#fbbf24" stroke-opacity="0.55" stroke-width="2.5"/>` +
    `<text x="480" y="102" text-anchor="middle" font-family="${FONT}" font-size="18" font-weight="800" fill="#fbbf24" letter-spacing="4">SEASON ${state.season} · WORLD CHAMPIONS</text>` +
    `<g transform="translate(416, 134) scale(4.6)">${renderTeamCrestMarkup(club.abbrev, pri, sec, club.icon)}</g>` +
    `<text x="480" y="330" text-anchor="middle" font-family="${FONT}" font-size="58" font-weight="900" fill="#ffffff">${escapeXml(truncateSvgText(club.name, 24))}</text>` +
    `<text x="480" y="378" text-anchor="middle" font-family="${FONT}" font-size="24" font-weight="700" fill="#fde68a">Defeated ${escapeXml(truncateSvgText(final.foe, 24))} (${escapeXml(final.score)}) in the Grand Final</text>` +
    `<rect x="250" y="408" width="460" height="58" rx="29" fill="#fbbf24" fill-opacity="0.16" stroke="#fbbf24" stroke-opacity="0.6"/>` +
    `<text x="480" y="446" text-anchor="middle" font-family="${FONT}" font-size="22" font-weight="800" fill="#fde68a">FINALS MVP: ${escapeXml(truncateSvgText(mvpName, 20))}</text>` +
    startersMarkup +
    `<line x1="64" y1="756" x2="896" y2="756" stroke="#fbbf24" stroke-opacity="0.3" stroke-width="1.5"/>` +
    `<text x="64" y="796" font-family="${FONT}" font-size="15" font-weight="800" fill="#fbbf24" letter-spacing="2.2">CHAMPIONSHIP RUN</text>` +
    pathMarkup +
    `<text x="480" y="1136" text-anchor="middle" font-family="${FONT}" font-size="14" font-weight="700" fill="#94a3b8" letter-spacing="1.8">LOLSIM · WORLDS ${state.season}</text>` +
    `</svg>`;

  return {
    svg,
    filename: 'lolsim-card-worlds.png',
    title: `${club.name} — Season ${state.season} World Champions`,
    summary: `Beat ${final.foe} ${final.score} · Finals MVP: ${mvpName}`,
  };
}

function base64ToBlob(base64: string, type = 'image/png'): Blob {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return new Blob([bytes], { type });
}

/** Rasterize a standalone SVG string into a PNG Blob + raw base64 string (browser / WebView). */
export async function svgToPngBlob(
  svg: string,
  width = 960,
  height = 1200
): Promise<{ blob: Blob; base64: string }> {
  const svgBlob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(svgBlob);
  try {
    const img = new Image();
    img.width = width;
    img.height = height;
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error('Could not render poster image.'));
      img.src = url;
    });
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas is unavailable.');
    ctx.drawImage(img, 0, 0, width, height);
    const dataUrl = canvas.toDataURL('image/png');
    const base64 = dataUrl.replace(/^data:image\/png;base64,/, '');
    const blob = await new Promise<Blob>((resolve) => {
      canvas.toBlob((b) => resolve(b ?? base64ToBlob(base64)), 'image/png');
    });
    return { blob, base64 };
  } finally {
    URL.revokeObjectURL(url);
  }
}
