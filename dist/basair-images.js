/* بصائر: صور المستكشف (معتمد 9). صور واقعية بلا وجوه؛ لا غيب ولا أنبياء ولا صحابة.
   البناء 35: اثنتا عشرة صورة من ويكيميديا كومنز برخص حرة، نُظر في كل صورة قبل إضافتها (لا ناس ولا وجوه ولا كتابة)، وقُصّت مربعة 640×640.
   group: صور متشابهة لا يكون بعضها مشتتاً لبعض (سماء الليل، الأرض الخضراء، الصحراء، السماء).
   تُضاف صورة جديدة هنا وفي FILES في sw.js، ثم scripts/pin_shell.py. ما لا صورة له يبقى للمستكشف استماعاً و«أشرح بصوتي» بلا درجة. */
var RQ_BASAIR_IMAGES = {
  'birds-flying': {
    file: 'birds-flying.webp',
    source: 'https://commons.wikimedia.org/wiki/File:Large_flocks_of_birds_flying,_Pallithode,_Kerala_(4).jpg',
    title: 'Large flocks of birds flying, Pallithode, Kerala (4).jpg',
    license: 'CC BY-SA 4.0',
    by: 'Gannu03',
    group: 'sky',
    kind: 'wikimedia'
  },
  camels: {
    file: 'camels.webp',
    source:
      'https://commons.wikimedia.org/wiki/File:Camels_and_desert_sunset,_Kavir_National_Park,Tehran_%DA%A9%D8%A7%D8%B1%D9%88%D8%A7%D9%86_%D8%B4%D8%AA%D8%B1_%D8%AF%D8%B1_%D8%BA%D8%B1%D9%88%D8%A8_%DA%A9%D9%88%DB%8C%D8%B1%D8%8C_%D9%BE%D8%A7%D8%B1%DA%A9_%D9%85%D9%84%DB%8C_%DA%A9%D9%88%DB%8C%D8%B1%D8%8C%D8%AA%D9%87%D8%B1%D8%A7%D9%86_-_panoramio.jpg',
    title: 'Camels and desert sunset, Kavir National Park,Tehran کاروان شتر در غروب کویر، پارک ملی کویر،تهران - panoramio.jpg',
    license: 'CC BY 3.0',
    by: 'Mahdi Kalhor',
    group: 'desert',
    kind: 'wikimedia'
  },
  'dry-stubble': {
    file: 'dry-stubble.webp',
    source: 'https://commons.wikimedia.org/wiki/File:Romain_Briaux_2013_(Unsplash_3HlgJNdnD7I).jpg',
    title: 'Romain Briaux 2013 (Unsplash 3HlgJNdnD7I).jpg',
    license: 'CC0',
    by: 'Rick Waalders rickwaalders',
    group: 'dry',
    kind: 'wikimedia'
  },
  'earth-paths': {
    file: 'earth-paths.webp',
    source: 'https://commons.wikimedia.org/wiki/File:Countryside_footpath_(1)_-_geograph.org.uk_-_2367219.jpg',
    title: 'Countryside footpath (1) - geograph.org.uk - 2367219.jpg',
    license: 'CC BY-SA 2.0',
    by: 'Mike Kirby',
    group: 'green',
    kind: 'wikimedia'
  },
  'flat-plain': {
    file: 'flat-plain.webp',
    source: 'https://commons.wikimedia.org/wiki/File:CHO_-_Salt_flat_and_distant_hills_at_Chott_el_Djerid,_Tunisia,_2023.jpg',
    title: 'CHO - Salt flat and distant hills at Chott el Djerid, Tunisia, 2023.jpg',
    license: 'CC BY-SA 4.0',
    by: 'Josep M. Gracia',
    group: 'desert',
    kind: 'wikimedia'
  },
  'high-sky': {
    file: 'high-sky.webp',
    source: 'https://commons.wikimedia.org/wiki/File:Clouds_in_the_sky_in_August_2014.JPG',
    title: 'Clouds in the sky in August 2014.JPG',
    license: 'CC BY-SA 4.0',
    by: 'Jakec',
    group: 'sky',
    kind: 'wikimedia'
  },
  'lamps-stars': {
    file: 'lamps-stars.webp',
    source: 'https://commons.wikimedia.org/wiki/File:Starry_night_(175371483).jpg',
    title: 'Starry night (175371483).jpg',
    license: 'CC BY 3.0',
    by: 'Chad Ajamian',
    group: 'night',
    kind: 'wikimedia'
  },
  mountains: {
    file: 'mountains.webp',
    source: 'https://commons.wikimedia.org/wiki/File:Moraine_Lake_17092005.jpg',
    title: 'Moraine Lake 17092005.jpg',
    license: 'Public domain',
    by: 'Gorgo',
    group: 'mountain',
    kind: 'wikimedia'
  },
  pasture: {
    file: 'pasture.webp',
    source: 'https://commons.wikimedia.org/wiki/File:1390_-_panoramio_(12).jpg',
    title: '1390 - panoramio (12).jpg',
    license: 'CC BY-SA 3.0',
    by: 'jtaheri41',
    group: 'green',
    kind: 'wikimedia'
  },
  'rain-clouds': {
    file: 'rain-clouds.webp',
    source: 'https://commons.wikimedia.org/wiki/File:Cb_praecipitatio_1.jpg',
    title: 'Cb praecipitatio 1.jpg',
    license: 'CC BY-SA 3.0',
    by: 'Rollcloud',
    group: 'storm',
    kind: 'wikimedia'
  },
  'spring-water': {
    file: 'spring-water.webp',
    source: 'https://commons.wikimedia.org/wiki/File:Spring_of_Krupa_river_in_Februaty_(32631222440).jpg',
    title: 'Spring of Krupa river in Februaty (32631222440).jpg',
    license: 'CC BY 2.0',
    by: 'Uroš Novina from Semič, Slovenia',
    group: 'water',
    kind: 'wikimedia'
  },
  'sprout-earth': {
    file: 'sprout-earth.webp',
    source: 'https://commons.wikimedia.org/wiki/File:Young_seedling_of_tomato_emerging_from_soil_-_India.jpg',
    title: 'Young seedling of tomato emerging from soil - India.jpg',
    license: 'CC BY 4.0',
    by: 'Ksheera Piraati',
    group: 'soil',
    kind: 'wikimedia'
  }
};
