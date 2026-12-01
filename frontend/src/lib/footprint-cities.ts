export type FootprintCity = [
  name: string,
  englishName: string,
  latitude: number,
  longitude: number,
  population: number,
  rank: number,
]
let cached: Promise<FootprintCity[]> | undefined
export function loadFootprintCities(): Promise<FootprintCity[]> {
  if (!cached)
    cached = fetch('/maps/footprint-cities.json', { credentials: 'same-origin' })
      .then(async (response) => {
        if (!response.ok) throw new Error('city data unavailable')
        return (await response.json()) as FootprintCity[]
      })
      .catch((error) => {
        cached = undefined
        throw error
      })
  return cached
}
