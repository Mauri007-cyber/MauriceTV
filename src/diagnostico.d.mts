// Tipos del diagnóstico (el .mjs se prueba con `node --test`).

export type Resolucion = {
  ancho?: number
  alto?: number
  dpr?: number
  pantallaAncho?: number
  pantallaAlto?: number
}

export type KioscoEvento = {
  cuando?: number
  que?: string
  detalle?: string
}

export type DiagKiosco = {
  version?: string
  origen?: string
  portable?: boolean
  cdp?: boolean
  panel?: boolean
  app?: { abierta?: boolean; tipo?: string }
  ventana?: { left?: number; top?: number; width?: number; height?: number }
  resolucion?: Resolucion | null
  eventos?: KioscoEvento[]
}

export declare function textoResolucion(datos: Resolucion | null | undefined): string

export declare function textoEvento(evento: KioscoEvento | null | undefined, ahora?: number): string

export declare function textoDiagnostico(
  diag: DiagKiosco | null,
  opciones?: {
    ahora?: number
    commit?: string
    build?: string
    fps?: number
    lienzos?: boolean
    panel?: Resolucion | null
  },
): string
