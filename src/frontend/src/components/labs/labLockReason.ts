import { LabBlockedReason } from '@/types';

// Причина приходит с сервера; фронтенд только переводит её в понятный текст.
export function labLockReason(reason: LabBlockedReason): string {
  switch (reason) {
    case 'deadline':
      return 'Срок сдачи истёк';
    case 'previous_lab':
      return 'Сначала выполните предыдущие работы';
    default:
      return 'Работа пока недоступна';
  }
}
