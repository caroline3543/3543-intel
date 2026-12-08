// Canonical copy from the V2.7 copy contract (09_COPY_AND_GUIDANCE.md). Every page guide has
// purpose, ordered actions, feature definitions, "finished when" and the next step.
export const GUIDES = {
  strategy: {
    title: 'Define battle strategy',
    purpose: 'Choose your objectives and strategic priorities.',
    steps: ['Tick every objective you want to attack. The Capital and each spire are independent.', 'Open Objective details to see the buff, how long it lasts and who benefits.', 'If you attack the Capital, choose the primary alliance and, if you know, a preferred Tyrant candidate.', 'Tick any extra jobs the alliance needs, such as Dragonite or personal points.', 'Select Confirm strategy.'],
    defs: [['Objective', 'Something the alliance attacks: the Capital or a spire.'], ['Spire buff', 'A potential alliance-wide bonus. Buffs are not guaranteed or necessarily simultaneous. Details are provisional until verified in game.'], ['Tyrant candidate', 'Who you hope will claim the Tyrant title. Occupation credit goes to the rally captain.']],
    finished: 'At least one objective or support job is chosen.',
    next: 'Registration.',
  },
  home: {
    title: 'Your battle plan',
    purpose: 'See where you are and what to do next.',
    steps: ['Check the event details and deadlines.', 'Open Applicant data if you need to add or import applicants.', 'Follow the steps in order. You can come back to any step later.'],
    defs: [['Stage', 'One of five planning steps. A step is finished when its real work is done, not when you click Next.']],
    finished: 'All five steps show Done and the plan is approved.',
    next: 'Open the step marked Next.',
  },
  registration: {
    title: 'Applicant data',
    purpose: 'Collect and check who wants to fight before you plan.',
    steps: ['Review each applicant. Missing details are flagged, never guessed.', 'Add or correct an applicant by game ID.', 'Import or export applicants as a JSON file. You see a preview before anything changes.'],
    defs: [['Unknown', 'Not told yet. Unknown is never treated as zero or as confirmed.']],
    finished: 'You have the applicants you need and missing details are known.',
    next: 'Select participants.',
  },
  selection: {
    title: 'Registration',
    heading: 'Review applicants, shortlist joiners and choose rally leaders.',
    purpose: 'Review applicants, shortlist joiners and choose rally leaders.',
    steps: ['Recommend a shortlist, or move applicants between Applied, Shortlisted, Reserves and Rejected yourself.', 'Review the reasons.', 'Approve joiners and reserves.', 'Open Rally leaders and give a shortlisted player each objective, or use the Rally leader menu on their row.', 'Schedule replacements for the exact times a leader is away.'],
    defs: [['Applied', 'Signed up but not yet decided.'], ['Shortlisted', 'Chosen to fight.'], ['Reserve', 'A back-up who can replace someone.'], ['Rejected', 'Not taking part. Rejected players are kept out of later recommendations.'], ['Tier Troop Power', 'Quality of highest troop tiers, not troop quantities or guaranteed damage.'], ['Suitability', 'Individual weighted score, not collective value.'], ['Flexible support', 'Conditional assistance, not a scheduled takeover.']],
    finished: 'Joiners and reserves are approved and every objective has a rally leader.',
    next: 'Build teams and place them in alliances.',
  },
  teams: {
    title: 'Teams and allocation',
    heading: "Build each leader's team and place it in an alliance.",
    purpose: "Build each leader's team and place it in an alliance.",
    steps: ['Suggest teams.', 'Inspect Tier Troop Power and exact troops.', 'Drag players to adjust. On a phone, tap players and then a team.', 'Choose where each team fights from its card, or open Alliances to compare and suggest.'],
    defs: [['Dedicated replacement', 'Reserved for one team. Moves with that team.'], ['Shared support', 'An eligible pool in one alliance. Stays in its alliance when teams move.'], ['Complete team', 'A leader, joiners and dedicated replacements always move together.'], ['Capacity', 'How many players an alliance can hold. 60 is provisional until verified.'], ['City Power', 'Broad development proxy.']],
    finished: 'Joiners are on teams, shortages are reviewed and every team is in an alliance within capacity.',
    next: 'Check battle readiness.',
  },
  readiness: {
    title: 'Check battle readiness',
    heading: 'Make sure the plan works throughout battle.',
    purpose: 'Make sure the plan works throughout battle.',
    steps: ['Fix blocking errors first.', 'Review each warning: fix it or accept it with a reason.', 'Use Find missing joiners to see who could fill a gap.'],
    defs: [['Blocking error', 'Something that cannot work. It must be fixed.'], ['Warning', 'A risk you can accept, with a reason that is recorded.'], ['Norah joiners', 'Each rally wants a set number of unique Norah L5 joiners at every moment.']],
    finished: 'Blocking errors are resolved and warnings are reviewed.',
    next: 'Approve and share.',
  },
  approval: {
    title: 'Approve and share',
    heading: 'Approve and communicate responsibilities.',
    purpose: 'Approve and communicate responsibilities.',
    steps: ['Review, then approve the plan.', 'Copy the transfer and team instructions.', 'Check alliance membership and dispatch separately.'],
    defs: [['Approved plan', 'A frozen copy. Later changes happen in a draft and need re-approval.'], ['Membership', 'Which alliance a player is in now.'], ['Dispatch', 'Whether troops were actually sent.']],
    finished: 'The plan is approved and instructions are sent.',
    next: 'Run the battle.',
  },
  battle: {
    title: 'Battle execution',
    purpose: 'Run the approved plan on the day.',
    steps: ['Watch upcoming handovers.', 'Record who took part, who did not show and who was excused.'],
    defs: [['Scheduled', 'What the plan expects.'], ['Actual', 'What really happened. Never inferred from the schedule.']],
    finished: 'Attendance is recorded for everyone.',
    next: 'Review reliability.',
  },
  intelligence: {
    title: 'Opponent intelligence',
    purpose: 'Compare your approved roster with opponents.',
    steps: ['Import an opponent snapshot.', 'Compare score concentration.'],
    defs: [['Snapshot', 'A saved copy of an opponent roster at one moment. It is never edited afterwards.']],
    finished: 'You understand where opponents are stronger or weaker.',
    next: 'Return to the plan.',
  },
}

export const GLOSSARY = [
  ['Tier Troop Power', 'Quality of highest troop tiers, not troop quantities or guaranteed damage.'],
  ['City Power', 'Broad development proxy.'],
  ['Dedicated replacement', 'Reserved for a team.'],
  ['Shared support', 'Eligible same-alliance pool.'],
  ['Flexible support', 'Conditional assistance, not scheduled takeover.'],
  ['Suitability', 'Individual weighted score, not collective value.'],
]

export function guideText(id) {
  const g = GUIDES[id]
  const lines = [g.title, g.heading ?? g.purpose, '', 'What should I do?', ...g.steps.map((s, i) => `${i + 1}. ${s}`), '', 'What do the words mean?',
    ...g.defs.map(([t, d]) => `${t}: ${d}`), '', `Finished when: ${g.finished}`, `Next: ${g.next}`]
  return lines.join('\n')
}

export function fullGuideText() {
  return Object.keys(GUIDES).map(guideText).join('\n\n---\n\n') + '\n\n---\n\nGlossary\n' + GLOSSARY.map(([t, d]) => `${t}: ${d}`).join('\n')
}
