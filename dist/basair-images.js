/* بصائر: صور المستكشف (معتمد 9). صور واقعية بلا وجوه؛ لا غيب ولا أنبياء ولا صحابة.
   البناء 35: اثنتا عشرة صورة من ويكيميديا كومنز برخص حرة، نُظر في كل صورة قبل إضافتها (لا ناس ولا وجوه ولا كتابة)، وقُصّت مربعة 640×640.
   group: صور متشابهة لا يكون بعضها مشتتاً لبعض. البناء 36 (المراجعة المستقلة 5): السماء كلها مجموعة واحدة (النجوم والسحب والطير)، والأرض والنبات مجموعة.
   تُضاف صورة جديدة هنا وفي FILES في sw.js، ثم scripts/pin_shell.py. البناء 38: صورة الفجر (الفجر 1) في مجموعة الجبال لأن فيها ظلال جبال، فلا تكون مشتتاً لسؤال الجبال ولا هو لها.
   البناء 40: الشمس في الضحى والقمر (الشمس 1 و2). للصورة أكثر من مجموعة: الفجر يشبه الجبال ويشبه الشمس، والشمس تشبه السماء والفجر.
   البناء 43: الخيل (العاديات 1)، والتين (التين 1)، والقمح والعنب والنخل (عبس 27–29).
   ما لا صورة له يبقى للمستكشف استماعاً و«أشرح بصوتي» بلا درجة. */
var RQ_BASAIR_IMAGES = {
  'birds-flying': {
    file: 'birds-flying.webp',
    source: 'https://commons.wikimedia.org/wiki/File:Large_flocks_of_birds_flying,_Pallithode,_Kerala_(4).jpg',
    title: 'Large flocks of birds flying, Pallithode, Kerala (4).jpg',
    license: 'CC BY-SA 4.0',
    by: 'Gannu03',
    group: 'sky',
    kind: 'wikimedia',
    licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0'
  },
  camels: {
    file: 'camels.webp',
    source:
      'https://commons.wikimedia.org/wiki/File:Camels_and_desert_sunset,_Kavir_National_Park,Tehran_%DA%A9%D8%A7%D8%B1%D9%88%D8%A7%D9%86_%D8%B4%D8%AA%D8%B1_%D8%AF%D8%B1_%D8%BA%D8%B1%D9%88%D8%A8_%DA%A9%D9%88%DB%8C%D8%B1%D8%8C_%D9%BE%D8%A7%D8%B1%DA%A9_%D9%85%D9%84%DB%8C_%DA%A9%D9%88%DB%8C%D8%B1%D8%8C%D8%AA%D9%87%D8%B1%D8%A7%D9%86_-_panoramio.jpg',
    title: 'Camels and desert sunset, Kavir National Park,Tehran کاروان شتر در غروب کویر، پارک ملی کویر،تهران - panoramio.jpg',
    license: 'CC BY 3.0',
    by: 'Mahdi Kalhor',
    group: 'animals',
    kind: 'wikimedia',
    licenseUrl: 'https://creativecommons.org/licenses/by/3.0'
  },
  dawn: {
    file: 'dawn.webp',
    source: 'https://commons.wikimedia.org/wiki/File:Dawn-1280701,_Dingle_Peninsula,_Co._Kerry,_Ireland.jpg',
    title: 'Dawn-1280701, Dingle Peninsula, Co. Kerry, Ireland.jpg',
    license: 'CC BY-SA 4.0',
    by: 'Maoileann',
    group: ['mountain', 'sun'],
    kind: 'wikimedia',
    licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0'
  },
  'dry-stubble': {
    file: 'dry-stubble.webp',
    source: 'https://commons.wikimedia.org/wiki/File:Romain_Briaux_2013_(Unsplash_3HlgJNdnD7I).jpg',
    title: 'Romain Briaux 2013 (Unsplash 3HlgJNdnD7I).jpg',
    license: 'CC0',
    by: 'Rick Waalders rickwaalders',
    group: 'dry',
    kind: 'wikimedia',
    licenseUrl: 'http://creativecommons.org/publicdomain/zero/1.0/deed.en'
  },
  'earth-paths': {
    file: 'earth-paths.webp',
    source: 'https://commons.wikimedia.org/wiki/File:Countryside_footpath_(1)_-_geograph.org.uk_-_2367219.jpg',
    title: 'Countryside footpath (1) - geograph.org.uk - 2367219.jpg',
    license: 'CC BY-SA 2.0',
    by: 'Mike Kirby',
    group: 'land',
    kind: 'wikimedia',
    licenseUrl: 'https://creativecommons.org/licenses/by-sa/2.0'
  },
  'flat-plain': {
    file: 'flat-plain.webp',
    source: 'https://commons.wikimedia.org/wiki/File:CHO_-_Salt_flat_and_distant_hills_at_Chott_el_Djerid,_Tunisia,_2023.jpg',
    title: 'CHO - Salt flat and distant hills at Chott el Djerid, Tunisia, 2023.jpg',
    license: 'CC BY-SA 4.0',
    by: 'Josep M. Gracia',
    group: 'land',
    kind: 'wikimedia',
    licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0'
  },
  'high-sky': {
    file: 'high-sky.webp',
    source: 'https://commons.wikimedia.org/wiki/File:Clouds_in_the_sky_in_August_2014.JPG',
    title: 'Clouds in the sky in August 2014.JPG',
    license: 'CC BY-SA 4.0',
    by: 'Jakec',
    group: 'sky',
    kind: 'wikimedia',
    licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0'
  },
  'lamps-stars': {
    file: 'lamps-stars.webp',
    source: 'https://commons.wikimedia.org/wiki/File:Starry_night_(175371483).jpg',
    title: 'Starry night (175371483).jpg',
    license: 'CC BY 3.0',
    by: 'Chad Ajamian',
    group: 'sky',
    kind: 'wikimedia',
    licenseUrl: 'https://creativecommons.org/licenses/by/3.0'
  },
  moon: {
    file: 'moon.webp',
    source: 'https://commons.wikimedia.org/wiki/File:Moonrise_over_Brotherstone_Hill_-_geograph.org.uk_-_6718893.jpg',
    title: 'Moonrise over Brotherstone Hill - geograph.org.uk - 6718893.jpg',
    license: 'CC BY-SA 2.0',
    by: 'Walter Baxter',
    group: 'sky',
    kind: 'wikimedia',
    licenseUrl: 'https://creativecommons.org/licenses/by-sa/2.0'
  },
  mountains: {
    file: 'mountains.webp',
    source: 'https://commons.wikimedia.org/wiki/File:Moraine_Lake_17092005.jpg',
    title: 'Moraine Lake 17092005.jpg',
    license: 'Public domain',
    by: 'Gorgo',
    group: 'mountain',
    kind: 'wikimedia',
    licenseUrl: ''
  },
  pasture: {
    file: 'pasture.webp',
    source: 'https://commons.wikimedia.org/wiki/File:1390_-_panoramio_(12).jpg',
    title: '1390 - panoramio (12).jpg',
    license: 'CC BY-SA 3.0',
    by: 'jtaheri41',
    group: 'land',
    kind: 'wikimedia',
    licenseUrl: 'https://creativecommons.org/licenses/by-sa/3.0'
  },
  'rain-clouds': {
    file: 'rain-clouds.webp',
    source: 'https://commons.wikimedia.org/wiki/File:Cb_praecipitatio_1.jpg',
    title: 'Cb praecipitatio 1.jpg',
    license: 'CC BY-SA 3.0',
    by: 'Rollcloud',
    group: 'sky',
    kind: 'wikimedia',
    licenseUrl: 'https://creativecommons.org/licenses/by-sa/3.0'
  },
  'spring-water': {
    file: 'spring-water.webp',
    source: 'https://commons.wikimedia.org/wiki/File:Spring_of_Krupa_river_in_Februaty_(32631222440).jpg',
    title: 'Spring of Krupa river in Februaty (32631222440).jpg',
    license: 'CC BY 2.0',
    by: 'Uroš Novina from Semič, Slovenia',
    group: 'water',
    kind: 'wikimedia',
    licenseUrl: 'https://creativecommons.org/licenses/by/2.0'
  },
  'sprout-earth': {
    file: 'sprout-earth.webp',
    source: 'https://commons.wikimedia.org/wiki/File:Young_seedling_of_tomato_emerging_from_soil_-_India.jpg',
    title: 'Young seedling of tomato emerging from soil - India.jpg',
    license: 'CC BY 4.0',
    by: 'Ksheera Piraati',
    group: 'land',
    kind: 'wikimedia',
    licenseUrl: 'https://creativecommons.org/licenses/by/4.0'
  },
  'horses-running': {
    file: 'horses-running.webp',
    source:
      'https://commons.wikimedia.org/wiki/File:182A0351_chevaux_de_Camargue,_en_libert%C3%A9_dans_les_flots_pr%C3%A8s_des_Saintes_Maries_de_la_Mer.jpg',
    title: '182A0351 chevaux de Camargue, en liberté dans les flots près des Saintes Maries de la Mer.jpg',
    license: 'CC BY-SA 4.0',
    by: 'Rambouil jean',
    group: 'horses',
    kind: 'wikimedia',
    licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0'
  },
  figs: {
    file: 'figs.webp',
    source: 'https://commons.wikimedia.org/wiki/File:Ripe_fig_fruit_on_tree_(Ficus_Carica)_in_Southern_France.JPG',
    title: 'Ripe fig fruit on tree (Ficus Carica) in Southern France.JPG',
    license: 'CC BY-SA 3.0',
    by: 'Stefan Thiesen',
    group: 'plants',
    kind: 'wikimedia',
    licenseUrl: 'https://creativecommons.org/licenses/by-sa/3.0'
  },
  grapes: {
    file: 'grapes.webp',
    source: 'https://commons.wikimedia.org/wiki/File:A_bunch_of_grapes_on_a_vine.jpg',
    title: 'A bunch of grapes on a vine.jpg',
    license: 'CC0',
    by: 'Ian Schneider on Unsplash',
    group: 'plants',
    kind: 'wikimedia',
    licenseUrl: 'https://creativecommons.org/publicdomain/zero/1.0/'
  },
  'date-palms': {
    file: 'date-palms.webp',
    source: 'https://commons.wikimedia.org/wiki/File:Lush_Oasis_of_Date_Palm_Trees.jpg',
    title: 'Lush Oasis of Date Palm Trees.jpg',
    license: 'CC0',
    by: 'Leyipe213',
    group: 'plants',
    kind: 'wikimedia',
    licenseUrl: 'https://creativecommons.org/publicdomain/zero/1.0/'
  },
  wheat: {
    file: 'wheat.webp',
    source: 'https://commons.wikimedia.org/wiki/File:Wheat_close-up.JPG',
    title: 'Wheat close-up.JPG',
    license: 'CC BY-SA 3.0',
    by: 'Bluemoose',
    group: ['land', 'plants'],
    kind: 'wikimedia',
    licenseUrl: 'https://creativecommons.org/licenses/by-sa/3.0'
  },
  'sun-forenoon': {
    file: 'sun-forenoon.webp',
    source: 'https://commons.wikimedia.org/wiki/File:Sun_at_noon.jpg',
    title: 'Sun at noon.jpg',
    license: 'CC BY-SA 4.0',
    by: 'Path slopu',
    group: ['sky', 'sun'],
    kind: 'wikimedia',
    licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0'
  }
};
