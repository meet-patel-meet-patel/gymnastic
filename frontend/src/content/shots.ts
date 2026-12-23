/**
 * Club photography: free-licence Unsplash images (https://unsplash.com/license),
 * downloaded to public/photography as AVIF + WebP at 800 and 1600 px.
 * `source` is the Unsplash CDN id each file came from.
 */
export interface Shot {
  w: number;
  h: number;
  alt: string;
  source: string;
}

export const shots = {
  "cta": { w: 1600, h: 1067, alt: "Athlete standing over a loaded barbell in low light", source: "photo-1605296867724-fa87a8ef53fd" },
  "house": { w: 1600, h: 1067, alt: "Training floor lined with racks, benches and dumbbells", source: "photo-1689877020200-403d8542d95d" },
  "house-2": { w: 1600, h: 1067, alt: "Wide view of a strength gym floor", source: "photo-1728486145245-d4cb0c9c3470" },
  "j-assess": { w: 1600, h: 1067, alt: "Coach guiding a member through a movement assessment", source: "photo-1571019614242-c5c5dee9f50b" },
  "j-coached": { w: 1600, h: 900, alt: "Coach and member training side by side", source: "photo-1534258936925-c58bed479fcb" },
  "j-consult": { w: 1600, h: 900, alt: "Coach and new member talking through goals", source: "photo-1758875569399-99a7d80ace43" },
  "j-plan": { w: 1600, h: 900, alt: "Coach on the training floor, arms folded, ready to walk a member through their plan", source: "photo-1758875568932-0eefd3e60090" },
  "j-review": { w: 1600, h: 1067, alt: "Two athletes trading a fist bump after a session", source: "photo-1519311965067-36d3e5f33d39" },
  "m-assess": { w: 1600, h: 900, alt: "Coach reviewing a member’s baseline on a tablet", source: "photo-1758875570137-8691b7c55033" },
  "m-build": { w: 1600, h: 1242, alt: "Athlete pulling a heavy deadlift", source: "photo-1741478551868-a17b1644228d" },
  "m-coach": { w: 1600, h: 1067, alt: "Lifter grinding a heavy squat with a spotter close behind", source: "photo-1793393451554-c03dc2a01454" },
  "m-progress": { w: 1600, h: 1067, alt: "Athlete alone with the bar in a dark gym", source: "photo-1605296867304-46d5465a13f1" },
  "plates": { w: 1600, h: 1067, alt: "Barbell loaded with iron plates", source: "photo-1646492169621-d8da8016354a" },
  "svc-crossfit": { w: 1600, h: 934, alt: "Three athletes driving barbells overhead in a group class", source: "photo-1554284126-aa88f22d8b74" },
  "svc-events": { w: 1600, h: 2401, alt: "Members cheering a teammate through a competition lift", source: "photo-1768555053827-36ac788fc9c8" },
  "svc-personal": { w: 1600, h: 900, alt: "Coach watching a member lift with a barbell", source: "photo-1758875569256-f37c438cac65" },
  "svc-strength": { w: 1600, h: 1067, alt: "Lifter setting up a loaded barbell on a rubber floor", source: "photo-1517836357463-d25dfeac3438" },
  "w-fri": { w: 1600, h: 1067, alt: "Athlete gripping a pull-up bar", source: "photo-1605296867424-35fc25c9212a" },
  "w-mon": { w: 1600, h: 2000, alt: "Athlete with a barbell racked across his back", source: "photo-1770664612843-b44e26070024" },
  "w-sat": { w: 1600, h: 1067, alt: "Two athletes driving weighted sleds", source: "photo-1780398522435-1383c1a173b1" },
  "w-sun": { w: 1600, h: 1067, alt: "Athlete stretching on a mat", source: "photo-1776710669971-eebdde536700" },
  "w-thu": { w: 1600, h: 1027, alt: "Two athletes on box jumps", source: "photo-1536922246289-88c42f957773" },
  "w-tue": { w: 1600, h: 1067, alt: "Athlete pulling hard on a rowing machine", source: "photo-1519505907962-0a6cb0167c73" },
  "w-wed": { w: 1600, h: 900, alt: "Member squatting under the watch of a coach", source: "photo-1758875568582-ec8a4229c2b0" },
} as const satisfies Record<string, Shot>;

export type ShotId = keyof typeof shots;
