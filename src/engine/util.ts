export const clamp = (v: number, a: number, b: number): number => (v < a ? a : v > b ? b : v)

export const signed = (v: number, d = 0): string => (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v).toFixed(d)
