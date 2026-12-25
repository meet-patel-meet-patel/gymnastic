/**
 * The rooms of the club. Each one is a single photograph, measured once: where its
 * lines meet, where the floor and the ceiling touch the end wall, and which part of the
 * end wall glows. From that the stage rebuilds the room, so the camera can walk into it.
 * All numbers are points of a 1536 x 864 picture; `eye` and `wall` are metres.
 */
export type RoomId = 'door' | 'hall' | 'track' | 'spa' | 'lounge' | 'private';
export type Light = readonly [number, number, number];
export type Room = {
  vp: readonly [number, number];
  lens: number;
  eye: number;
  wall: number;
  floorAt: number;
  ceilingAt: number;
  gate: readonly [x0: number, x1: number, y0: number, y1: number];
  /** The double doors in the gate: their outer edges, what they are made of, the width of their steel frame in metres, and
   *  the handles, as shares of a leaf: from the hinge to the free edge, and from the floor up. */
  doors?: { x: readonly [left: number, right: number]; of: 'stone' | 'glass'; frame: number; handle: readonly [u0: number, u1: number, v0: number, v1: number] };
  light: Light;
  water: number;
  mirror: number;
  /** Turn the lamps down so that lit letters stand out. */
  dim?: number;
};
export const PICTURE = { w: 1536, h: 864 } as const;
/** On upright screens only the middle of a photograph is ever seen, so only that part is loaded. */
export const TALL = { x: 488, w: 560 } as const;

export const LIGHT = {
  honey: [1, 0.62, 0.24],
  ember: [1, 0.17, 0.07],
  ice: [0.17, 0.47, 1],
  ivory: [1, 0.75, 0.43],
} as const satisfies Record<string, Light>;

export const ROOMS: Readonly<Record<RoomId, Room>> = {
  door: { vp: [768, 545], lens: 1100, eye: 0.87, wall: 60, floorAt: 600, ceilingAt: -4000, gate: [608, 926, 40, 597], light: LIGHT.honey, water: 0, mirror: 1 },
  hall: { vp: [768, 452], lens: 1100, eye: 1.6, wall: 3.3, floorAt: 508, ceilingAt: 305, gate: [739, 797, 306, 508], doors: { x: [739, 796.4], of: 'stone', frame: 0.035, handle: [0.8, 0.855, 0.3, 0.56] }, light: LIGHT.honey, water: 0, mirror: 0.55 },
  track: { vp: [758, 435], lens: 1100, eye: 1.6, wall: 3.76, floorAt: 473, ceilingAt: 300, gate: [724, 794, 302, 472], doors: { x: [724, 794], of: 'stone', frame: 0.045, handle: [0.855, 0.895, 0.29, 0.53] }, light: LIGHT.ember, water: 0, mirror: 0.35 },
  spa: { vp: [768, 420], lens: 1100, eye: 1.6, wall: 6.5, floorAt: 475, ceilingAt: 173, gate: [612, 925, 205, 475], doors: { x: [702.6, 835.4], of: 'glass', frame: 0.05, handle: [0.865, 0.922, 0.215, 0.588] }, light: LIGHT.ice, water: 1, mirror: 0.7 },
  lounge: { vp: [768, 410], lens: 1100, eye: 1.6, wall: 3.2, floorAt: 500, ceilingAt: 288, gate: [588, 948, 406, 497], light: LIGHT.ivory, water: 0, mirror: 0.5 },
  private: { vp: [768, 437], lens: 1100, eye: 1.6, wall: 4.7, floorAt: 578, ceilingAt: 152, gate: [600, 900, 200, 578], light: LIGHT.honey, water: 0, mirror: 0.6, dim: 0.5 },
};

const metres = (r: Room, points: number) => (points * depthOf(r)) / r.lens;
/** How far away the end wall is. */
export const depthOf = (r: Room) => (r.lens * r.eye) / (r.floorAt - r.vp[1]);
export const box = (r: Room) => ({
  a: [r.vp[0], r.vp[1], r.lens, r.eye] as const,
  b: [metres(r, r.vp[1] - r.ceilingAt), r.wall, depthOf(r)] as const,
  c: [metres(r, r.gate[0] - r.vp[0]), metres(r, r.gate[1] - r.vp[0]), -metres(r, r.gate[3] - r.vp[1]), metres(r, r.vp[1] - r.gate[2])] as const,
});
/** The doors of a room for the shader: outer edges in metres, 1 stone or 2 glass, the width of the frame; and the handles. */
export const doorsOf = (r: Room) => ({
  leaf: r.doors ? ([metres(r, r.doors.x[0] - r.vp[0]), metres(r, r.doors.x[1] - r.vp[0]), r.doors.of === 'glass' ? 2 : 1, r.doors.frame] as const) : ([0, 0, 0, 0] as const),
  handle: r.doors?.handle ?? ([0, 0, 0, 0] as const),
});
