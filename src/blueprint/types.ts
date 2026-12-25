export type BlueprintFront = 'auto' | '+Z' | '-Z' | '+X' | '-X';
export type BlueprintUnit = 'm' | 'cm' | 'mm' | 'in';
export type BlueprintStyle = 'white' | 'blue';
export type BlueprintViewId = 'top' | 'left' | 'right' | 'front' | 'rear' | 'bottom';
export type BlueprintPaperSize = 'A4' | 'A3' | 'A2' | 'A1';

export interface BlueprintCategories {
  gen: boolean;
  wheel: boolean;
  lights: boolean;
  glass: boolean;
  mirror: boolean;
}

export interface BlueprintLayer {
  n: string;
  w: number;
  c: 'f' | 'd';
  segs: number[];
}

export interface BlueprintText {
  x: number;
  y: number;
  s: string;
  size: number;
  a: 'm' | 'e' | 's';
}

export interface BlueprintDrawing {
  pw: number;
  ph: number;
  N: number;
  style: BlueprintStyle;
  layers: BlueprintLayer[];
  texts: BlueprintText[];
}

export interface BlueprintPage {
  id: string;
  label: string;
  draw: BlueprintDrawing;
  svg: string;
}

export interface BlueprintRefMeasures {
  L: number;
  W?: number;
  H?: number;
  wb?: number;
  src: string;
}

export interface BlueprintComposeOptions {
  views: BlueprintViewId[];
  name: string;
  unit: BlueprintUnit;
  style: BlueprintStyle;
  N: number;
  angle: number;
  cats: BlueprintCategories;
  kmm: number;
  refTxt: string;
  paper?: [number, number];
}

export interface BlueprintObjResult {
  text: string;
  faces: number;
  verts: number;
}