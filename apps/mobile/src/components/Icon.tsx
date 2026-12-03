// One file per icon, so the app carries only the icons it uses, not all 1,500.
import { ArrowClockwiseIcon } from 'phosphor-react-native/src/icons/ArrowClockwise';
import { ArrowRightIcon } from 'phosphor-react-native/src/icons/ArrowRight';
import { BellIcon } from 'phosphor-react-native/src/icons/Bell';
import { BriefcaseIcon } from 'phosphor-react-native/src/icons/Briefcase';
import { BuildingsIcon } from 'phosphor-react-native/src/icons/Buildings';
import { CalendarBlankIcon } from 'phosphor-react-native/src/icons/CalendarBlank';
import { CameraIcon } from 'phosphor-react-native/src/icons/Camera';
import { CaretLeftIcon } from 'phosphor-react-native/src/icons/CaretLeft';
import { CaretRightIcon } from 'phosphor-react-native/src/icons/CaretRight';
import { ChatsCircleIcon } from 'phosphor-react-native/src/icons/ChatsCircle';
import { CheckCircleIcon } from 'phosphor-react-native/src/icons/CheckCircle';
import { CheckSquareIcon } from 'phosphor-react-native/src/icons/CheckSquare';
import { CircleIcon } from 'phosphor-react-native/src/icons/Circle';
import { CoinsIcon } from 'phosphor-react-native/src/icons/Coins';
import { EyeIcon } from 'phosphor-react-native/src/icons/Eye';
import { EyeSlashIcon } from 'phosphor-react-native/src/icons/EyeSlash';
import { HardHatIcon } from 'phosphor-react-native/src/icons/HardHat';
import { HourglassMediumIcon } from 'phosphor-react-native/src/icons/HourglassMedium';
import { HouseIcon } from 'phosphor-react-native/src/icons/House';
import { ImageIcon } from 'phosphor-react-native/src/icons/Image';
import { InfoIcon } from 'phosphor-react-native/src/icons/Info';
import { MapPinIcon } from 'phosphor-react-native/src/icons/MapPin';
import { MinusIcon } from 'phosphor-react-native/src/icons/Minus';
import { PlusIcon } from 'phosphor-react-native/src/icons/Plus';
import { SealCheckIcon } from 'phosphor-react-native/src/icons/SealCheck';
import { SquareIcon } from 'phosphor-react-native/src/icons/Square';
import { UserCircleIcon } from 'phosphor-react-native/src/icons/UserCircle';
import { UsersIcon } from 'phosphor-react-native/src/icons/Users';
import { WalletIcon } from 'phosphor-react-native/src/icons/Wallet';
import { WarningCircleIcon } from 'phosphor-react-native/src/icons/WarningCircle';
import { WifiSlashIcon } from 'phosphor-react-native/src/icons/WifiSlash';
import { XCircleIcon } from 'phosphor-react-native/src/icons/XCircle';
import { View } from 'react-native';

import { colors } from '@/theme/tokens';

import type { ColorToken } from './Text';

// DESIGN.md, Iconography: Phosphor Duotone only, in one weight. Each icon the app uses is named
// here once, so no screen can reach for another family or weight.
const icons = {
  'arrow-clockwise': ArrowClockwiseIcon,
  'arrow-right': ArrowRightIcon,
  bell: BellIcon,
  briefcase: BriefcaseIcon,
  buildings: BuildingsIcon,
  calendar: CalendarBlankIcon,
  camera: CameraIcon,
  'caret-left': CaretLeftIcon,
  'caret-right': CaretRightIcon,
  chats: ChatsCircleIcon,
  'check-circle': CheckCircleIcon,
  'check-square': CheckSquareIcon,
  circle: CircleIcon,
  coins: CoinsIcon,
  eye: EyeIcon,
  'eye-slash': EyeSlashIcon,
  'hard-hat': HardHatIcon,
  hourglass: HourglassMediumIcon,
  house: HouseIcon,
  image: ImageIcon,
  info: InfoIcon,
  'map-pin': MapPinIcon,
  minus: MinusIcon,
  plus: PlusIcon,
  'seal-check': SealCheckIcon,
  square: SquareIcon,
  'user-circle': UserCircleIcon,
  users: UsersIcon,
  wallet: WalletIcon,
  'warning-circle': WarningCircleIcon,
  'wifi-slash': WifiSlashIcon,
  'x-circle': XCircleIcon,
} as const;

export type IconName = keyof typeof icons;

export type IconProps = {
  name: IconName;
  /** 24 on its own, 26 in tabs, 18 inside a chip. */
  size?: 18 | 24 | 26;
  /**
   * `light`: an ink line over a blue-100 fill, for light surfaces. `on-blue`: white over blue-900.
   * A colour token draws line and fill in that one colour, as chips and buttons need.
   */
  tone?: 'light' | 'on-blue' | ColorToken;
};

/** An icon never stands alone: it sits beside the word for what it does or shows, so screen readers skip it. */
export function Icon({ name, size = 24, tone = 'light' }: IconProps) {
  const Drawing = icons[name];
  const paint =
    tone === 'light'
      ? { color: colors.ink, duotoneColor: colors['blue-100'], duotoneOpacity: 1 }
      : tone === 'on-blue'
        ? { color: colors.white, duotoneColor: colors['blue-900'], duotoneOpacity: 1 }
        : { color: colors[tone] };
  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" aria-hidden>
      <Drawing size={size} weight="duotone" {...paint} />
    </View>
  );
}
