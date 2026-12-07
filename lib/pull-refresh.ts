export const PULL_THRESHOLD = 72;
export function pullDistance(dx:number,dy:number):number {
 if (dy <= 0 || Math.abs(dx) > dy * .7) return 0;
 return Math.min(108, dy * .55);
}
export function shouldRefresh(distance:number):boolean { return distance >= PULL_THRESHOLD; }
