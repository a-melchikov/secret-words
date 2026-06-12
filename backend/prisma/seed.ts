import {
  DictionaryCategory,
  DictionaryDifficulty,
  Prisma,
  PrismaClient
} from '@prisma/client';

const prisma = new PrismaClient();

interface SeedWord {
  word: string;
  category: DictionaryCategory;
  difficulty: DictionaryDifficulty;
}

const seedWords: SeedWord[] = [
  { word: 'мост', category: DictionaryCategory.GENERAL, difficulty: DictionaryDifficulty.EASY },
  { word: 'окно', category: DictionaryCategory.GENERAL, difficulty: DictionaryDifficulty.EASY },
  { word: 'книга', category: DictionaryCategory.GENERAL, difficulty: DictionaryDifficulty.EASY },
  { word: 'лампа', category: DictionaryCategory.GENERAL, difficulty: DictionaryDifficulty.EASY },
  { word: 'река', category: DictionaryCategory.GENERAL, difficulty: DictionaryDifficulty.EASY },
  { word: 'камень', category: DictionaryCategory.GENERAL, difficulty: DictionaryDifficulty.EASY },
  { word: 'облако', category: DictionaryCategory.GENERAL, difficulty: DictionaryDifficulty.EASY },
  { word: 'поезд', category: DictionaryCategory.GENERAL, difficulty: DictionaryDifficulty.MEDIUM },
  { word: 'часы', category: DictionaryCategory.GENERAL, difficulty: DictionaryDifficulty.EASY },
  { word: 'письмо', category: DictionaryCategory.GENERAL, difficulty: DictionaryDifficulty.MEDIUM },
  { word: 'сад', category: DictionaryCategory.GENERAL, difficulty: DictionaryDifficulty.EASY },
  { word: 'ключ', category: DictionaryCategory.GENERAL, difficulty: DictionaryDifficulty.MEDIUM },
  { word: 'кошка', category: DictionaryCategory.ANIMALS, difficulty: DictionaryDifficulty.EASY },
  { word: 'собака', category: DictionaryCategory.ANIMALS, difficulty: DictionaryDifficulty.EASY },
  { word: 'ворона', category: DictionaryCategory.ANIMALS, difficulty: DictionaryDifficulty.EASY },
  { word: 'лиса', category: DictionaryCategory.ANIMALS, difficulty: DictionaryDifficulty.EASY },
  { word: 'медведь', category: DictionaryCategory.ANIMALS, difficulty: DictionaryDifficulty.MEDIUM },
  { word: 'дельфин', category: DictionaryCategory.ANIMALS, difficulty: DictionaryDifficulty.MEDIUM },
  { word: 'орёл', category: DictionaryCategory.ANIMALS, difficulty: DictionaryDifficulty.MEDIUM },
  { word: 'черепаха', category: DictionaryCategory.ANIMALS, difficulty: DictionaryDifficulty.MEDIUM },
  { word: 'пингвин', category: DictionaryCategory.ANIMALS, difficulty: DictionaryDifficulty.MEDIUM },
  { word: 'стрекоза', category: DictionaryCategory.ANIMALS, difficulty: DictionaryDifficulty.HARD },
  { word: 'Москва', category: DictionaryCategory.PLACES, difficulty: DictionaryDifficulty.EASY },
  { word: 'Самара', category: DictionaryCategory.PLACES, difficulty: DictionaryDifficulty.EASY },
  { word: 'Казань', category: DictionaryCategory.PLACES, difficulty: DictionaryDifficulty.EASY },
  { word: 'Байкал', category: DictionaryCategory.PLACES, difficulty: DictionaryDifficulty.MEDIUM },
  { word: 'Урал', category: DictionaryCategory.PLACES, difficulty: DictionaryDifficulty.MEDIUM },
  { word: 'Камчатка', category: DictionaryCategory.PLACES, difficulty: DictionaryDifficulty.MEDIUM },
  { word: 'Петербург', category: DictionaryCategory.PLACES, difficulty: DictionaryDifficulty.EASY },
  { word: 'Алтай', category: DictionaryCategory.PLACES, difficulty: DictionaryDifficulty.MEDIUM },
  { word: 'Сочи', category: DictionaryCategory.PLACES, difficulty: DictionaryDifficulty.EASY },
  { word: 'Енисей', category: DictionaryCategory.PLACES, difficulty: DictionaryDifficulty.HARD },
  { word: 'хлеб', category: DictionaryCategory.FOOD, difficulty: DictionaryDifficulty.EASY },
  { word: 'сыр', category: DictionaryCategory.FOOD, difficulty: DictionaryDifficulty.EASY },
  { word: 'яблоко', category: DictionaryCategory.FOOD, difficulty: DictionaryDifficulty.EASY },
  { word: 'борщ', category: DictionaryCategory.FOOD, difficulty: DictionaryDifficulty.EASY },
  { word: 'каша', category: DictionaryCategory.FOOD, difficulty: DictionaryDifficulty.EASY },
  { word: 'мёд', category: DictionaryCategory.FOOD, difficulty: DictionaryDifficulty.EASY },
  { word: 'пирог', category: DictionaryCategory.FOOD, difficulty: DictionaryDifficulty.EASY },
  { word: 'укроп', category: DictionaryCategory.FOOD, difficulty: DictionaryDifficulty.MEDIUM },
  { word: 'гречка', category: DictionaryCategory.FOOD, difficulty: DictionaryDifficulty.MEDIUM },
  { word: 'изюм', category: DictionaryCategory.FOOD, difficulty: DictionaryDifficulty.MEDIUM },
  { word: 'футбол', category: DictionaryCategory.SPORT, difficulty: DictionaryDifficulty.EASY },
  { word: 'хоккей', category: DictionaryCategory.SPORT, difficulty: DictionaryDifficulty.EASY },
  { word: 'шахматы', category: DictionaryCategory.SPORT, difficulty: DictionaryDifficulty.MEDIUM },
  { word: 'лыжи', category: DictionaryCategory.SPORT, difficulty: DictionaryDifficulty.EASY },
  { word: 'теннис', category: DictionaryCategory.SPORT, difficulty: DictionaryDifficulty.EASY },
  { word: 'биатлон', category: DictionaryCategory.SPORT, difficulty: DictionaryDifficulty.MEDIUM },
  { word: 'плавание', category: DictionaryCategory.SPORT, difficulty: DictionaryDifficulty.EASY },
  { word: 'марафон', category: DictionaryCategory.SPORT, difficulty: DictionaryDifficulty.MEDIUM },
  { word: 'регби', category: DictionaryCategory.SPORT, difficulty: DictionaryDifficulty.HARD },
  { word: 'гимнастика', category: DictionaryCategory.SPORT, difficulty: DictionaryDifficulty.MEDIUM },
  { word: 'сцена', category: DictionaryCategory.CINEMA, difficulty: DictionaryDifficulty.EASY },
  { word: 'актёр', category: DictionaryCategory.CINEMA, difficulty: DictionaryDifficulty.EASY },
  { word: 'камера', category: DictionaryCategory.CINEMA, difficulty: DictionaryDifficulty.EASY },
  { word: 'монтаж', category: DictionaryCategory.CINEMA, difficulty: DictionaryDifficulty.MEDIUM },
  { word: 'кадр', category: DictionaryCategory.CINEMA, difficulty: DictionaryDifficulty.MEDIUM },
  { word: 'режиссёр', category: DictionaryCategory.CINEMA, difficulty: DictionaryDifficulty.MEDIUM },
  { word: 'афиша', category: DictionaryCategory.CINEMA, difficulty: DictionaryDifficulty.EASY },
  { word: 'жанр', category: DictionaryCategory.CINEMA, difficulty: DictionaryDifficulty.MEDIUM },
  { word: 'премьера', category: DictionaryCategory.CINEMA, difficulty: DictionaryDifficulty.MEDIUM },
  { word: 'сценарий', category: DictionaryCategory.CINEMA, difficulty: DictionaryDifficulty.HARD },
  { word: 'роман', category: DictionaryCategory.LITERATURE, difficulty: DictionaryDifficulty.EASY },
  { word: 'поэма', category: DictionaryCategory.LITERATURE, difficulty: DictionaryDifficulty.MEDIUM },
  { word: 'герой', category: DictionaryCategory.LITERATURE, difficulty: DictionaryDifficulty.EASY },
  { word: 'сюжет', category: DictionaryCategory.LITERATURE, difficulty: DictionaryDifficulty.MEDIUM },
  { word: 'глава', category: DictionaryCategory.LITERATURE, difficulty: DictionaryDifficulty.EASY },
  { word: 'рифма', category: DictionaryCategory.LITERATURE, difficulty: DictionaryDifficulty.MEDIUM },
  { word: 'басня', category: DictionaryCategory.LITERATURE, difficulty: DictionaryDifficulty.MEDIUM },
  { word: 'автор', category: DictionaryCategory.LITERATURE, difficulty: DictionaryDifficulty.EASY },
  { word: 'чернила', category: DictionaryCategory.LITERATURE, difficulty: DictionaryDifficulty.MEDIUM },
  { word: 'рукопись', category: DictionaryCategory.LITERATURE, difficulty: DictionaryDifficulty.HARD },
  { word: 'царь', category: DictionaryCategory.HISTORY, difficulty: DictionaryDifficulty.EASY },
  { word: 'крепость', category: DictionaryCategory.HISTORY, difficulty: DictionaryDifficulty.MEDIUM },
  { word: 'летопись', category: DictionaryCategory.HISTORY, difficulty: DictionaryDifficulty.HARD },
  { word: 'битва', category: DictionaryCategory.HISTORY, difficulty: DictionaryDifficulty.EASY },
  { word: 'дружина', category: DictionaryCategory.HISTORY, difficulty: DictionaryDifficulty.MEDIUM },
  { word: 'реформа', category: DictionaryCategory.HISTORY, difficulty: DictionaryDifficulty.MEDIUM },
  { word: 'архив', category: DictionaryCategory.HISTORY, difficulty: DictionaryDifficulty.MEDIUM },
  { word: 'династия', category: DictionaryCategory.HISTORY, difficulty: DictionaryDifficulty.HARD },
  { word: 'орден', category: DictionaryCategory.HISTORY, difficulty: DictionaryDifficulty.MEDIUM },
  { word: 'экспедиция', category: DictionaryCategory.HISTORY, difficulty: DictionaryDifficulty.HARD },
  { word: 'атом', category: DictionaryCategory.SCIENCE, difficulty: DictionaryDifficulty.MEDIUM },
  { word: 'опыт', category: DictionaryCategory.SCIENCE, difficulty: DictionaryDifficulty.EASY },
  { word: 'звезда', category: DictionaryCategory.SCIENCE, difficulty: DictionaryDifficulty.EASY },
  { word: 'планета', category: DictionaryCategory.SCIENCE, difficulty: DictionaryDifficulty.EASY },
  { word: 'формула', category: DictionaryCategory.SCIENCE, difficulty: DictionaryDifficulty.MEDIUM },
  { word: 'магнит', category: DictionaryCategory.SCIENCE, difficulty: DictionaryDifficulty.MEDIUM },
  { word: 'клетка', category: DictionaryCategory.SCIENCE, difficulty: DictionaryDifficulty.MEDIUM },
  { word: 'спектр', category: DictionaryCategory.SCIENCE, difficulty: DictionaryDifficulty.HARD },
  { word: 'гипотеза', category: DictionaryCategory.SCIENCE, difficulty: DictionaryDifficulty.HARD },
  { word: 'лаборатория', category: DictionaryCategory.SCIENCE, difficulty: DictionaryDifficulty.MEDIUM },
  { word: 'сервер', category: DictionaryCategory.IT, difficulty: DictionaryDifficulty.MEDIUM },
  { word: 'браузер', category: DictionaryCategory.IT, difficulty: DictionaryDifficulty.EASY },
  { word: 'пароль', category: DictionaryCategory.IT, difficulty: DictionaryDifficulty.EASY },
  { word: 'модуль', category: DictionaryCategory.IT, difficulty: DictionaryDifficulty.MEDIUM },
  { word: 'сокет', category: DictionaryCategory.IT, difficulty: DictionaryDifficulty.MEDIUM },
  { word: 'клиент', category: DictionaryCategory.IT, difficulty: DictionaryDifficulty.EASY },
  { word: 'индекс', category: DictionaryCategory.IT, difficulty: DictionaryDifficulty.MEDIUM },
  { word: 'миграция', category: DictionaryCategory.IT, difficulty: DictionaryDifficulty.HARD },
  { word: 'контейнер', category: DictionaryCategory.IT, difficulty: DictionaryDifficulty.MEDIUM },
  { word: 'репозиторий', category: DictionaryCategory.IT, difficulty: DictionaryDifficulty.HARD },
  { word: 'миф', category: DictionaryCategory.MYTHOLOGY, difficulty: DictionaryDifficulty.EASY },
  { word: 'олимп', category: DictionaryCategory.MYTHOLOGY, difficulty: DictionaryDifficulty.MEDIUM },
  { word: 'титан', category: DictionaryCategory.MYTHOLOGY, difficulty: DictionaryDifficulty.MEDIUM },
  { word: 'оракул', category: DictionaryCategory.MYTHOLOGY, difficulty: DictionaryDifficulty.HARD },
  { word: 'нимфа', category: DictionaryCategory.MYTHOLOGY, difficulty: DictionaryDifficulty.HARD },
  { word: 'лабиринт', category: DictionaryCategory.MYTHOLOGY, difficulty: DictionaryDifficulty.MEDIUM },
  { word: 'геркулес', category: DictionaryCategory.MYTHOLOGY, difficulty: DictionaryDifficulty.MEDIUM },
  { word: 'циклоп', category: DictionaryCategory.MYTHOLOGY, difficulty: DictionaryDifficulty.HARD },
  { word: 'сфинкс', category: DictionaryCategory.MYTHOLOGY, difficulty: DictionaryDifficulty.HARD },
  { word: 'амулет', category: DictionaryCategory.MYTHOLOGY, difficulty: DictionaryDifficulty.MEDIUM },
  { word: 'марка', category: DictionaryCategory.BRANDS, difficulty: DictionaryDifficulty.EASY },
  { word: 'логотип', category: DictionaryCategory.BRANDS, difficulty: DictionaryDifficulty.MEDIUM },
  { word: 'витрина', category: DictionaryCategory.BRANDS, difficulty: DictionaryDifficulty.EASY },
  { word: 'каталог', category: DictionaryCategory.BRANDS, difficulty: DictionaryDifficulty.MEDIUM },
  { word: 'упаковка', category: DictionaryCategory.BRANDS, difficulty: DictionaryDifficulty.EASY },
  { word: 'ярлык', category: DictionaryCategory.BRANDS, difficulty: DictionaryDifficulty.MEDIUM },
  { word: 'слоган', category: DictionaryCategory.BRANDS, difficulty: DictionaryDifficulty.MEDIUM },
  { word: 'вывеска', category: DictionaryCategory.BRANDS, difficulty: DictionaryDifficulty.EASY },
  { word: 'лицензия', category: DictionaryCategory.BRANDS, difficulty: DictionaryDifficulty.HARD },
  { word: 'франшиза', category: DictionaryCategory.BRANDS, difficulty: DictionaryDifficulty.HARD }
];

function normalizeWord(word: string): string {
  return word.trim().toLowerCase().replaceAll('ё', 'е').replace(/\s+/g, ' ');
}

function assertUniqueWords(words: SeedWord[]): void {
  const normalizedWords = words.map((entry) => normalizeWord(entry.word));
  const uniqueWords = new Set(normalizedWords);

  if (uniqueWords.size !== normalizedWords.length) {
    throw new Error('Seed dictionary contains duplicate normalized words');
  }
}

async function main(): Promise<void> {
  assertUniqueWords(seedWords);

  const dictionary = await prisma.dictionary.upsert({
    where: { code: 'general' },
    update: {
      name: 'Общий',
      description: 'Технический базовый словарь для разработки MVP',
      language: 'ru',
      enabled: true
    },
    create: {
      code: 'general',
      name: 'Общий',
      description: 'Технический базовый словарь для разработки MVP',
      language: 'ru',
      enabled: true
    }
  });

  await prisma.dictionaryWord.deleteMany({
    where: { dictionaryId: dictionary.id }
  });

  const data: Prisma.DictionaryWordCreateManyInput[] = seedWords.map((entry) => ({
    dictionaryId: dictionary.id,
    word: entry.word,
    normalizedWord: normalizeWord(entry.word),
    category: entry.category,
    difficulty: entry.difficulty,
    enabled: true
  }));

  await prisma.dictionaryWord.createMany({
    data,
    skipDuplicates: true
  });

  console.log(`Seeded ${data.length} words into dictionary "${dictionary.code}".`);
}

main()
  .catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
