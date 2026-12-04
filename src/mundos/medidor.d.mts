export declare const VENTANA_MS: number
export declare const FPS_MINIMO: number
export declare function crearMedidorFps(
  minimo?: number,
  ventanas?: number,
): (ahora: number) => boolean
