import { View } from 'react-native';
import Svg, { Rect } from 'react-native-svg';

import { colors } from '@/theme/tokens';

export type BondMarkProps = {
  /** At least 20 tall (DESIGN.md, Logo). */
  size?: number;
  /** On blue the lower blocks turn white; the top block stays orange. */
  onBlue?: boolean;
};

/**
 * The Bond mark, drawn from DESIGN.md's geometry on a 120 grid: lower blocks 48×28 with 6 corners
 * at (10,62) and (62,62), the orange top block at (36,30), every gap 4. It always stands beside the
 * app's name, so screen readers skip it.
 */
export function BondMark({ size = 72, onBlue = false }: BondMarkProps) {
  const lower = onBlue ? colors.white : colors.blue;
  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" aria-hidden>
      <Svg width={size} height={size} viewBox="0 0 120 120">
        <Rect x={10} y={62} width={48} height={28} rx={6} fill={lower} />
        <Rect x={62} y={62} width={48} height={28} rx={6} fill={lower} />
        <Rect x={36} y={30} width={48} height={28} rx={6} fill={colors.orange} />
      </Svg>
    </View>
  );
}
