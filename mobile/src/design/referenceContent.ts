export const articles = {
  Cover: {
    topic: 'Heat', title: 'Why a 31°C afternoon feels like 36°C', minutes: 6,
    body: ['The heat index combines air temperature and humidity to estimate how hot it feels in the shade.',
      'Use it to compare hours, look for a cooler time, and plan shade and water breaks. Direct sun and exertion can make conditions feel hotter.'],
    sources: [{ title: 'National Weather Service · Heat index', url: 'https://www.weather.gov/safety/heat-index' }],
  },
  'Article What PM2.5 actually measures': {
    topic: 'Air', title: 'What PM2.5 actually measures', minutes: 4,
    body: ['PM2.5 refers to fine airborne particles generally 2.5 micrometres or smaller. They can be inhaled deep into the lungs.',
      'Particles can come directly from sources such as fires and construction, or form in the atmosphere.'],
    sources: [
      { title: 'US EPA · Particulate Matter Basics', url: 'https://www.epa.gov/pm-pollution/particulate-matter-pm-basics' },
      { title: 'Open-Meteo · Air Quality API', url: 'https://open-meteo.com/en/docs/air-quality-api' },
      { title: 'WHO · Global Air Quality Guidelines', url: 'https://www.who.int/publications/i/item/9789240034228' },
    ],
  },
  'Article Shade, not sunscreen, for a lunch walk': {
    topic: 'Sun & UV', title: 'Sun protection for a lunch walk', minutes: 5,
    body: ['The UV index describes how strong ultraviolet radiation is at the surface. It is not the same as air temperature.',
      'Check the index before heading out and consider shade, covering clothing, and other sun protection when UV is elevated.'],
    sources: [{ title: 'WHO · The ultraviolet (UV) index', url: 'https://www.who.int/news-room/questions-and-answers/item/radiation-the-ultraviolet-(uv)-index' }],
  },
  'Article Reading a heat index without panic': {
    topic: 'Heat', title: 'Reading a heat index without panic', minutes: 7,
    body: ['A heat index helps compare how different hours may feel. It is an estimate for shade, not a measurement of personal exposure.',
      'Compare later hours, plan water and rest, and check official warnings before an outdoor activity.'],
    sources: [{ title: 'National Weather Service · Heat index', url: 'https://www.weather.gov/safety/heat-index' }],
  },
  'Article When rain changes your commute': {
    topic: 'Rain', title: 'When rain changes your commute', minutes: 3,
    body: ['Rain chance is a probability for a time and area, not a promise about the exact moment rain starts.',
      'Compare the hours you can travel and check BMKG for official warnings. A rain forecast does not assess traffic or road safety.'],
    sources: [{ title: 'BMKG · Prakiraan cuaca', url: 'https://www.bmkg.go.id/cuaca' }],
  },
};
