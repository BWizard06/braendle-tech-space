// Site content in German (default) and English: projects, tools, form, footer and other pages.
// The home page chapter texts are in story.ts.

export type Lang = 'de' | 'en';
export type L = Record<Lang, string>;
export const t = (l: L, lang: Lang) => l[lang];

export const site = {
  name: 'Ben Brändle',
  url: 'https://braendle.tech',
  role: { de: 'Fullstack-Entwickler in Zürich', en: 'Fullstack developer in Zurich' } as L,
  lead: {
    de: 'Ich baue Websites und Web-Apps, vom Frontend bis zum Server.',
    en: 'I build websites and web apps, from the frontend to the server.',
  } as L,
  description: {
    de: 'Ben Brändle baut Websites und Web-Apps vom Frontend bis zum Server. Fullstack-Entwickler in Zürich, KI-first, offen für Projekte.',
    en: 'Ben Brändle builds websites and web apps from the frontend to the server. Fullstack developer in Zurich, AI-first, open for projects.',
  } as L,
  linkedin: 'https://www.linkedin.com/in/ben-br%C3%A4ndle-55a4a42a0/',
  github: 'https://github.com/BWizard06',
  cv: { de: '/cv-ben-braendle.pdf', en: '/cv-ben-braendle-en.pdf' } as L,
  socials: [
    { label: 'LinkedIn', href: 'https://www.linkedin.com/in/ben-br%C3%A4ndle-55a4a42a0/' },
    { label: 'GitHub', href: 'https://github.com/BWizard06' },
  ],
};

/** Section anchors. URLs and anchors are English in both languages; German pages have no prefix. */
export const anchors = {
  hallo: 'start', kopf: 'about', antrieb: 'interests', werkzeug: 'tech', projekte: 'projects', weg: 'background', kontakt: 'contact',
} as const;
export const paths = {
  home: (l: Lang) => (l === 'de' ? '/' : '/en/'),
  overview: (l: Lang) => (l === 'de' ? '/overview/' : '/en/overview/'),
  contact: (l: Lang) => `${l === 'de' ? '/' : '/en/'}#${anchors.kontakt}`,
  projects: (l: Lang) => `${l === 'de' ? '/' : '/en/'}#${anchors.projekte}`,
  project: (l: Lang, slug: string) => (l === 'de' ? `/projects/${slug}/` : `/en/projects/${slug}/`),
};

export const ui = {
  /** Start screen on the first visit. */
  gate: {
    start: { de: 'Starten', en: 'Start' },
    hint: { de: 'Enter drücken oder klicken', en: 'Press Enter or click' },
    soundOn: { de: 'Mit Ton', en: 'With sound' },
    soundOff: { de: 'Ohne Ton', en: 'Without sound' },
    note: { de: 'Mit Ton ist es schöner.', en: 'It is better with sound.' },
  },
  skip: { de: 'Zum Inhalt', en: 'Skip to content' },
  overview: { de: 'Kurzfassung', en: 'Summary' },
  contact: { de: 'Kontakt', en: 'Contact' },
  otherLang: { de: 'English', en: 'Deutsch' },
  otherLangShort: { de: 'EN', en: 'DE' },
  chapters: { de: 'Kapitel', en: 'Chapters' },
  scroll: { de: 'Scrollen', en: 'Scroll' },
  open: { de: 'Projekt ansehen', en: 'View project' },
  visit: { de: 'Live ansehen', en: 'See it live' },
  code: { de: 'Code', en: 'Code' },
  soon: { de: 'Noch nicht öffentlich', en: 'Not public yet' },
  here: { de: 'Du bist gerade hier', en: 'You are on it right now' },
  /** Time-of-day greeting, chosen on the client. */
  greet: {
    morning: { de: 'Guten Morgen, ich bin', en: 'Good morning, I am' },
    evening: { de: 'Guten Abend, ich bin', en: 'Good evening, I am' },
  },
  of: { de: 'von', en: 'of' },
  dossier: {
    start: { de: 'Ausgangslage', en: 'Starting point' },
    approach: { de: 'Vorgehen', en: 'Approach' },
    images: { de: 'Bilder', en: 'Images' },
    built: { de: 'Aufbau', en: 'How it is built' },
    result: { de: 'Ergebnis', en: 'Result' },
    next: { de: 'Nächstes Projekt', en: 'Next project' },
    back: { de: 'Alle Projekte', en: 'All projects' },
  },
} satisfies Record<string, L | Record<string, L | Record<string, L>>>;

export type Step = { name: L; tools: string[]; note: L };
export type Media = { src: string; kind: 'desktop' | 'phone' | 'film'; poster?: string; alt: L; caption: L };

export type Project = {
  slug: string;
  /** Position in the list of projects. */
  star: number;
  title: string;
  /** The project's own colour, linear RGB. */
  color: [number, number, number];
  seo: L;
  kind: L;
  status: L;
  year: string;
  url?: string;
  host?: string;
  code?: string;
  /** The project is this site (no link to itself). */
  here?: boolean;
  summary: L;
  start: L;
  approach: L;
  steps: Step[];
  result: L;
  /** First screenshot. */
  cover?: string;
  media: Media[];
};

export const projects: Project[] = [
  {
    slug: 'lynkeus',
    star: 0,
    title: 'Lynkeus',
    color: [0.62, 0.84, 1.0],
    seo: { de: 'Monitoring der Bundespolitik', en: 'Monitoring Swiss federal politics' },
    kind: { de: 'Eigenes Produkt', en: 'My own product' },
    status: { de: 'In Arbeit', en: 'In progress' },
    year: '2026',
    summary: {
      de: 'Überwacht alle nationalen Geschäfte der Schweizer Politik mit Unterstützung von KI: Vorstösse aus dem Parlament und Vernehmlassungen, laufend abgeglichen und nach Relevanz eingestuft. Mein erstes eigenes Produkt.',
      en: 'Monitors every item of business in Swiss national politics with the support of AI: motions in parliament and consultations, synced continuously and ranked by relevance. My first product of my own.',
    },
    start: {
      de: 'Wer politische Geschäfte für ein Thema verfolgen muss, liest sich durch Hunderte Vorstösse und Vernehmlassungen, um die wenigen zu finden, die wirklich zählen.',
      en: 'Anyone who has to follow politics for one topic reads through hundreds of motions and consultations to find the few that matter.',
    },
    approach: {
      de: 'Lynkeus gleicht die Daten des Parlaments und von Fedlex jede Nacht ab, lässt eine KI jedes neue Geschäft für das eigene Thema einstufen und schickt am Morgen eine Übersicht. Wer nicht Deutsch liest, bekommt die Texte übersetzt.',
      en: 'Every night Lynkeus syncs the data of parliament and Fedlex, has an AI rate each new item for your topic and sends a summary in the morning. Texts are translated for readers who do not read German.',
    },
    steps: [
      { name: { de: 'Frontend', en: 'Frontend' }, tools: ['Nuxt 4', 'Nuxt UI', 'TypeScript'], note: { de: 'Geschäfte, Suche, Themen und Personen, dazu ein Admin-Bereich.', en: 'Items, search, topics and people, plus an admin area.' } },
      { name: { de: 'Daten', en: 'Data' }, tools: ['PostgreSQL', 'pgvector'], note: { de: 'Abgleich mit den Webdiensten des Parlaments und mit Fedlex, in einer Job-Warteschlange.', en: 'Sync with the web services of parliament and with Fedlex, in a job queue.' } },
      { name: { de: 'KI', en: 'AI' }, tools: ['Embeddings', 'LLM'], note: { de: 'Einstufung nach Relevanz, Übersetzung und Suche nach Bedeutung.', en: 'Relevance rating, translation and search by meaning.' } },
      { name: { de: 'Server', en: 'Server' }, tools: ['Docker', 'Linux'], note: { de: 'Eigener Server, Login per Link statt Passwort, Daten pro Arbeitsbereich in der Datenbank getrennt.', en: 'Own server, sign-in by link instead of password, data separated per workspace in the database.' } },
    ],
    result: {
      de: 'Lynkeus ist in Arbeit. Kennzahlen und Bilder folgen, sobald es öffentlich ist.',
      en: 'Lynkeus is in progress. Figures and images will follow once it is public.',
    },
    media: [],
  },
  {
    slug: 'corelation',
    star: 1,
    title: 'CoRelation',
    color: [1.0, 0.5, 0.42],
    seo: { de: 'Relaunch der Firmenwebsite', en: 'Company website relaunch' },
    kind: { de: 'Kundenprojekt', en: 'Client project' },
    status: { de: 'Online seit November 2025', en: 'Online since November 2025' },
    year: '2025',
    url: 'https://corelation.ch/',
    host: 'corelation.ch',
    code: 'https://github.com/BWizard06/corelation',
    summary: {
      de: 'Die Website einer Kommunikationsagentur neu gebaut: von der Analyse der alten Seite bis zur Liveschaltung in einer Hand.',
      en: 'A communications agency’s website, rebuilt: from the audit of the old site to go-live, in one pair of hands.',
    },
    start: {
      de: 'Die bestehende Seite der Agentur hatte Schwächen in Struktur, Inhalt und Nutzerführung. Bevor etwas Neues entstand, habe ich sie auseinandergenommen und die Schwächen benannt.',
      en: 'The agency’s existing site was weak in structure, content and guidance. Before anything new was made, I took it apart and named what was wrong.',
    },
    approach: {
      de: 'Ziele, Zielgruppen und Bedürfnisse erhoben und in konkrete Anforderungen übersetzt. Daraus entstanden Informationsarchitektur und Design, über mehrere Feedbackrunden mit der Agentur geschärft.',
      en: 'I gathered goals, audiences and needs and turned them into concrete requirements. Information architecture and design grew out of those and were sharpened with the agency over several rounds of feedback.',
    },
    steps: [
      { name: { de: 'Analyse', en: 'Audit' }, tools: [], note: { de: 'Alte Seite geprüft, Schwächen in Struktur, Inhalt und Nutzerführung benannt.', en: 'Old site reviewed, weak points in structure, content and guidance named.' } },
      { name: { de: 'Konzept', en: 'Concept' }, tools: [], note: { de: 'Anforderungen, Informationsarchitektur und Design in Feedbackrunden.', en: 'Requirements, information architecture and design, in feedback rounds.' } },
      { name: { de: 'Umsetzung', en: 'Build' }, tools: [], note: { de: 'Gebaut mit Blick auf Responsive-Verhalten und Performance.', en: 'Built with responsive behaviour and performance in mind.' } },
      { name: { de: 'Liveschaltung', en: 'Go-live' }, tools: [], note: { de: 'Über Geräte und Browser getestet, dann online gestellt.', en: 'Tested across devices and browsers, then put online.' } },
    ],
    result: {
      de: 'Seit November 2025 ist die Seite online. Verantwortet habe ich sie von der ersten Frage bis zum letzten Test.',
      en: 'The site has been online since November 2025. I was responsible for it from the first question to the last test.',
    },
    cover: 'corelation-d-0',
    media: [
      { src: 'corelation-d-0', kind: 'desktop', alt: { de: 'Startseite von CoRelation: rote Fläche mit «From Insight to Impact» und dem Ringsignet', en: 'CoRelation home page: a red field with “From Insight to Impact” and the ring mark' }, caption: { de: 'Der Einstieg: eine rote Fläche, ein Satz, das Signet.', en: 'The opening: one red field, one sentence, the mark.' } },
      { src: 'corelation-d-6', kind: 'desktop', alt: { de: 'Abschnitt «Wahrheit, Vertrauen und Technologie» mit zwei Textspalten und einem Aufruf zum Gespräch', en: 'The “Truth, trust and technology” section with two columns of text and an invitation to talk' }, caption: { de: 'Was die Agentur beschäftigt, in zwei Spalten.', en: 'What is on the agency’s mind, in two columns.' } },
      { src: 'corelation-m-0', kind: 'phone', alt: { de: 'CoRelation auf dem Telefon', en: 'CoRelation on a phone' }, caption: { de: 'Auf dem Telefon.', en: 'On a phone.' } },
    ],
  },
  {
    slug: 'kati-schepis',
    star: 2,
    title: 'Kati Schepis',
    color: [1.0, 0.78, 0.56],
    seo: { de: 'Webauftritt für Feng-Shui-Beratung', en: 'Website for a Feng Shui consultant' },
    kind: { de: 'Kundenprojekt', en: 'Client project' },
    status: { de: 'Online seit Oktober 2026', en: 'Online since October 2026' },
    year: '2026',
    url: 'https://katischepis.ch/',
    host: 'katischepis.ch',
    code: 'https://github.com/BWizard06/fengshui',
    summary: {
      de: 'Ein eigener Webauftritt für eine Feng-Shui-Beraterin: Gestaltung, Technik, Domain, E-Mail und Liveschaltung aus einer Hand.',
      en: 'A website of her own for a Feng Shui consultant: design, engineering, domain, email and go-live from one person.',
    },
    start: {
      de: 'Kati Schepis berät Menschen dabei, wie sie wohnen. Ihr Auftritt sollte so ruhig sein wie ihre Arbeit und trotzdem alles können, was ein Geschäft braucht: gefunden werden, erklären, Anfragen annehmen.',
      en: 'Kati Schepis advises people on how they live. Her site had to be as calm as her work and still do everything a business needs: be found, explain, take enquiries.',
    },
    approach: {
      de: 'Seitenstruktur und responsives Design aus ihrer Markenwelt entwickelt und in Feedbackrunden abgestimmt. Dazu ein Blog und ein Ba Gua, das man anfassen kann, statt es nur anzusehen.',
      en: 'I developed the site structure and the responsive design from her brand and tuned both in feedback rounds. Added to that: a blog, and a Ba Gua you can touch instead of just look at.',
    },
    steps: [
      { name: { de: 'Frontend', en: 'Frontend' }, tools: ['Astro', 'TypeScript', 'React'], note: { de: 'Seiten, Blog und das interaktive Ba Gua.', en: 'Pages, the blog and the interactive Ba Gua.' } },
      { name: { de: 'Dienste', en: 'Services' }, tools: ['Resend', 'Mailchimp'], note: { de: 'Kontaktformular und Newsletter, beide mit Bestätigung per E-Mail.', en: 'Contact form and newsletter, both with confirmation by email.' } },
      { name: { de: 'Hosting', en: 'Hosting' }, tools: ['Cloudflare'], note: { de: 'Domain übertragen, geschäftliche E-Mail-Adresse und Hosting eingerichtet.', en: 'Domain transferred, business email address and hosting set up.' } },
      { name: { de: 'Auffindbarkeit', en: 'Findability' }, tools: ['SEO'], note: { de: 'Grundlagen umgesetzt, auf Geräten und Browsern getestet.', en: 'Basics in place, tested on devices and browsers.' } },
    ],
    result: {
      de: 'Seit Oktober 2026 online. Die Kundin hat jetzt eine Website, eine Domain und einen geschäftlichen Posteingang, alles aus einer Hand eingerichtet.',
      en: 'Online since October 2026. The client now has a website, a domain and a business inbox, all set up by one person.',
    },
    cover: 'fengshui-d-0',
    media: [
      { src: 'fengshui-d-0', kind: 'desktop', alt: { de: 'Startseite von Kati Schepis: Begrüssung neben einem hellen Wohnraum im Bogenfenster', en: 'Kati Schepis home page: a welcome beside a bright living room in an arched frame' }, caption: { de: 'Der Einstieg: ein Raum, ein Gruss, zwei Wege.', en: 'The opening: a room, a greeting, two ways on.' } },
      { src: 'fengshui-d-6', kind: 'desktop', alt: { de: 'Text über die Pfingstrose und die goldene Blume des Lebens', en: 'Text about the peony and the golden flower of life' }, caption: { de: 'Die Blume des Lebens als ruhiger Schluss.', en: 'The flower of life as a quiet ending.' } },
      { src: 'fengshui-m-0', kind: 'phone', alt: { de: 'Kati Schepis auf dem Telefon', en: 'Kati Schepis on a phone' }, caption: { de: 'Auf dem Telefon.', en: 'On a phone.' } },
    ],
  },
  {
    slug: 'ronin',
    star: 3,
    title: 'RŌNIN',
    color: [1.0, 0.34, 0.3],
    seo: { de: 'das Katana als 3D-Erlebnis', en: 'the katana as a 3D experience' },
    kind: { de: 'Eigenes Projekt', en: 'Personal project' },
    status: { de: 'Online', en: 'Online' },
    year: '2026',
    url: 'https://ronin.braendle.tech/',
    host: 'ronin.braendle.tech',
    code: 'https://github.com/BWizard06/Ronin',
    summary: {
      de: 'Meine Faszination für Japan und das Katana, als Erlebnis gebaut: Scrollen bewegt Schwert, Landschaft und Schrift.',
      en: 'My fascination with Japan and the katana, built as an experience: scrolling moves the sword, the landscape and the type.',
    },
    start: {
      de: 'Ein Katana versteht man nicht aus einer Liste von Fakten. Man muss es drehen, die Linie der Klinge sehen, die Teile benennen können. Ich wollte wissen, ob das im Browser geht.',
      en: 'You do not understand a katana from a list of facts. You have to turn it, see the line of the blade, be able to name the parts. I wanted to know whether a browser can do that.',
    },
    approach: {
      de: 'Eine einzige Scrollbewegung führt durch Form, Stahl und tausend Jahre Geschichte. Das Schwert bleibt dabei immer im Bild: als Ganzes, zerlegt, im Schnitt, in der Landschaft.',
      en: 'One scroll leads through form, steel and a thousand years of history. The sword never leaves the frame: whole, taken apart, in section, in the landscape.',
    },
    steps: [
      { name: { de: 'Modelle', en: 'Models' }, tools: ['Blender', 'Tripo'], note: { de: 'Katana, Saya, Torii und Kirschbaum, für den Browser aufbereitet.', en: 'Katana, saya, torii and cherry tree, prepared for the browser.' } },
      { name: { de: 'Bühne', en: 'Stage' }, tools: ['Three.js'], note: { de: 'Licht, Kamera und die Bewegung entlang des Scrollens.', en: 'Light, camera and the movement along the scroll.' } },
      { name: { de: 'Frontend', en: 'Frontend' }, tools: ['Astro', 'TypeScript', 'Tailwind CSS'], note: { de: 'Typografie, Zeitachse und Glossar um das Schwert herum.', en: 'Typography, timeline and glossary around the sword.' } },
      { name: { de: 'KI', en: 'AI' }, tools: ['Codex'], note: { de: 'Mit KI gebaut, von mir geführt und geprüft.', en: 'Built with AI, directed and checked by me.' } },
    ],
    result: {
      de: 'RŌNIN ist online und frei zugänglich: ein Schwert, ein Tor und ein Kirschbaum, alles direkt im Browser.',
      en: 'RŌNIN is online and open to everyone: a sword, a gate and a cherry tree, all of it right in the browser.',
    },
    cover: 'ronin-d-0',
    media: [
      { src: 'ronin-d-0', kind: 'desktop', alt: { de: 'RŌNIN: das Katana vor Bergen im Nebel, dahinter der rote Schriftzug', en: 'RŌNIN: the katana in front of misty mountains, the red lettering behind it' }, caption: { de: 'Der Einstieg: Stahl, Nebel, ein rotes Band.', en: 'The opening: steel, mist, a red ribbon.' } },
      { src: 'ronin-d-5', kind: 'desktop', alt: { de: 'Das Katana zerlegt auf rotem Grund neben Skizzen der Tsuba', en: 'The katana taken apart on a red ground beside sketches of the tsuba' }, caption: { de: 'Zerlegt: jedes Teil hat einen Namen.', en: 'Taken apart: every piece has a name.' } },
      { src: 'ronin-d-7', kind: 'desktop', alt: { de: 'Ein blühender Kirschbaum auf einer kleinen Insel', en: 'A cherry tree in bloom on a small island' }, caption: { de: 'Hanami: ein Baum, den man drehen kann.', en: 'Hanami: a tree you can turn.' } },
      { src: 'ronin-m-0', kind: 'phone', alt: { de: 'RŌNIN auf dem Telefon', en: 'RŌNIN on a phone' }, caption: { de: 'Auf dem Telefon.', en: 'On a phone.' } },
    ],
  },
  {
    slug: 'lacuna',
    star: 4,
    title: 'LACUNA',
    color: [0.95, 0.88, 0.74],
    seo: { de: 'fiktive Villa als Website', en: 'a fictional villa as a website' },
    kind: { de: 'Konzeptprojekt', en: 'Concept project' },
    status: { de: 'Online, nicht buchbar', en: 'Online, not bookable' },
    year: '2026',
    url: 'https://lacuna.braendle.tech/',
    host: 'lacuna.braendle.tech',
    code: 'https://github.com/BWizard06/Lacuna',
    summary: {
      de: 'Eine Luxusvilla im Tessin, die es nicht gibt, so gezeigt, dass man einziehen möchte: eine Kamerafahrt vom Eingang bis zur Poolterrasse.',
      en: 'A luxury villa in Ticino that does not exist, shown so that you want to move in: one camera move from the entrance to the pool terrace.',
    },
    start: {
      de: 'Websites für Ferienhäuser zeigen Fotos in einem Raster. Ich wollte ausprobieren, was passiert, wenn man stattdessen durch das Haus geht.',
      en: 'Websites for holiday houses show photos in a grid. I wanted to find out what happens if you walk through the house instead.',
    },
    approach: {
      de: 'Scrollen steuert eine Kamerafahrt: ankommen, wohnen, hinaus ans Wasser. Danach folgen die Räume, zwei Geschosse und ein Grundriss, in dem man die Zimmer anwählt.',
      en: 'Scrolling drives a camera move: arrive, live, out to the water. After that come the rooms, two levels and a floor plan in which you pick the rooms.',
    },
    steps: [
      { name: { de: 'Bilder', en: 'Images' }, tools: ['Higgsfield'], note: { de: 'Haus, Räume und Kamerafahrt, mit KI erzeugt und ausgewählt.', en: 'House, rooms and the camera move, generated with AI and curated.' } },
      { name: { de: 'Frontend', en: 'Frontend' }, tools: ['Astro', 'TypeScript', 'Tailwind CSS'], note: { de: 'Scrollgesteuerter Film, bewegte Raumbilder, interaktiver Grundriss.', en: 'Scroll-driven film, moving room images, interactive floor plan.' } },
      { name: { de: 'KI', en: 'AI' }, tools: ['Codex'], note: { de: 'Mit KI gebaut, von mir geführt und geprüft.', en: 'Built with AI, directed and checked by me.' } },
    ],
    result: {
      de: 'LACUNA ist ein Konzept und nicht buchbar: eine Website für ein Haus, das es nur auf dem Bildschirm gibt.',
      en: 'LACUNA is a concept and cannot be booked: a website for a house that only exists on screen.',
    },
    cover: 'lacuna-d-0',
    media: [
      { src: 'lacuna-d-0', kind: 'desktop', alt: { de: 'LACUNA: eine Villa aus Holz und Naturstein über einem See im Abendlicht', en: 'LACUNA: a villa of wood and stone above a lake in evening light' }, caption: { de: 'Ankommen.', en: 'Arriving.' } },
      { src: 'lacuna-film', kind: 'film', poster: 'lacuna-d-1', alt: { de: 'Kamerafahrt durch die Villa bis zur Poolterrasse', en: 'Camera move through the villa to the pool terrace' }, caption: { de: 'Die Kamerafahrt, auf der Website vom Scrollen gesteuert.', en: 'The camera move, driven by scrolling on the site.' } },
      { src: 'lacuna-d-4', kind: 'desktop', alt: { de: 'Schlafzimmer mit Blick auf den See und weitere Räume', en: 'Bedroom with a view of the lake, and more rooms' }, caption: { de: 'Die Räume.', en: 'The rooms.' } },
      { src: 'lacuna-m-0', kind: 'phone', alt: { de: 'LACUNA auf dem Telefon', en: 'LACUNA on a phone' }, caption: { de: 'Auf dem Telefon.', en: 'On a phone.' } },
    ],
  },
  {
    slug: 'daytona',
    star: 5,
    title: 'Daytona',
    color: [1.0, 0.82, 0.46],
    seo: { de: 'eine Uhr als Scroll-Reise', en: 'a watch as a scroll journey' },
    kind: { de: 'Fanprojekt, unabhängig von Rolex', en: 'Fan project, independent of Rolex' },
    status: { de: 'Online', en: 'Online' },
    year: '2026',
    url: 'https://daytona.braendle.tech/',
    host: 'daytona.braendle.tech',
    code: 'https://github.com/BWizard06/daytona-experience',
    summary: {
      de: 'Eine meiner Lieblingsuhren, erzählt als Reise: von der Rennstrecke über das Zifferblatt bis ins Uhrwerk.',
      en: 'One of my favourite watches, told as a journey: from the race track across the dial into the movement.',
    },
    start: {
      de: 'Der Cosmograph Daytona kommt aus dem Rennsport, und sein Reiz liegt in dem, was man nicht sieht: dem Werk. Ich wollte beides in einer Bewegung zeigen.',
      en: 'The Cosmograph Daytona comes from motor racing, and its appeal lies in what you do not see: the movement. I wanted to show both in one motion.',
    },
    approach: {
      de: 'Fünf Kapitel, die Scrollen ineinander überführt: die Verfolgung, der Moment am Handgelenk, die Ikone, die Welt im Innern, was bleibt. Wer nicht scrollen mag, lässt den Film laufen.',
      en: 'Five chapters that scrolling turns into one another: the pursuit, the moment on the wrist, the icon, the world within, what stays. If you would rather not scroll, you let the film play.',
    },
    steps: [
      { name: { de: 'Film', en: 'Film' }, tools: ['Higgsfield'], note: { de: 'Rennszenen und Uhrwerk, mit KI erzeugt und geschnitten.', en: 'Racing scenes and the movement, generated with AI and cut.' } },
      { name: { de: 'Frontend', en: 'Frontend' }, tools: ['Astro', 'JavaScript'], note: { de: 'Scrollen steuert Szenen, Übergänge und Perspektiven.', en: 'Scrolling controls scenes, transitions and perspectives.' } },
      { name: { de: 'KI', en: 'AI' }, tools: ['Codex'], note: { de: 'Mit KI gebaut, von mir geführt und geprüft.', en: 'Built with AI, directed and checked by me.' } },
    ],
    result: {
      de: 'Ein persönliches Fanprojekt, unabhängig von Rolex. Online und frei zugänglich.',
      en: 'A personal fan project, independent of Rolex. Online and open to everyone.',
    },
    cover: 'daytona-d-0',
    media: [
      { src: 'daytona-d-0', kind: 'desktop', alt: { de: 'Daytona: ein silberner Rennwagen von hinten auf einer Landstrasse im Abendlicht', en: 'Daytona: a silver racing car from behind on a country road in evening light' }, caption: { de: 'Kapitel eins: die Verfolgung.', en: 'Chapter one: the pursuit.' } },
      { src: 'daytona-film', kind: 'film', poster: 'daytona-d-6', alt: { de: 'Fahrt durch das Uhrwerk', en: 'A move through the movement' }, caption: { de: 'Die Welt im Innern.', en: 'The world within.' } },
      { src: 'daytona-d-4', kind: 'desktop', alt: { de: 'Die Uhr frontal vor dunklem Grund', en: 'The watch, front on, against a dark ground' }, caption: { de: 'Die Ikone.', en: 'The icon.' } },
      { src: 'daytona-m-0', kind: 'phone', alt: { de: 'Daytona auf dem Telefon', en: 'Daytona on a phone' }, caption: { de: 'Auf dem Telefon.', en: 'On a phone.' } },
    ],
  },
  {
    slug: 'portfolio',
    code: 'https://github.com/BWizard06/braendle-tech-space',
    star: 6,
    title: 'braendle.tech',
    color: [1.0, 0.67, 0.42],
    seo: { de: 'dieses Portfolio', en: 'this portfolio' },
    kind: { de: 'Eigenes Projekt', en: 'Personal project' },
    status: { de: 'Online', en: 'Online' },
    year: '2026',
    here: true,
    summary: {
      de: 'Die Seite, auf der du gerade bist: ein Schwarm aus Lichtkörnern, der in jedem Kapitel etwas Neues wird.',
      en: 'The site you are on right now: a swarm of grains of light that becomes something new in every chapter.',
    },
    start: {
      de: 'Mein altes Portfolio war eine Liste: Projekte untereinander, zum Durchscrollen. Ich wollte eine Seite, die man erlebt und nach der man trotzdem weiss, wer ich bin, was ich kann und was ich gebaut habe.',
      en: 'My old portfolio was a list: projects one below the other, to scroll past. I wanted a site you experience and that still leaves you knowing who I am, what I can do and what I have built.',
    },
    approach: {
      de: 'Eine einzige Wolke aus bis zu 130 000 Körnern begleitet dich durch die ganze Seite und formt sich neben dem Text zu dem, worum es gerade geht: mein Gesicht, ein Gehirn, ein Katana, eine Galaxie. Von derselben Idee sind drei Varianten entstanden. Das hier ist die, die geblieben ist.',
      en: 'One single cloud of up to 130,000 grains stays with you through the whole site and gathers beside the text into whatever it is about: my face, a brain, a katana, a galaxy. Three variants of the same idea were built. This is the one that stayed.',
    },
    steps: [
      { name: { de: 'Schwarm', en: 'Swarm' }, tools: ['Three.js', 'WebGL', 'GLSL'], note: { de: 'Eine eigene Partikel-Engine. Die Bewegung jedes Korns wird auf der Grafikkarte berechnet.', en: 'A particle engine of its own. The motion of every grain is computed on the graphics card.' } },
      { name: { de: 'Figuren', en: 'Figures' }, tools: ['Node.js'], note: { de: '21 Figuren als Punktwolken: aus einem Foto, aus einem 3D-Modell, aus Screenshots oder berechnet.', en: '21 figures as point clouds: from a photo, from a 3D model, from screenshots or computed.' } },
      { name: { de: 'Frontend', en: 'Frontend' }, tools: ['Astro', 'TypeScript', 'GSAP', 'Web Audio'], note: { de: 'Sieben Kapitel in zwei Sprachen. Die Musik entsteht im Browser, ohne Audiodatei.', en: 'Seven chapters in two languages. The music is made in the browser, without an audio file.' } },
      { name: { de: 'KI', en: 'AI' }, tools: ['Claude Code'], note: { de: 'Mit KI-Agenten gebaut, von mir geführt, geprüft und entschieden.', en: 'Built with AI agents, directed, checked and decided by me.' } },
    ],
    result: {
      de: 'Du siehst es gerade. Die Seite läuft auch auf dem Telefon, mit der Tastatur und ohne Bewegung.',
      en: 'You are looking at it. The site also works on a phone, with a keyboard and without motion.',
    },
    media: [
      { src: 'portfolio-d-0', kind: 'desktop', alt: { de: 'Der Einstieg von braendle.tech: der Name gross, daneben mein Gesicht aus Lichtkörnern', en: 'The opening of braendle.tech: the name in large type, beside it my face made of grains of light' }, caption: { de: 'Der Einstieg: der Schwarm schreibt den Namen und wird dann zum Gesicht.', en: 'The opening: the swarm writes the name, then becomes the face.' } },
      { src: 'portfolio-d-5', kind: 'desktop', alt: { de: 'Kapitel Background: eine Galaxie aus Körnern, auf deren Arm eine Linie die Stationen mit Jahreszahlen verbindet', en: 'The Background chapter: a galaxy of grains with a line along its arm that joins the stations and their years' }, caption: { de: 'Der Werdegang als Linie auf einer Galaxie.', en: 'The path so far as a line on a galaxy.' } },
      { src: 'portfolio-d-6', kind: 'desktop', alt: { de: 'Kapitel Kontakt: das Formular neben einem Schwarzen Loch mit leuchtender Scheibe', en: 'The Contact chapter: the form beside a black hole with a glowing disc' }, caption: { de: 'Das Kontaktformular neben einem berechneten Schwarzen Loch.', en: 'The contact form beside a computed black hole.' } },
      { src: 'portfolio-m-0', kind: 'phone', alt: { de: 'braendle.tech auf dem Telefon', en: 'braendle.tech on a phone' }, caption: { de: 'Auf dem Telefon.', en: 'On a phone.' } },
    ],
  },
];

export const tools = [
  { key: 'ki', name: { de: 'KI', en: 'AI' } as L, items: ['Claude Code', 'Codex', 'ChatGPT', 'OpenRouter', 'Higgsfield', 'eigene Skills'] },
  { key: 'interface', name: { de: 'Frontend', en: 'Frontend' } as L, items: ['TypeScript', 'React', 'Next.js', 'Vue', 'Nuxt', 'Astro', 'Three.js', 'Figma'] },
  { key: 'backend', name: { de: 'Backend', en: 'Backend' } as L, items: ['Go', 'SQL', 'NoSQL', 'Python'] },
  { key: 'betrieb', name: { de: 'Server', en: 'Servers' } as L, items: ['Docker', 'Debian', 'Traefik', 'Authelia', 'CI/CD'] },
];
export const toolItem = (s: string, lang: Lang) => (s === 'eigene Skills' && lang === 'en' ? 'own skills' : s);

// Home page texts outside the chapters (form, footer, links).
export const home = {
  cue: { de: 'Lieber alles auf einen Blick?', en: 'Rather see it all at once?' },
  /** "<project> ansehen" under an interest. */
  see: { de: 'ansehen', en: 'See' },
  contact: {
    form: {
      name: { de: 'Name', en: 'Name' },
      email: { de: 'E-Mail', en: 'Email' },
      message: { de: 'Worum geht es?', en: 'What is it about?' },
      submit: { de: 'Nachricht senden', en: 'Send message' },
      privacy: { de: 'Ich verwende deine Angaben nur für die Antwort.', en: 'I only use your details to reply.' },
      sending: { de: 'Wird gesendet', en: 'Sending' },
      success: { de: 'Angekommen. Ich melde mich bald.', en: 'Received. I will be in touch soon.' },
      invalid: { de: 'Bitte Name, E-Mail und Nachricht prüfen (mindestens 10 Zeichen).', en: 'Please check name, email and message (at least 10 characters).' },
      limited: { de: 'Du hast in der letzten Stunde schon drei Nachrichten gesendet. Bitte später nochmals oder über LinkedIn.', en: 'You have already sent three messages in the last hour. Please try later or use LinkedIn.' },
      failed: { de: 'Die Nachricht kam nicht an. Bitte später nochmals oder über LinkedIn.', en: 'The message did not arrive. Please try later or use LinkedIn.' },
    },
    elsewhere: { de: 'Auch auf', en: 'Also on' },
  },
  footer: {
    top: { de: 'Nach oben', en: 'Back to top' },
    links: { de: 'Links', en: 'Links' },
  },
};

export const overview = {
  title: { de: 'Kurzfassung', en: 'Summary' },
  lead: { de: 'Alles auf einen Blick, für alle, die es eilig haben.', en: 'Everything at a glance, for anyone in a hurry.' },
  meta: { de: 'Ben Brändle auf einen Blick: Profil, Werkzeuge, Projekte, Werdegang und Kontakt.', en: 'Ben Brändle at a glance: profile, tools, projects, path and contact.' },
  who: { de: 'Wer', en: 'Who' },
  projects: { de: 'Projekte', en: 'Projects' },
  tools: { de: 'Werkzeug', en: 'Tools' },
  drive: { de: 'Antrieb', en: 'Drive' },
  path: { de: 'Background', en: 'Background' },
  contact: { de: 'Kontakt', en: 'Contact' },
};

export const notFound = {
  title: { de: 'Diese Seite gibt es nicht.', en: 'This page does not exist.' },
  lead: {
    de: 'Zurück zum Anfang oder direkt zu den Projekten.',
    en: 'Back to the start, or straight to the projects.',
  },
  back: { de: 'Zum Anfang', en: 'To the start' },
  projects: { de: 'Zu den Projekten', en: 'To the projects' },
};
