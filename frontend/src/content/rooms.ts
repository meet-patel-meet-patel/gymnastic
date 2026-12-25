/** SAMPLE. The rooms of the club in the order you walk through them, as the club page tells them. */
export const clubRooms: ReadonlyArray<{ /** Picture in public, without its ending. */ picture: string; name: string; text: string; to?: string; link?: string; lit: string }> = [
  { picture: 'stage/hall-wide', name: 'Strength hall', text: 'Racks, platforms and calibrated plates. A platform is booked by one person and stays theirs for the whole session.', to: '/training/strength', link: 'Strength training', lit: 'var(--honey)' },
  { picture: 'stage/track-wide', name: 'Conditioning track', text: 'Turf for sleds and carries, with rowers and bikes along the side. You work to your own target.', to: '/training/conditioning', link: 'Conditioning', lit: 'var(--ember)' },
  { picture: 'stage/spa-wide', name: 'Recovery pools', text: 'A sauna, a steam room, a cold plunge and a quiet room to lie down in. For every member, booked like a training session.', to: '/training/recovery', link: 'Recovery', lit: 'var(--ice)' },
  { picture: 'stage/private-wide', name: 'Private room', text: 'One rack, one coach, one athlete. Where assessments happen, and where Private members train.', to: '/coaching', link: 'How coaching works', lit: 'var(--honey)' },
  { picture: 'stage/lounge-wide', name: 'Lounge', text: 'Coffee, water and a long bar. Your coach goes through your numbers with you here.', to: '/membership', link: 'Memberships', lit: 'var(--honey)' },
  { picture: 'photos/lockers-1600', name: 'Changing rooms', text: 'A locker of your own while you train, towels, and showers that stay hot.', lit: 'var(--honey)' },
];
