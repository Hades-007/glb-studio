// ============================================================================
// PAPERCRAFT A COLOR CON TEXTURAS DEL VISOR (V5)
// ============================================================================

import { pcBuild, pcCaptures } from './papercraft';
import type { BlueprintPrepared, PapercraftResult } from './types';

export interface PapercraftColorOptions {
  kmm: number;
  paper: [number, number];
  N: number;
  name: string;
  withTextures: boolean;
}

export interface PapercraftColorOutput {
  result: PapercraftResult;
  warning: string;
}

export function generatePapercraftColor(
  prepared: BlueprintPrepared,
  viewer: any,
  options: PapercraftColorOptions
): PapercraftColorOutput {
  let caps = null;
  let warning = '';

  if (options.withTextures) {
    try {
      caps = pcCaptures(prepared, viewer);
    } catch (e: unknown) {
      console.error(e);
      const msg = e instanceof Error ? e.message : String(e);
      warning = ' · no se pudieron capturar texturas (' + msg + ')';
    }
  }

  const result = pcBuild(
    prepared,
    {
      kmm: options.kmm,
      paper: options.paper,
      N: options.N,
      name: options.name,
    },
    caps
  );

  return { result, warning };
}
