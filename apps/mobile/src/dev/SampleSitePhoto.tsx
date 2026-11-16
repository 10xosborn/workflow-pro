import Svg, { Line, Rect } from 'react-native-svg';

// A stand-in for a site photo, for the dev-only state pages only: the web build has no real
// photos. It draws blockwork from the same angle, with more courses on later days, so the
// same-angle series reads the way real photos will. The colours are the picture's, not the app's.
const sky = '#CDD8DF';
const bush = '#8FA38F';
const ground = '#9C8B78';
const footing = '#8E8E88';
const block = '#CBC6BA';
const mortar = '#A39E92';
const steel = '#5B4636';

export type SampleSpot = 'front' | 'back' | 'columns' | 'side';

const layouts: Record<SampleSpot, { x: number; width: number; blockW: number; courseH: number; gapAt?: [number, number]; steelEvery?: number }> = {
  front: { x: 30, width: 340, blockW: 36, courseH: 14, gapAt: [182, 218] },
  back: { x: 40, width: 320, blockW: 36, courseH: 14 },
  columns: { x: 20, width: 360, blockW: 36, courseH: 14, steelEvery: 90 },
  side: { x: 90, width: 220, blockW: 26, courseH: 10 },
};

export function SampleSitePhoto({ spot, courses }: { spot: SampleSpot; courses: number }) {
  const { x, width, blockW, courseH, gapAt, steelEvery } = layouts[spot];
  const base = 236;
  const blocks = [];
  for (let course = 0; course < courses; course += 1) {
    const y = base - (course + 1) * courseH;
    const offset = course % 2 === 0 ? 0 : -blockW / 2;
    for (let left = x + offset; left < x + width; left += blockW) {
      const from = Math.max(left, x);
      const to = Math.min(left + blockW, x + width);
      // The doorway in the front wall stays open.
      if (gapAt && to > gapAt[0] && from < gapAt[1]) continue;
      blocks.push(<Rect key={`${course}-${left}`} x={from + 1} y={y + 1} width={to - from - 2} height={courseH - 2} fill={block} />);
    }
  }
  const top = base - courses * courseH;
  // Mortar shows between the blocks, but not across the doorway.
  const wallSpans: [number, number][] = gapAt ? [[x, gapAt[0]], [gapAt[1], x + width]] : [[x, x + width]];
  const mortarFill =
    courses > 0 ? wallSpans.map(([from, to]) => <Rect key={from} x={from} y={top} width={to - from} height={base - top} fill={mortar} />) : null;
  const bars = steelEvery
    ? Array.from({ length: Math.floor(width / steelEvery) + 1 }, (_, index) => x + 10 + index * steelEvery).map((barX) => (
        <Line key={barX} x1={barX} y1={top} x2={barX} y2={top - 44} stroke={steel} strokeWidth={3} />
      ))
    : null;

  return (
    <Svg width="100%" height="100%" viewBox="0 0 400 300" preserveAspectRatio="xMidYMid slice">
      <Rect x={0} y={0} width={400} height={300} fill={sky} />
      <Rect x={0} y={150} width={400} height={24} fill={bush} />
      <Rect x={0} y={170} width={400} height={130} fill={ground} />
      <Rect x={x - 6} y={base} width={width + 12} height={10} fill={footing} />
      {mortarFill}
      {blocks}
      {bars}
    </Svg>
  );
}
