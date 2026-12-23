import type { ShotId } from './shots';
import type { TierId } from './membership';

/**
 * Copy for the club sections below the hero. Tone: direct, physical, short.
 * No invented numbers — anything measurable here is a fact of the programme.
 */

export interface Service {
  id: string;
  title: string;
  line: string;
  detail: ReadonlyArray<string>;
  shot: ShotId;
}

export const services: ReadonlyArray<Service> = [
  {
    id: 'crossfit',
    title: 'CrossFit Group Classes',
    line: 'Small coached groups. Barbells, gymnastics, engine work. Everyone pushes, no one hides.',
    detail: ['Capped class sizes', 'A coach on the floor every session', 'Scaled for every level'],
    shot: 'svc-crossfit',
  },
  {
    id: 'strength',
    title: 'Strength Training',
    line: 'Squat, press, pull, carry. Calibrated iron and a plan that adds weight to the bar every block.',
    detail: ['Competition racks & calibrated plates', 'Programmed in blocks', 'Technique first, load second'],
    shot: 'svc-strength',
  },
  {
    id: 'personal',
    title: 'Personal Training',
    line: 'One coach. One athlete. Every rep watched, every session written for you.',
    detail: ['Movement assessment', 'Individual programming', 'Progress reviews with your coach'],
    shot: 'svc-personal',
  },
  {
    id: 'events',
    title: 'Member Only Events',
    line: 'Throwdowns, workshops and open floors where the house trains together.',
    detail: ['In-house competitions', 'Coach-led workshops', 'Members and their guests'],
    shot: 'svc-events',
  },
];

export interface Step {
  numeral: string;
  title: string;
  line: string;
  shot: ShotId;
}

export const method: ReadonlyArray<Step> = [
  { numeral: '01', title: 'Assess', line: 'We measure where you start: movement, strength, engine and the goal that brought you here.', shot: 'svc-personal' },
  { numeral: '02', title: 'Build', line: 'A plan written around you — blocks, loads and sessions that fit the life you actually live.', shot: 'w-mon' },
  { numeral: '03', title: 'Coach', line: 'Every session coached. Cues, corrections, and someone who notices when you are ready for more.', shot: 'm-coach' },
  { numeral: '04', title: 'Progress', line: 'We test, track and adjust. The numbers move because the plan keeps moving with you.', shot: 'w-fri' },
];

export interface Milestone {
  day: string;
  title: string;
  line: string;
  shot: ShotId;
}

export const firstThirty: ReadonlyArray<Milestone> = [
  { day: 'Day 01', title: 'Application & Consultation', line: 'A conversation with a coach about your training, history and goals.', shot: 'j-consult' },
  { day: 'Day 03', title: 'Movement Assessment', line: 'Mobility, positions and baseline lifts — measured, not guessed.', shot: 'j-assess' },
  { day: 'Day 07', title: 'Personal Plan', line: 'Your first training block, written for you and walked through in person.', shot: 'j-plan' },
  { day: 'Day 08', title: 'Coached Sessions Begin', line: 'Classes and floor sessions with a coach who already knows your plan.', shot: 'j-coached' },
  { day: 'Day 30', title: 'Progress Review', line: 'We re-test, compare, and set the next block.', shot: 'j-review' },
];

export interface Day {
  day: string;
  short: string;
  focus: string;
  session: string;
  shot: ShotId;
  rest?: boolean;
}

export const week: ReadonlyArray<Day> = [
  { day: 'Monday', short: 'Mon', focus: 'Strength', session: 'Squat & press. Heavy, low reps, long rests.', shot: 'w-mon' },
  { day: 'Tuesday', short: 'Tue', focus: 'Conditioning', session: 'Row, bike and intervals to build the engine.', shot: 'w-tue' },
  { day: 'Wednesday', short: 'Wed', focus: 'Lower Body', session: 'Squats, lunges, hinges and single-leg work.', shot: 'w-wed' },
  { day: 'Thursday', short: 'Thu', focus: 'Engine / Metcon', session: 'Mixed-modal workouts against the clock.', shot: 'w-thu' },
  { day: 'Friday', short: 'Fri', focus: 'Upper Body', session: 'Pulls, presses and gymnastics strength.', shot: 'w-fri' },
  { day: 'Saturday', short: 'Sat', focus: 'Team Training', session: 'Partner and team workouts. Sleds, carries, noise.', shot: 'w-sat' },
  { day: 'Sunday', short: 'Sun', focus: 'Recovery', session: 'Mobility, easy movement and rest. Growth happens here.', shot: 'w-sun', rest: true },
];

export interface Plan {
  tier: TierId;
  name: string;
  line: string;
  benefits: ReadonlyArray<string>;
  cta: string;
  featured?: boolean;
}

export const plans: ReadonlyArray<Plan> = [
  {
    tier: 'entree',
    name: 'Essential',
    line: 'The floor, the iron and the classes. Train on your terms.',
    benefits: ['Open gym access', 'Group classes', 'Baseline assessment', 'Training facilities & recovery area'],
    cta: 'Enquire',
  },
  {
    tier: 'residence',
    name: 'Performance',
    line: 'Everything in Essential, plus a plan and coaches who follow it.',
    benefits: ['Everything in Essential', 'Coached strength sessions', 'Advanced assessment', 'Structured programming', 'Member events'],
    cta: 'Apply now',
    featured: true,
  },
  {
    tier: 'patron',
    name: 'Private / Elite',
    line: 'Your own coach, your own programme, priority everywhere.',
    benefits: ['Personal coaching', 'Custom programming', 'Priority booking', 'Exclusive events', 'Quarterly performance review'],
    cta: 'By application',
  },
];
