import {EVENT_NAMES, formatPlannerPower} from '../../../src/services/eventPlanner.js';
import {leadershipPower} from '../../../src/services/eventLeadership.js';
import {substituteParticipated} from '../../../src/services/attendanceHistory.js';
import {playerName} from './eventPresentation.js';

const MONTHS = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
const foundryPower = new Intl.NumberFormat('en',{notation:'compact',minimumFractionDigits:2,maximumFractionDigits:2});
const powerOf = (value, kind) => kind === 'canyon' ? formatPlannerPower(value, kind) : foundryPower.format(value);
function when(start) {
  if (!Number.isFinite(start)) return 'Time unavailable';
  const d = new Date(start);
  return d.getUTCDate()+' '+MONTHS[d.getUTCMonth()]+' '+d.getUTCFullYear()+' · '+d.toISOString().slice(11,16)+' UTC';
}

// Share of registered power lost (or gained) after substitutes, as a whole percentage; null until every reading is known.
export const netShare = power => power.net == null || !(power.registered.value > 0) ? null : Math.round(100*Math.abs(power.net)/power.registered.value);

// The absence report organisers paste into chat. Absent players are listed with their power; substitutes are counted only.
export function absenceReport(event) {
  const power = leadershipPower(event);
  const absent = event.rows.filter(row => row.record.role === 'join' && row.status === 'no-show')
    .sort((a, b) => (b.power ?? -1) - (a.power ?? -1) || playerName(a).localeCompare(playerName(b)));
  const subs = event.rows.filter(row => substituteParticipated(row.record));
  const total = v => !v.known ? 'Unknown' : powerOf(v.value, event.kind) + (v.known < v.total ? ' ('+(v.total-v.known)+' unknown)' : '');
  const summary = ['• Attendance rate: '+(event.metrics.rate == null ? 'Unavailable' : event.metrics.rate+'%')];
  if (absent.length) summary.push('• Absent troop power: '+total(power.noShows));
  if (subs.length) summary.push('• Substitutes: '+subs.length, '• Substitute power added: '+total(power.substitutes));
  if (netShare(power) != null) {
    const share = netShare(power);
    summary.push('• Net troop power '+(power.net > 0 ? 'gained' : 'lost')+': '+share+'%');
  }
  const excused = event.rows.filter(row => row.record.role === 'join' && row.status === 'excused')
    .sort((a, b) => playerName(a).localeCompare(playerName(b)));
  const lines = [EVENT_NAMES[event.kind]+' | '+event.alliance+' · Legion '+event.legion, when(event.start), '',
    'Attendance summary', ...summary];
  // Absent and Excused sections appear only when someone is in them.
  if (absent.length) lines.push('', 'Absent ('+absent.length+')',
    ...absent.map(row => '• '+playerName(row)+(row.power == null ? '' : ' ('+powerOf(row.power, event.kind)+')')));
  if (excused.length) lines.push('', 'Excused ('+excused.length+')', ...excused.map(row => '• '+playerName(row)));
  return lines.join('\n');
}
