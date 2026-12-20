/*
  Languages. Romanian is the site's first language and lives in index.html itself, so the page reads (and is
  indexed) in Romanian before any script runs. EN holds the English copy under the same data-i18n keys
  (data-i18n = the element's content, data-i18n-label = its aria-label). The brand name, pretty-car, and the
  car names stay as they are in both languages.

  TEXT holds the words main.js puts together at run time: the cycling verb in the hero, and the subject line and
  greeting that the contact buttons carry.
*/
export const EN = {
  title: 'pretty-car | exceptional cars, bought and sold',
  desc: 'pretty-car buys, sells and part-exchanges exceptional cars. Every car is inspected, documented and ready to drive. Viewings by appointment.',
  skip: 'Skip to the cars',
  brandLabel: 'pretty-car, back to the top',
  navMain: 'Main',
  showroom: 'Showroom',
  navSell: 'Sell your car',
  contact: 'Contact',
  modeLabel: 'Showroom lighting',
  night: 'Night',
  day: 'Day',
  langLabel: 'Language',
  book: 'Book a viewing',
  railLabel: 'Page sections',
  railSell: 'Sell',
  tagSub: 'Price on request',
  tagHint: 'Click to see the car',
  cueLabel: 'Go to the next section',
  cueMouse: 'Scroll',
  cueTouch: 'Swipe up',
  waMsg: 'Message us on WhatsApp',
  waShort: 'Message us on WhatsApp',

  heroH: 'Pretty cars,<br>properly traded.',
  lede0: 'We ',
  lede1: ' exceptional cars.',
  lede2: 'Every one inspected, documented and ready to drive.',
  seeCars: 'See the cars',
  valueCar: 'Value my car',
  hint: 'Point at a car to wake it up',

  count1: '1 of 3 in the showroom',
  count2: '2 of 3 in the showroom',
  count3: '3 of 3 in the showroom',
  engine: 'Engine',
  power: 'Power',
  price: 'Price',
  onRequest: 'On request',
  enquire: 'Enquire about this car',
  m4Blurb: 'The M coupé with a carbon bonnet and roof, M Performance aero and red-lit headlights, in Brooklyn grey metallic.',
  m4Engine: '3.0 L twin-turbo six',
  m4Power: '530 PS',
  m4Sprint: '3.5 s',
  targaBlurb: 'The 992 Targa, with its signature roll hoop and folding roof, in deep burgundy metallic.',
  targaEngine: '3.0 L flat-six turbo',
  targaPower: '450 PS',
  targaSprint: '3.6 s',
  urusBlurb: "Lamborghini's track-focused super-SUV, in Arancio orange with a carbon-fibre bonnet and black wheels.",
  urusEngine: '4.0 L twin-turbo V8',
  urusPower: '666 CV',
  urusSprint: '3.3 s',

  sellH: "Selling?<br>We'll buy it.",
  step1: 'Send us the car',
  step1d: 'A few photos, the mileage and the service history.',
  step2: 'Get a written offer',
  step2d: 'We inspect it and put a firm number in front of you.',
  step3: 'Take the money or trade up',
  step3d: 'Accept it outright, or put it towards one of ours.',

  contactH: 'Your next car<br>starts here.',
  contactBlurb: "Viewings are by appointment. Tell us the car you're after, or the one you're selling, and we'll come back to you.",
  about: 'About:',

  footLine: 'Exceptional cars, bought, sold and part-exchanged.',
  footNav: 'Footer',
  footNote: "Specifications are the manufacturers' figures; each car's listing has its own details. © 2026 pretty-car",
  credits: '3D models from Sketchfab, licensed <a href="https://creativecommons.org/licenses/by/4.0/" rel="license noopener" target="_blank">CC BY 4.0</a>, recoloured and optimised for this site: <a href="https://sketchfab.com/3d-models/bmw-m4-red-eyes-d736f41b4123453bae4df68b7b349087" target="_blank" rel="noopener">BMW M4 Red Eyes</a> by VTDAT23, <a href="https://sketchfab.com/3d-models/2021-porsche-911-targa-4s-616ebc4356c74a3b8554c396eb3bd34c" target="_blank" rel="noopener">2021 Porsche 911 Targa 4S</a> by DisneyCars, <a href="https://sketchfab.com/3d-models/2023-lamborghini-urus-performante-cfa6d080a50745a98774fbb582892766" target="_blank" rel="noopener">2023 Lamborghini Urus Performante</a> by Ddiaz Design.',
};

export const TEXT = {
  ro: {
    verbs: ['Cumpărăm', 'Vindem', 'Schimbăm', 'Găsim'],
    subject: 'Cerere de vizionare',
    sell: 'Vreau să-mi vând mașina',
    about: (car) => `Cerere pentru ${car}`,
    hello: (subject) => `Bună ziua! ${subject}.`,
  },
  en: {
    verbs: ['buy', 'sell', 'part-exchange', 'source'],
    subject: 'Viewing request',
    sell: 'Selling my car',
    about: (car) => `Enquiry about the ${car}`,
    hello: (subject) => `Hello pretty-car, ${subject.charAt(0).toLowerCase() + subject.slice(1)}.`,
  },
};
