import { lazy, type ComponentType, type LazyExoticComponent } from 'react';

type Load = () => Promise<{ default: ComponentType }>;
export type Route = { path: string; title: string; description: string; load: Load; Page: LazyExoticComponent<ComponentType> };

const page = (path: string, title: string, description: string, load: Load): Route => ({ path, title, description, load, Page: lazy(load) });

/** Every page of the site: its address, its title in the browser tab, its description for search engines, and its code. */
export const routes: ReadonlyArray<Route> = [
  page('/', 'MEET. Strength, conditioning and recovery', 'MEET is a private performance club for strength, conditioning and recovery. Every session is coached and booked by appointment.', () => import('./pages/home/Home')),
  page('/club', 'The club | MEET', 'Walk through MEET: the strength floor, the conditioning lane, the recovery rooms, and the opening hours.', () => import('./pages/club/Club')),
  page('/training', 'Training | MEET', 'Strength, conditioning and recovery at MEET, and how a week fits together.', () => import('./pages/training/Training')),
  page('/training/strength', 'Strength training | MEET', 'Coached barbell training at MEET: your own platform, up to six people per coach, 60 minutes.', () => import('./pages/training/Strength')),
  page('/training/conditioning', 'Conditioning | MEET', 'Intervals, sleds, carries and rowing at MEET, paced to a target and retested every twelve weeks.', () => import('./pages/training/Conditioning')),
  page('/training/recovery', 'Recovery | MEET', 'Sauna, steam, cold plunge and a quiet room at MEET, booked like a training session.', () => import('./pages/training/Recovery')),
  page('/coaching', 'Coaching | MEET', 'One coach, twelve weeks, written down: how coaching works at MEET.', () => import('./pages/coaching/Coaching')),
  page('/membership', 'Membership | MEET', 'Club, Performance and Private: compare the three MEET memberships and see how joining works.', () => import('./pages/membership/Membership')),
  page('/contact', 'Contact | MEET', 'Address, opening hours and contact details for MEET.', () => import('./pages/contact/Contact')),
  page('/visit', 'Book a visit | MEET', 'Choose a day and see MEET for yourself. A visit takes about 45 minutes.', () => import('./pages/visit/Visit')),
  page('/apply', 'Apply for membership | MEET', 'Apply for a Club, Performance or Private membership at MEET.', () => import('./pages/apply/Apply')),
];
export const notFound = page('*', 'Page not found | MEET', 'This page does not exist.', () => import('./pages/notfound/NotFound'));

export const findRoute = (pathname: string): Route | undefined => routes.find((r) => r.path === (pathname.replace(/\/+$/, '') || '/')) ?? notFound;
