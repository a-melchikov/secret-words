import type { DictionaryCategory, DictionaryDifficulty } from '../api/rooms';

export const dictionaryCategoryLabels: Record<DictionaryCategory, string> = {
  GENERAL: 'Общие слова',
  ANIMALS: 'Животные',
  PLACES: 'Места',
  FOOD: 'Еда',
  SPORT: 'Спорт',
  CINEMA: 'Кино',
  LITERATURE: 'Литература',
  HISTORY: 'История',
  SCIENCE: 'Наука',
  IT: 'IT',
  MYTHOLOGY: 'Мифология',
  BRANDS: 'Бренды'
};

export const dictionaryDifficultyLabels: Record<DictionaryDifficulty, string> = {
  EASY: 'Лёгкая',
  MEDIUM: 'Средняя',
  HARD: 'Сложная'
};

export function roomStatusLabel(status: string): string {
  if (status === 'LOBBY') {
    return 'Лобби';
  }

  if (status === 'IN_PROGRESS') {
    return 'Идёт игра';
  }

  if (status === 'FINISHED') {
    return 'Завершена';
  }

  return 'Недоступна';
}

export function revealLimitLabel(limitSeconds: number | null): string {
  return limitSeconds ? `${limitSeconds} сек. на открытие` : 'Без ограничения времени';
}
