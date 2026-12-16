/* Kerstquiz IZ voor het kerstdiner (december 2026). Geladen door host-kerstdiner.html. Spelcode IZKERST.
   answer: index van het goede antwoord (0 = A), een lijst indexen, of 'all' als alles goed is.
   image: pad naar een foto in deze map (verdwijnt vanzelf zolang het bestand er niet is). */

window.QUIZ = {
  title: 'Kerstquiz IZ',
  subtitle: 'Kerstdiner Internationale Zaken · 2026',
  code: 'IZKERST',
  theme: 'xmas',
  emoji: '🎄',
  defaultTime: 30,
  // stemvragen: wie met de meerderheid meestemt krijgt 10 punten
  votePoints: 10,

  rounds: [
    {
      title: 'IZ in de lucht', emoji: '✈️',
      questions: [
        {
          type: 'mc',
          q: 'Hoeveel kilometer vlogen we als IZ in 2026?',
          options: ['Meer dan 200.000 km', 'Minder dan 200.000 km'],
          answer: 0,
          info: '284.271 km! Dat is ruim zeven keer rond de aarde.'
        },
        {
          type: 'mc',
          q: 'Welke IZ’er heeft in 2026 de meeste reiskilometers afgelegd?',
          options: ['Andrea', 'Mark', 'Helen', 'Roland'],
          answer: 1,
          info: 'Mark: 58.356 km, bijna anderhalf keer rond de aarde.'
        },
        {
          type: 'mc',
          q: 'Welke IZ’er maakte de verste reis?',
          options: ['Mark', 'Roland', 'Mieke', 'Henk'],
          answer: 1,
          info: 'Roland, naar Buenos Aires: 11.437 km enkele reis.'
        },
        {
          type: 'mc',
          q: 'Hoe vaak zijn we in 2026 naar Brussel gegaan?',
          options: ['39 keer', '25 keer', '23 keer', '44 keer'],
          answer: 2,
          info: '23 keer. Wie heeft er een Thalys-abonnement?'
        },
        {
          type: 'mc',
          q: 'Wie maakte in 2026 meer dienstreizen: MVWS of MLJS?',
          options: ['MLJS', 'MVWS'],
          answer: 0,
          info: 'MLJS met 7 reizen, MVWS met 6. Nipt!'
        }
      ]
    },
    {
      title: 'Ken je directie', emoji: '🎅',
      questions: [
        {
          type: 'mc',
          q: 'Wat is de meest gehoorde zin tijdens een internationale dienstreis van IZ?',
          options: ['Duurt het nog lang?', 'Ik ga nooit meer met de trein!', 'Is de bar al open?', 'Vanavond Thais of Italiaans?'],
          answer: 'all',
          info: 'Alle antwoorden zijn natuurlijk goed. Gratis punten, vrolijk kerstfeest! 🎁'
        },
        {
          type: 'mc',
          q: 'Welke IZ’er werkt al het langst voor de Rijksoverheid?',
          options: ['Henk', 'Jacqueline', 'Tom', 'Helen'],
          answer: 1,
          info: 'Jacqueline, sinds 1988. Dat is 38 jaar!'
        }
      ]
    },
    {
      title: 'Wie van ons…?', emoji: '🗳️',
      questions: [
        { type: 'vote', q: 'Wie zou het langst overleven zonder smartphone?', time: 25 },
        { type: 'vote', q: 'Wie spreekt volgens ons de meeste talen?', time: 25 },
        { type: 'vote', q: 'Wie leest de meeste boeken per jaar?', time: 25 },
        { type: 'vote', q: 'Wie heeft de grootste kans om een vliegtuig te missen?', time: 25 }
      ]
    },
    {
      title: 'Brussel en de wereld', emoji: '🌍',
      questions: [
        {
          type: 'mc',
          q: 'Heeft de EU een werkgroep met de titel ‘EU Working Group for specific utilities to be used in medical devices or other technological medical application’?',
          options: ['Ja', 'Nee', 'Nog niet, maar wel in de maak'],
          answer: 1,
          info: 'Nee, verzonnen. Al had het zomaar gekund.',
          time: 35
        },
        {
          type: 'mc',
          q: 'Welke uitspraak deed Donald Trump NIET?',
          options: [
            '“Learn from other people’s mistakes, not from your own, that is much cheaper.”',
            '“My fingers are very nice, just like many other parts of my body.”',
            '“There is nobody who respects women more than I do.”',
            'Hij deed ze allemaal.'
          ],
          answer: 3,
          info: 'Hij deed ze allemaal.',
          time: 40
        },
        {
          type: 'mc',
          q: 'Van welk land is dit de minister van Gezondheid?',
          image: 'img/minister-dk.jpg',
          options: ['Denemarken', 'Noorwegen', 'Letland', 'Litouwen'],
          answer: 0,
          info: 'Denemarken. 🇩🇰 God jul!'
        }
      ]
    },
    {
      title: 'Finale', emoji: '🏁',
      questions: [
        {
          type: 'estimate',
          q: 'Schattingsvraag: hoeveel kilometer is het van Den Haag naar Beijing, in vogelvlucht?',
          unit: 'km',
          answer: 7875,
          time: 40,
          info: 'Ongeveer 7.875 km in een rechte lijn over de aardbol, van het centrum van Den Haag naar het Plein van de Hemelse Vrede. Een vlucht is langer, want vliegtuigen vliegen zelden precies de kortste route.'
        }
      ]
    }
  ]
};
