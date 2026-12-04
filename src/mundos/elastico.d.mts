export declare const TOPE: number
export declare const FLUIDEZ: number
export declare const TOPE_COLA: number
export declare function origenDe(x: number, y: number): string
export declare function estirar(exceso: number, tope?: number): number
export declare function repartir(
  dx: number,
  dy: number,
  resto?: number,
): { trozos: { x: number; y: number }[]; resto: number }
export declare function acortar(cola: { x: number; y: number }[], tope?: number): { x: number; y: number }[]
export declare function atarElastico(
  elemento: HTMLElement,
  opciones?: { activo?: boolean },
): () => void
