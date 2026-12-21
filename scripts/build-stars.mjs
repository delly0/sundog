// Slims the d3-celestial data (BSD 3-Clause, (c) Olaf Frohn) into public/stars.json.
import { writeFileSync } from 'node:fs'
const get = async (f) => (await (await fetch(`https://raw.githubusercontent.com/ofrohn/d3-celestial/master/data/${f}`)).json()).features
const r = (c) => c.map((n) => Math.round(n * 100) / 100)
const stars = (await get('stars.6.json')).map((s) => [...r(s.geometry.coordinates), s.properties.mag])
const lines = (await get('constellations.lines.json')).flatMap((c) => c.geometry.coordinates.map((l) => l.map(r)))
const names = (await get('constellations.json')).map((c) => [c.properties.name, ...r(c.geometry.coordinates)])
writeFileSync('public/stars.json', JSON.stringify({ stars, lines, names }))
