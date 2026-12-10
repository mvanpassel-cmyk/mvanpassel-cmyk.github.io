/* Kerstquiz VWS Internationale Zaken (december 2026). Geladen door host-kerst.html. Spelcode KERST26. */

window.QUIZ = {
  title: 'Kerstquiz Internationale Zaken',
  subtitle: 'VWS IZ · december 2026',
  code: 'KERST26',
  defaultTime: 30,
  // stemvragen: wie met de meerderheid meestemt krijgt 10 punten
  votePoints: 10,

  rounds: [
    {
      title: 'Ken je eigen directie', emoji: '🏢',
      questions: [
        { type: 'vote', q: 'Wie van ons heeft de meeste landen bezocht?', time: 25 },
        { type: 'vote', q: 'Wie van ons heeft de meeste ongelezen e-mails?', time: 25 },
        { type: 'vote', q: 'Wie van ons schrijft het vaakst ‘weerbaarheid’ in een nota?', time: 25 }
      ]
    },
    {
      title: 'Diplomatieke blunders', emoji: '🙊',
      questions: [
        {
          type: 'mc',
          q: 'Welke diplomatieke blunder is echt gebeurd?',
          options: [
            'Een Franse president viel tijdens een staatsbezoek in de fontein van het Witte Huis',
            'Een Amerikaanse president gaf over op de schoot van de Japanse premier, tijdens een staatsdiner',
            'Een Britse premier gaf de paus een fles whisky met zijn eigen portret op het etiket',
            'Een Duitse kanselier stapte in het verkeerde regeringsvliegtuig en landde in Bern'
          ],
          answer: 1,
          info: 'George H.W. Bush werd in januari 1992 onwel tijdens een diner in Tokio, naast premier Kiichi Miyazawa. In Japan kreeg het zelfs een werkwoord: ‘bushusuru’, doen zoals Bush.'
        },
        {
          type: 'mc',
          q: 'Welk verjaardagscadeau kreeg Vladimir Poetin in 2017 van de president van Turkmenistan?',
          options: ['Een puppy', 'Een renpaard', 'Een kameel', 'Een tapijt van 300 m²'],
          answer: 0,
          info: 'Een Alabai, de Turkmeense herdershond. President Berdimoechammedov tilde hem voor de camera’s aan zijn nekvel op.'
        },
        {
          type: 'mc',
          q: 'Welke bizarre wet bestaat écht?',
          options: [
            'Zwitserland: na 22.00 uur het toilet doortrekken is bij wet verboden',
            'Italië: de kerstboom moet vóór 7 januari de deur uit',
            'Singapore: kauwgom verkopen is verboden',
            'Finland: op kerstavond móét je in de sauna'
          ],
          answer: 2,
          info: 'Sinds 1992, onder meer omdat kauwgom de deuren van de metro blokkeerde. Alleen medische kauwgom (bijvoorbeeld nicotine) mag via de apotheek. Het Zwitserse doortrekverbod is een fabeltje: hooguit een huisregel.'
        }
      ]
    },
    {
      title: 'Raad de collega', emoji: '🕵️',
      questions: [
        { type: 'vote', q: 'Wie van ons had vroeger het gekste bijbaantje?', time: 25 },
        { type: 'vote', q: 'Wie van ons heeft het best verborgen talent?', time: 25 },
        { type: 'vote', q: 'Wie van ons zou de beste kerstman zijn?', time: 25 }
      ]
    },
    {
      title: 'Internationaal kerstfeest', emoji: '🎄',
      questions: [
        {
          type: 'mc',
          q: 'In welk land is het traditie om met kerst KFC te eten?',
          options: ['Zuid-Korea', 'Japan', 'Filipijnen', 'Verenigde Staten'],
          answer: 1,
          info: 'Sinds de reclamecampagne ‘Kentucky for Christmas’ uit 1974. Veel Japanners bestellen hun kerstemmer kip weken vooruit.'
        },
        {
          type: 'mc',
          q: 'In welk land verstoppen mensen op kerstavond hun bezems?',
          options: ['IJsland', 'Polen', 'Noorwegen', 'Schotland'],
          answer: 2,
          info: 'Volgens oud Noors volksgeloof komen op kerstavond heksen en kwade geesten tevoorschijn, op zoek naar een bezem om op te vliegen.'
        },
        {
          type: 'mc',
          q: 'Uit welk land komen lussekatter, de saffraanbroodjes van het Luciafeest op 13 december?',
          options: ['Zweden', 'Finland', 'Denemarken', 'Estland'],
          answer: 0,
          info: 'De ‘Luciakatten’ zijn S-vormige saffraanbroodjes met rozijnen. Een meisje met een krans van kaarsen op haar hoofd brengt ze rond.'
        },
        {
          type: 'mc',
          q: '‘Stille Nacht’ werd in 1818 voor het eerst gezongen. In welk land?',
          options: ['Duitsland', 'Zwitserland', 'Oostenrijk', 'Nederland'],
          answer: 2,
          info: 'In Oberndorf bij Salzburg, op kerstavond 1818. Tekst van Joseph Mohr, muziek van Franz Xaver Gruber, gespeeld op gitaar.'
        },
        {
          type: 'mc',
          q: 'In welk land vieren de meeste christenen kerst op 7 januari?',
          options: ['Kenia', 'Ethiopië', 'Zuid-Afrika', 'Nigeria'],
          answer: 1,
          info: 'Ethiopië volgt de Ethiopisch-orthodoxe kalender; kerst heet er Genna. Ook in onder meer Rusland, Servië en Egypte valt orthodoxe kerst op 7 januari.'
        },
        {
          type: 'mc',
          q: 'In welk van onze partnerlanden is 25 december GEEN nationale vrije dag?',
          options: ['India', 'Indonesië', 'Kenia', 'China'],
          answer: 3,
          info: 'In China is kerst een gewone werkdag, al is het in de winkelstraten volop versierd. In India, Indonesië (Natal) en Kenia is 25 december wel een officiële feestdag.'
        }
      ]
    },
    {
      title: 'Echt of verzonnen: de ambtenareneditie', emoji: '📎',
      questions: [
        {
          type: 'mc',
          q: 'Welk van deze WHO-gremia bestaat écht?',
          options: [
            'GLOW: Global Lead Office for Wellbeing',
            'STAR: Standing Technical Advisory on Respiration',
            'HOPE: High-level Office for Pandemic Excellence',
            'SAGE: Strategic Advisory Group of Experts on Immunization'
          ],
          answer: 3,
          info: 'SAGE is het belangrijkste vaccinatie-adviesorgaan van de WHO, sinds 1999. De andere drie hebben wij bedacht.'
        },
        {
          type: 'mc',
          q: 'De EU heeft regels over hoe krom een banaan mag zijn. Echt of verzonnen?',
          options: [
            'Verzonnen: een broodje aap',
            'Echt, maar in 2009 geschrapt',
            'Echt, en de regel geldt nog steeds',
            'Verzonnen: het ging alleen om komkommers'
          ],
          answer: 2,
          info: 'Bananen in de handel moeten volgens de EU-handelsnorm vrij zijn van ‘abnormale kromming’. De beroemde komkommerregel is in 2009 wél geschrapt.'
        },
        {
          type: 'mc',
          q: 'Welke werkgroep-afkorting is verzonnen?',
          options: ['INB', 'IGWG', 'WGIHR', 'KERST-WG'],
          answer: 3,
          info: 'INB onderhandelde over het pandemieverdrag, de IGWG over de PABS-annex, de WGIHR over de wijziging van de IHR. KERST-WG bestaat (nog) niet. Wie meldt zich als voorzitter?'
        }
      ]
    },
    {
      title: 'Finale', emoji: '🏁',
      questions: [
        {
          type: 'estimate',
          q: 'Schattingsvraag: in welk jaar werd de eerste gedrukte kerstkaart verstuurd?',
          unit: '',
          answer: 1843,
          info: '1843, in Londen, op initiatief van Sir Henry Cole. Er werden ongeveer duizend exemplaren gedrukt.'
        }
      ]
    }
  ]
};
