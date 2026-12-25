export type HingeAnchor = 'min' | 'center' | 'max';
export type HingeAxis = 'x' | 'y' | 'z';

export interface PartConfig {
  id: string;
  label: string;
  meshes: number[];
  hx: HingeAnchor;
  hy: HingeAnchor;
  hz: HingeAnchor;
  axis: HingeAxis;
  angle: number;
  tilt?: number;
}

export interface ViewerConfig {
  title: string;
  theme: 'light' | 'dark';
  auto: boolean;
  credit: string;
  animAutoplay?: boolean;
  parts: PartConfig[];
  paint: {
    materials: string[];
  };
}

export interface ViewerApi {
  clips: string[];
  animIdx: number;
  onChange: (() => void) | null;
  hasPart: (id: string) => boolean;
  isOpen: (id: string) => boolean;
  anyOpen: () => boolean;
  toggle: (id: string) => void;
  toggleAll: () => void;
  setDark: (dark: boolean) => void;
  isDark: () => boolean;
  setAuto: (auto: boolean) => void;
  goView: (index: number) => void;
  zoom: (factor: number) => void;
  playAnim: (index: number) => void;
  setPaint: (hex: string | null) => void;
}