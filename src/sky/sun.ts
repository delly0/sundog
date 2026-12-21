import { Body, Equator, Horizon, Observer } from 'astronomy-engine'

// Where the Sun really is: altitude and azimuth in degrees (azimuth 0 = north, 90 = east).
export function sunPosition(lat: number, lon: number, when: Date) {
  const obs = new Observer(lat, lon, 0)
  const eq = Equator(Body.Sun, when, obs, true, true)
  const hz = Horizon(when, obs, eq.ra, eq.dec, 'normal')
  return { alt: hz.altitude, az: hz.azimuth }
}
