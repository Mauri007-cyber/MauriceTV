export declare const VENTANA_MS: number
export declare const FPS_MINIMO: number
export declare const VENTANAS_MALAS: number
export declare const VENTANAS_BUENAS: number
export declare const ESPERA_MS: number
export declare function crearVigilanteFps(
  minimo?: number,
  ventanas?: number,
  alMedir?: ((fps: number) => void) | null,
): (ahora: number) => 'justa' | 'bien' | null
export declare function crearMedidorFps(
  minimo?: number,
  ventanas?: number,
): (ahora: number) => boolean
