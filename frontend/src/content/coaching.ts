/** How coaching works. SAMPLE marks a placeholder to confirm with the club. */

export const method: ReadonlyArray<{ title: string; when: string; text: string }> = [
  { title: 'Assess', when: 'Week 0', text: 'Ninety minutes on how you move, how much you lift, how long you last and how you recover. You see every number.' },
  { title: 'Plan', when: 'Before week 1', text: 'Your coach writes twelve weeks around your goal and your calendar, and goes through it with you line by line.' },
  { title: 'Coach', when: 'Weeks 1 to 12', text: 'Three or four sessions a week from your plan. Your coach watches how you lift, corrects you, and decides when more weight goes on.' },
  { title: 'Test again', when: 'Week 12', text: 'The same tests in the same order. You compare the two sheets, and the next twelve weeks start from there.' },
];

/**
 * An example of twelve weeks of back squats, five sets of five. SAMPLE: a made-up
 * but realistic plan, labelled as an example wherever it is shown.
 */
export const log: ReadonlyArray<{ week: number; kg: number; note?: string }> = [
  { week: 1, kg: 100 },
  { week: 2, kg: 102.5 },
  { week: 3, kg: 105 },
  { week: 4, kg: 90, note: 'Light week and check-in' },
  { week: 5, kg: 105 },
  { week: 6, kg: 107.5 },
  { week: 7, kg: 110 },
  { week: 8, kg: 92.5, note: 'Light week and check-in' },
  { week: 9, kg: 110 },
  { week: 10, kg: 112.5 },
  { week: 11, kg: 115 },
  { week: 12, kg: 120, note: 'Test again' },
];

export const joinSteps = [
  { title: 'Book a visit', when: 'Two minutes', text: 'Choose a day and a time of day. We confirm by email within one working day.' },
  { title: 'See the club', when: 'About 45 minutes', text: 'Walk the floor and the recovery rooms, and talk to a coach about what you are training for. Try a session if you like.' },
  { title: 'Choose a membership', when: 'After your visit', text: 'Your coach recommends one. Nobody asks you to decide on the day.' },
  { title: 'Get assessed', when: 'Week 0, 90 minutes', text: 'Movement, strength, conditioning and recovery, with the coach who will write your programme.' },
  { title: 'Start your first twelve weeks', when: 'Weeks 1 to 12', text: 'Three or four sessions a week from a written plan, check-ins at weeks 4 and 8, and the same tests again at week 12.' },
] as const;

/** The words around the example log. SAMPLE, like the log itself. */
export const logWords = {
  example: 'This is an example, not a real member: twelve weeks of squats, five sets of five.',
  sets: 'Five sets of five means you squat the same weight five times, rest for three minutes, and do that five times.',
  endText: 'Three weeks up, one light week, and again. The light weeks are planned: you recover, and your coach checks the plan. Week 12 is the test, and the next twelve weeks start from there.',
} as const;

/** What your coach does, and what you do about it. SAMPLE: confirm with the club. */
export const voices: ReadonlyArray<{ coach: string; you: string }> = [
  { coach: 'Your coach writes every session before you arrive.', you: 'You turn up and do it.' },
  { coach: 'Your coach watches every set.', you: 'You lift every set.' },
  { coach: 'Your coach decides when more weight goes on.', you: 'You say when something hurts.' },
  { coach: 'Your coach plans the light weeks.', you: 'You take them. And you sleep.' },
];

/** The words at the top and the bottom of the coaching page. */
export const promise = {
  lead: 'The same person tests you, writes your plan, stands next to you while you lift, and tests you again.',
  method: 'How the twelve weeks work',
  often: 'How often your coach stands next to you depends on your membership.',
  oftenLink: 'See the memberships',
  closing: 'Come and meet a coach.',
} as const;
