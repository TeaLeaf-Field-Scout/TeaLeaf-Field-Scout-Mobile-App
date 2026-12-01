import React from 'react';
// Per-icon imports keep the bundle to the icons we use (the package barrel
// would pull in all ~4,700 Lucide icons).
import ArrowRight from 'lucide-react-native/icons/arrow-right';
import Bell from 'lucide-react-native/icons/bell';
import Camera from 'lucide-react-native/icons/camera';
import Check from 'lucide-react-native/icons/check';
import ChevronDown from 'lucide-react-native/icons/chevron-down';
import ChevronLeft from 'lucide-react-native/icons/chevron-left';
import ChevronRight from 'lucide-react-native/icons/chevron-right';
import ChartColumn from 'lucide-react-native/icons/chart-column';
import CircleExclamationPoint from 'lucide-react-native/icons/circle-exclamation-point';
import CircleCheckBig from 'lucide-react-native/icons/circle-check-big';
import CircleQuestionMark from 'lucide-react-native/icons/circle-question-mark';
import ClipboardList from 'lucide-react-native/icons/clipboard-list';
import Clock from 'lucide-react-native/icons/clock';
import CloudUpload from 'lucide-react-native/icons/cloud-upload';
import Ellipsis from 'lucide-react-native/icons/ellipsis';
import Eye from 'lucide-react-native/icons/eye';
import EyeOff from 'lucide-react-native/icons/eye-off';
import FileText from 'lucide-react-native/icons/file-text';
import Globe from 'lucide-react-native/icons/globe';
import HardDrive from 'lucide-react-native/icons/hard-drive';
import Heart from 'lucide-react-native/icons/heart';
import IdCard from 'lucide-react-native/icons/id-card';
import Leaf from 'lucide-react-native/icons/leaf';
import RotateCcwClock from 'lucide-react-native/icons/rotate-ccw-clock';
import House from 'lucide-react-native/icons/house';
import ImageIcon from 'lucide-react-native/icons/image';
import Inbox from 'lucide-react-native/icons/inbox';
import Info from 'lucide-react-native/icons/info';
import Languages from 'lucide-react-native/icons/languages';
import LoaderCircle from 'lucide-react-native/icons/loader-circle';
import LocateFixed from 'lucide-react-native/icons/locate-fixed';
import Lock from 'lucide-react-native/icons/lock';
import LogOut from 'lucide-react-native/icons/log-out';
import MapIcon from 'lucide-react-native/icons/map';
import MapPin from 'lucide-react-native/icons/map-pin';
import Mic from 'lucide-react-native/icons/mic';
import Pencil from 'lucide-react-native/icons/pencil';
import Plus from 'lucide-react-native/icons/plus';
import RefreshCw from 'lucide-react-native/icons/refresh-cw';
import RotateCcw from 'lucide-react-native/icons/rotate-ccw';
import Save from 'lucide-react-native/icons/save';
import Search from 'lucide-react-native/icons/search';
import Send from 'lucide-react-native/icons/send';
import ShieldCheck from 'lucide-react-native/icons/shield-check';
import ShieldExclamationPoint from 'lucide-react-native/icons/shield-exclamation-point';
import Sprout from 'lucide-react-native/icons/sprout';
import Trash from 'lucide-react-native/icons/trash';
import TriangleExclamationPoint from 'lucide-react-native/icons/triangle-exclamation-point';
import User from 'lucide-react-native/icons/user';
import Wifi from 'lucide-react-native/icons/wifi';
import WifiOff from 'lucide-react-native/icons/wifi-off';
import X from 'lucide-react-native/icons/x';
import type { LucideIcon } from 'lucide-react-native';
import { colors, iconSize, iconStrokeWidth } from '../../theme';
import type { IconSizeToken } from '../../theme';

/**
 * Icon registry: Figma icon name -> Lucide icon.
 *
 * Source: Figma "05 - Components: Screen Kit", frame `Icon` (23:180), which
 * holds 45 icon symbols (11 + 11 + 11 + 11 + 1). Figma names are kept as the
 * keys so design and code line up 1:1; each maps to the Lucide icon with the
 * same glyph. No icon is substituted with a different one.
 *
 * Name differences (Figma name -> Lucide 1.72.0 component):
 * - Renamed upstream, old names are aliases of the same glyph, and the
 *   canonical files are imported directly: home = House,
 *   alert-triangle = TriangleExclamationPoint, alert-circle =
 *   CircleExclamationPoint, shield-alert = ShieldExclamationPoint,
 *   history = RotateCcwClock, help-circle = CircleQuestionMark,
 *   upload-cloud = CloudUpload.
 * - Same name, different glyph in Lucide 1.x, verified against the Figma SVG
 *   paths: `check-circle` has its check extending past the circle's edge
 *   (CircleCheckBig, not CircleCheck), and `loader` is an open arc
 *   (LoaderCircle, not the spoked Loader).
 *
 * Verification level: the two glyph corrections above were checked against
 * Figma's SVG path data. The remaining icons were checked by visual
 * comparison with the Figma icon frame at 1x, not path by path. Figma's
 * paths come from an older Lucide revision, so small geometry refinements
 * between Lucide versions are possible.
 *
 * `source: 'approved-addition'` marks icons that are NOT in the Figma set
 * but were approved by the project owner.
 *
 * `usage` is indicative: taken from the screens where the icon was observed
 * in the Figma file (`observed`) or from its conventional meaning
 * (`indicative`). Figma itself documents no per-icon usage.
 */
interface IconEntry {
  component: LucideIcon;
  /** Lucide component name (PascalCase), for documentation and tests. */
  lucideName: string;
  source: 'figma' | 'approved-addition';
  usage: string;
  evidence: 'observed' | 'indicative';
}

const figma = (
  component: LucideIcon,
  lucideName: string,
  usage: string,
  evidence: IconEntry['evidence'] = 'observed',
): IconEntry => ({ component, lucideName, source: 'figma', usage, evidence });

/** An icon that is NOT in the Figma set but was approved by the project owner for a specific screen. */
const addition = (component: IconEntry['component'], lucideName: string, usage: string): IconEntry => ({
  component,
  lucideName,
  source: 'approved-addition',
  usage,
  evidence: 'indicative',
});

export const iconRegistry = {
  check: figma(Check, 'Check', 'Selected chip / selection indicator'),
  x: figma(X, 'X', 'Close / dismiss', 'indicative'),
  'chevron-left': figma(ChevronLeft, 'ChevronLeft', 'Back (app bar)'),
  'chevron-right': figma(ChevronRight, 'ChevronRight', 'Row navigation affordance'),
  'chevron-down': figma(ChevronDown, 'ChevronDown', 'Select / language dropdown'),
  plus: figma(Plus, 'Plus', 'New observation'),
  camera: figma(Camera, 'Camera', 'Capture / new observation button'),
  // Batch 5: checked against Figma 23:32 path by path. Same outline and centre ring; Figma was drawn from an older Lucide
  // revision, so the tip is sharper there than in Lucide 1.72.0 (under 0.5 dp; kept on purpose, no second icon source).
  'map-pin': figma(MapPin, 'MapPin', 'Location / place marker'),
  home: figma(House, 'House', 'Home navigation'),
  'file-text': figma(FileText, 'FileText', 'Draft status'),
  'refresh-cw': figma(RefreshCw, 'RefreshCw', 'Sync / retry'),
  'alert-triangle': figma(TriangleExclamationPoint, 'TriangleExclamationPoint', 'Warning / requested'),
  'alert-circle': figma(CircleExclamationPoint, 'CircleExclamationPoint', 'Error / failed'),
  info: figma(Info, 'Info', 'Information banner'),
  'check-circle': figma(CircleCheckBig, 'CircleCheckBig', 'Success / synced / completed'),
  'wifi-off': figma(WifiOff, 'WifiOff', 'Offline', 'indicative'),
  lock: figma(Lock, 'Lock', 'Held / locked session'),
  user: figma(User, 'User', 'Account / profile'),
  eye: figma(Eye, 'Eye', 'Show password'),
  'eye-off': figma(EyeOff, 'EyeOff', 'Hide password', 'indicative'),
  clock: figma(Clock, 'Clock', 'Pending / in progress'),
  'upload-cloud': figma(CloudUpload, 'CloudUpload', 'Uploading / resubmitted'),
  'shield-alert': figma(ShieldExclamationPoint, 'ShieldExclamationPoint', 'Protected / scope notice', 'indicative'),
  pencil: figma(Pencil, 'Pencil', 'Edit', 'indicative'),
  trash: figma(Trash, 'Trash', 'Delete', 'indicative'),
  'log-out': figma(LogOut, 'LogOut', 'Sign out'),
  loader: figma(LoaderCircle, 'LoaderCircle', 'Loading', 'indicative'),
  image: figma(ImageIcon, 'Image', 'Photo placeholder'),
  search: figma(Search, 'Search', 'Search', 'indicative'),
  // Batch 5: identical geometry to Figma 23:141 (four ticks, r=7 and r=3 circles); 20 dp in buttons (Figma Btn / Retry GPS).
  'locate-fixed': figma(LocateFixed, 'LocateFixed', 'Retry GPS / locate'),
  inbox: figma(Inbox, 'Inbox', 'Corrections / inbox'),
  'rotate-ccw': figma(RotateCcw, 'RotateCcw', 'Retake photo'),
  history: figma(RotateCcwClock, 'RotateCcwClock', 'History'),
  'hard-drive': figma(HardDrive, 'HardDrive', 'Device storage', 'indicative'),
  'help-circle': figma(CircleQuestionMark, 'CircleQuestionMark', 'Help', 'indicative'),
  send: figma(Send, 'Send', 'Submitted'),
  save: figma(Save, 'Save', 'Save draft', 'indicative'),
  map: figma(MapIcon, 'Map', 'Scope / map', 'observed'),
  sprout: figma(Sprout, 'Sprout', 'Brand / agriculture accent', 'indicative'),
  bell: figma(Bell, 'Bell', 'Notifications', 'indicative'),
  languages: figma(Languages, 'Languages', 'Translation', 'indicative'),
  wifi: figma(Wifi, 'Wifi', 'Online'),
  mic: figma(Mic, 'Mic', 'Voice input', 'indicative'),
  'clipboard-list': figma(ClipboardList, 'ClipboardList', 'Assigned task'),
  globe: figma(Globe, 'Globe', 'Language selector'),
  /** Not in the Figma icon set: approved addition for the More tab. */
  ellipsis: {
    component: Ellipsis,
    lucideName: 'Ellipsis',
    source: 'approved-addition',
    usage: 'More tab',
    evidence: 'indicative',
  },
  // Owner-approved Login restyle (2026-11-23, docs/DEVIATIONS.md): not in the Figma icon set.
  'id-card': addition(IdCard, 'IdCard', 'Login: Worker ID field'),
  'arrow-right': addition(ArrowRight, 'ArrowRight', 'Login: Log In button'),
  'shield-check': addition(ShieldCheck, 'ShieldCheck', 'Login: Secure Access strip'),
  leaf: addition(Leaf, 'Leaf', 'Login: Field Observations'),
  'chart-column': addition(ChartColumn, 'ChartColumn', 'Login: Expert Decisions'),
  heart: addition(Heart, 'Heart', 'Login: Healthier Tea Estates'),
} as const satisfies Record<string, IconEntry>;

export type IconName = keyof typeof iconRegistry;

export interface IconProps {
  name: IconName;
  /** Icon size token (16 / 20 / 24 / 32) or an exact dp value. Default: `lg` (24). */
  size?: IconSizeToken | number;
  /** Stroke colour; pass a semantic colour token value. Default: `text.primary`. */
  color?: string;
  /**
   * Accessibility label. Icons are decorative by default (hidden from
   * screen readers); put the label on the control instead, and only set this
   * for an icon that stands alone and carries meaning.
   */
  accessibilityLabel?: string;
  testID?: string;
}

/**
 * Lucide icon with the project's defaults: 2 dp stroke, token sizes,
 * semantic colour.
 */
export function Icon({
  name,
  size = 'lg',
  color = colors.text.primary,
  accessibilityLabel,
  testID,
}: IconProps) {
  const entry = (iconRegistry as Record<string, IconEntry>)[name];
  if (!entry) {
    // Unreachable for type-checked callers; guards untyped or stale names.
    if (__DEV__) {
      console.warn(`Icon: unknown icon name "${String(name)}"`);
    }
    return null;
  }

  const Glyph = entry.component;
  const dp = typeof size === 'number' ? size : iconSize[size];
  const accessibility = accessibilityLabel
    ? { accessible: true, accessibilityRole: 'image' as const, accessibilityLabel }
    : {
        accessible: false,
        accessibilityElementsHidden: true,
        importantForAccessibility: 'no-hide-descendants' as const,
      };

  return (
    <Glyph
      size={dp}
      color={color}
      strokeWidth={iconStrokeWidth}
      testID={testID}
      {...accessibility}
    />
  );
}
