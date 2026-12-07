import { BoardSession } from '@/types';

// Демонстрационное состояние стенда до появления API
export const mockBoardSession: BoardSession = {
  status: 'busy',
  studentName: 'Иванов Иван',
  group: '8К51Т',
  endsAt: new Date(Date.now() + (12 * 60 + 45) * 1000),
};
