// Texts of the seven home page chapters, each with the figure the swarm forms (de/en).
import type { L } from './site';

export type Chapter = {
  id: 'hallo' | 'kopf' | 'antrieb' | 'werkzeug' | 'projekte' | 'weg' | 'kontakt';
  /** Short name for navigation. */
  nav: L;
  /** The figure the swarm takes in this chapter (see figures.json). */
  figure: string;
  /** How the swarm transitions into this chapter's figure. */
  travel: 'swarm' | 'morph' | 'spiral' | 'wipe' | 'rise' | 'fall' | 'burst' | 'burn' | 'melt';
};

export const chapters: Chapter[] = [
  { id: 'hallo', nav: { de: 'Start', en: 'Start' }, figure: 'face', travel: 'spiral' },
  { id: 'kopf', nav: { de: 'Über mich', en: 'About' }, figure: 'brain', travel: 'swarm' },
  { id: 'antrieb', nav: { de: 'Interessen', en: 'Interests' }, figure: 'katana', travel: 'wipe' },
  { id: 'werkzeug', nav: { de: 'Technologien', en: 'Tech' }, figure: 'net', travel: 'burst' },
  { id: 'projekte', nav: { de: 'Projekte', en: 'Projects' }, figure: 'eye', travel: 'swarm' },
  { id: 'weg', nav: { de: 'Background', en: 'Background' }, figure: 'galaxy', travel: 'spiral' },
  { id: 'kontakt', nav: { de: 'Kontakt', en: 'Contact' }, figure: 'blackhole', travel: 'burn' },
];

export const story = {
  hallo: {
    greeting: { de: 'Hallo, ich bin', en: 'Hello, I am' } as L,
    name: 'Ben Brändle',
    role: { de: 'Fullstack-Entwickler in Zürich', en: 'Fullstack developer in Zurich' } as L,
    lead: {
      de: 'Ich baue Websites und Web-Apps, vom Frontend bis zum Server.',
      en: 'I build websites and web apps, from the frontend to the server.',
    } as L,
    toProjects: { de: 'Projekte ansehen', en: 'See the projects' } as L,
    toContact: { de: 'Projekt anfragen', en: 'Start a project' } as L,
    /** Screen-reader description of the face animation. */
    wave: { de: 'Ben nickt dir zu', en: 'Ben nods at you' } as L,
  },

  kopf: {
    title: { de: 'Wie ich denke', en: 'How I think' } as L,
    figure: 'brain',
    beats: [
      {
        de: 'Ich trage ein Projekt am liebsten ganz: Idee, Design, Code und der Server, auf dem es läuft.',
        en: 'I like to carry a project all the way: idea, design, code and the server it runs on.',
      },
      {
        de: 'Neben der IT beschäftigt mich Psychologie: warum Menschen etwas sofort verstehen, ihm vertrauen oder abspringen.',
        en: 'Besides IT I am drawn to psychology: why people understand something at once, trust it or leave.',
      },
      {
        de: 'Genau das entscheidet, ob ein Frontend funktioniert.',
        en: 'That is exactly what decides whether a frontend works.',
      },
    ] as L[],
    facts: [
      { label: { de: 'Alter', en: 'Age' }, value: { de: '20 Jahre', en: '20 years old' } },
      { label: { de: 'Zuhause', en: 'Home' }, value: { de: 'Herrliberg am Zürichsee', en: 'Herrliberg on Lake Zurich' } },
      { label: { de: 'Sprachen', en: 'Languages' }, value: { de: 'Deutsch, Englisch (C1), Französisch (B1)', en: 'German, English (C1), French (B1)' } },
      { label: { de: 'Baut fürs Web', en: 'Building for the web' }, value: { de: 'seit 2024', en: 'since 2024' } },
    ] as { label: L; value: L }[],
    cv: { de: 'Lebenslauf als PDF', en: 'CV as a PDF' } as L,
  },

  antrieb: {
    title: { de: 'Was mich fasziniert, baue ich.', en: 'What fascinates me, I build.' } as L,
    lead: { de: 'Meine Leidenschaften', en: 'My passions' } as L,
    /** Group labels: interests with a `project` are listed under `built`, the rest under `open`. */
    built: { de: 'Gebaut', en: 'Built' } as L,
    open: { de: 'Weitere Interessen', en: 'More interests' } as L,
    items: [
      {
        id: 'japan',
        figure: 'katana',
        name: { de: 'Japan und das Katana', en: 'Japan and the katana' },
        line: { de: 'Daraus wurde RŌNIN: ein Schwert, das man im Browser dreht.', en: 'It became RŌNIN: a sword you turn in the browser.' },
        project: 'ronin',
      },
      {
        id: 'uhren',
        figure: 'watch',
        name: { de: 'Mechanische Uhren und Motorsport', en: 'Mechanical watches and motor racing' },
        line: { de: 'Daraus wurde Daytona: eine Reise von der Rennstrecke ins Uhrwerk.', en: 'It became Daytona: a journey from the race track into the movement.' },
        project: 'daytona',
      },
      {
        id: 'architektur',
        figure: 'villa',
        name: { de: 'Architektur und Räume', en: 'Architecture and interiors' },
        line: { de: 'Daraus wurde LACUNA: eine Villa, durch die man scrollt.', en: 'It became LACUNA: a villa you scroll through.' },
        project: 'lacuna',
      },
      {
        id: 'gym',
        figure: 'dumbbell',
        name: { de: 'Gym', en: 'The gym' },
        line: { de: 'Ein grosser Teil meines Lebens.', en: 'A big part of my life.' },
      },
      {
        id: 'gaming',
        figure: 'desk',
        name: { de: 'Gaming', en: 'Gaming' },
        line: { de: 'Zwei Jahre E-Sport im Team.', en: 'Two years of esports in a team.' },
      },
      {
        id: 'investieren',
        figure: 'chart',
        name: { de: 'Investieren', en: 'Investing' },
        line: { de: 'Verstehen, wie Märkte und Unternehmen funktionieren.', en: 'Understanding how markets and companies work.' },
      },
    ] as { id: string; figure: string; name: L; line: L; project?: string }[],
  },

  werkzeug: {
    title: { de: 'Womit ich baue', en: 'What I build with' } as L,
    claim: {
      de: 'Ich arbeite KI-first. Agenten schreiben mit, ich entscheide, prüfe und verantworte.',
      en: 'I work AI-first. Agents write along, I decide, check and take responsibility.',
    } as L,
    /** Same keys as `tools` in site.ts. KI comes first. */
    groups: [
      { key: 'ki', figure: 'net', note: { de: 'Mein Werkzeug zur Effizienzsteigerung.', en: 'My tool for working more efficiently.' } },
      { key: 'interface', figure: 'window', note: { de: 'Was man sieht und anfasst.', en: 'What you see and touch.' } },
      { key: 'backend', figure: 'stack', note: { de: 'Logik und Daten dahinter.', en: 'The logic and data behind it.' } },
      { key: 'betrieb', figure: 'rack', note: { de: 'Läuft auf eigener Infrastruktur.', en: 'Runs on my own infrastructure.' } },
    ] as { key: string; figure: string; note: L }[],
  },

  projekte: {
    title: { de: 'Projekte', en: 'Projects' } as L,
    /** Slug in site.ts, the figure of the project, and one short line. */
    items: [
      { slug: 'lynkeus', figure: 'eye', line: { de: 'Überwacht alle nationalen Geschäfte der Schweizer Politik, mit Unterstützung von KI.', en: 'Monitors every item of business in Swiss national politics, with the support of AI.' } },
      { slug: 'corelation', figure: 'shot-corelation', line: { de: 'Die Website einer Kommunikationsagentur, neu gebaut von der Analyse bis zur Liveschaltung.', en: 'A communications agency’s website, rebuilt from the audit to go-live.' } },
      { slug: 'kati-schepis', figure: 'shot-kati-schepis', line: { de: 'Ein Webauftritt für eine Feng-Shui-Beraterin: Gestaltung, Technik, Domain und E-Mail.', en: 'A website for a Feng Shui consultant: design, engineering, domain and email.' } },
      { slug: 'ronin', figure: 'shot-ronin', line: { de: 'Das Katana als 3D-Erlebnis: Scrollen bewegt Schwert, Landschaft und Schrift.', en: 'The katana as a 3D experience: scrolling moves the sword, the landscape and the type.' } },
      { slug: 'lacuna', figure: 'shot-lacuna', line: { de: 'Eine Villa im Tessin, die es nicht gibt, als Kamerafahrt vom Eingang bis zum Pool.', en: 'A villa in Ticino that does not exist, as a camera move from the entrance to the pool.' } },
      { slug: 'daytona', figure: 'shot-daytona', line: { de: 'Eine Lieblingsuhr als Reise von der Rennstrecke ins Uhrwerk. Fanprojekt, unabhängig von Rolex.', en: 'A favourite watch as a journey from the race track into the movement. Fan project, independent of Rolex.' } },
      { slug: 'portfolio', figure: 'face', line: { de: 'Diese Seite: ein Schwarm aus Lichtkörnern, der in jedem Kapitel etwas Neues wird.', en: 'This site: a swarm of grains of light that becomes something new in every chapter.' } },
    ] as { slug: string; figure: string; line: L }[],
  },

  weg: {
    title: { de: 'Background', en: 'Background' } as L,
    /** Newest first. `anchor` is one of the galaxy figure's six points along its arm, from 0 (rim,
     *  today) to 5 (core, oldest). */
    stages: [
      { anchor: 0, when: '2026', what: { de: 'Webentwicklung und Systemadministration, CoRelation GmbH', en: 'Web development and system administration, CoRelation GmbH' } },
      { anchor: 1, when: '2026', what: { de: 'Datenannotation für KI-Modelle, Teilzeit', en: 'Data annotation for AI models, part-time' } },
      { anchor: 2, when: '2026', what: { de: 'Rekrutenschule als Funkaufklärer', en: 'Recruit school as a radio reconnaissance specialist' } },
      { anchor: 3, when: '2025', what: { de: 'Frontend-Entwickler im Projekt, Digio AG', en: 'Frontend developer on a project, Digio AG' } },
      { anchor: 4, when: '2024', what: { de: 'Praktikum Applikationsentwicklung, Digio AG', en: 'Internship in application development, Digio AG' } },
      { anchor: 5, when: '2021', what: { de: 'Informatikmittelschule, Kantonsschule Hottingen', en: 'IT school, Kantonsschule Hottingen' } },
    ] as { anchor: number; when: string; what: L }[],
  },

  kontakt: {
    title: { de: 'Für Projekte offen.', en: 'Open for projects.' } as L,
    lead: {
      de: 'Eine Website, eine Web-App oder etwas, das es noch nicht gibt? Erzähl mir davon.',
      en: 'A website, a web app or something that does not exist yet? Tell me about it.',
    } as L,
  },

  sound: {
    on: { de: 'Ton an', en: 'Sound on' } as L,
    off: { de: 'Ton aus', en: 'Sound off' } as L,
    label: { de: 'Musik ein- oder ausschalten', en: 'Turn the music on or off' } as L,
  },
};
