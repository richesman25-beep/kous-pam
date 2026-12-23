export type Coordinates = [longitude: number, latitude: number];
export const haitiBounds: [number, number, number, number];
export function point(value: unknown): value is Coordinates;
export function inHaiti(value: unknown): value is Coordinates;
export function withinRoadArea(value: unknown): value is Coordinates;
export function proximity(a: Coordinates, b: Coordinates): number;
