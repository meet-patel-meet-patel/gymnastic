export interface Room {
  id: number;
  name: string;
  tag: string;
  description: string;
  specs: ReadonlyArray<{ label: string; value: string }>;
}

export const rooms: ReadonlyArray<Room> = [
  {
    id: 1,
    name: 'Threshold',
    tag: 'Reception & library',
    description:
      'A quiet room before the work begins. A reading wall of training literature, a desk that knows your name, and lockers sized for a full kit.',
    specs: [
      { label: 'Lockers', value: '240 full-height' },
      { label: 'Library', value: 'Reference wall, open to members' },
      { label: 'Arrival', value: 'No turnstiles, no queues' },
    ],
  },
  {
    id: 2,
    name: 'Hall of Iron',
    tag: 'Strength floor',
    description:
      'The heart of the house. Eight lifting platforms under a single run of north light, dumbbells to 60 kg and racks that never need to be shared.',
    specs: [
      { label: 'Platforms', value: 'Eight, timber-set' },
      { label: 'Iron', value: 'Calibrated plates, 0.5 – 25 kg' },
      { label: 'Dumbbells', value: '2.5 – 60 kg, in pairs' },
    ],
  },
  {
    id: 3,
    name: 'Atelier',
    tag: 'Private coaching rooms',
    description:
      'Three closed rooms for one-to-one work: assessment, technique and return from injury. Acoustically separate, equipped to the same standard as the Hall.',
    specs: [
      { label: 'Rooms', value: 'Three, individually booked' },
      { label: 'Use', value: 'Assessment, 1:1 coaching' },
      { label: 'Privacy', value: 'Fully enclosed' },
    ],
  },
  {
    id: 4,
    name: 'Cursus Lane',
    tag: 'Conditioning',
    description:
      'Thirty metres of dense turf and polished concrete, marked every five. Built for sleds, carries and sprints — with room to run them properly.',
    specs: [
      { label: 'Length', value: '30 metres, marked in fives' },
      { label: 'Surface', value: 'Turf, sealed concrete' },
      { label: 'Rowers', value: 'Six, in-line' },
    ],
  },
  {
    id: 5,
    name: 'Refectory',
    tag: 'Kitchen & lounge',
    description:
      'A long counter, a short menu and enough tables that no one eats alone unless they choose to. Meals planned around training, not around trends.',
    specs: [
      { label: 'Service', value: 'Open to all members' },
      { label: 'Menu', value: 'Short, seasonal, protein-forward' },
      { label: 'Seating', value: 'Communal and private' },
    ],
  },
  {
    id: 6,
    name: 'Sanctum',
    tag: 'Mobility & breath studio',
    description:
      'A round, sprung-floor studio with rings hung from the ceiling. Light is low, sound is soft, and the room is kept for Anima and nothing else.',
    specs: [
      { label: 'Floor', value: 'Sprung timber, circular inlay' },
      { label: 'Rigging', value: 'Gymnastic rings, ceiling-hung' },
      { label: 'Capacity', value: 'Twelve at a time' },
    ],
  },
  {
    id: 7,
    name: 'Quies',
    tag: 'Thermal suite',
    description:
      'Dry heat, steam and a cold plunge, laid out as a sequence rather than a menu. Open to every member, bookable for the hosted ritual.',
    specs: [
      { label: 'Rooms', value: 'Sauna, steam, cold plunge' },
      { label: 'Plunge', value: '3 °C, circular, stone-lined' },
      { label: 'Hosted', value: 'Evening ritual, by booking' },
    ],
  },
];
