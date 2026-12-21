import { Body, Equator, Horizon, Illumination, Observer, SearchRiseSet } from 'astronomy-engine'

// Where a body really is: altitude and azimuth in degrees (azimuth 0 = north, 90 = east).
function place(body: Body, obs: Observer, when: Date) {
  const eq = Equator(body, when, obs, true, true)
  const hz = Horizon(when, obs, eq.ra, eq.dec, 'normal')
  return { alt: hz.altitude, az: hz.azimuth }
}

export function sunPosition(lat: number, lon: number, when: Date) {
  return place(Body.Sun, new Observer(lat, lon, 0), when)
}

// Moon position, how far it is from the Sun in the sky (0 new, 180 full) and the fraction lit.
export function moonInfo(lat: number, lon: number, when: Date) {
  const obs = new Observer(lat, lon, 0)
  const ill = Illumination(Body.Moon, when)
  return { ...place(Body.Moon, obs, when), elong: 180 - ill.phase_angle, lit: ill.phase_fraction }
}

export function moonSetTime(lat: number, lon: number, when: Date): Date | null {
  const t = SearchRiseSet(Body.Moon, new Observer(lat, lon, 0), -1, when, 1)
  return t ? t.date : null
}
