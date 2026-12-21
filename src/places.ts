// Saved places. Only these are ever stored or sent to a server; phone location stays in the browser.
export type Place = { id: string; name: string; lat: number; lon: number; bortle: number }

export const PLACES: Place[] = [
  { id: 'gympie', name: 'Gympie', lat: -26.19, lon: 152.67, bortle: 3 },
  { id: 'cashmere', name: 'Cashmere', lat: -27.29, lon: 152.9, bortle: 5 },
]
