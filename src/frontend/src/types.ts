export type LabStatus = 'not_started' | 'in_progress' | 'passed';
export type LabBlockedReason = 'deadline' | 'previous_lab' | null;

//Данные из API (GET /labs). Имена полей совпадают с ответом сервера
export type LabKind = 'combinational' | 'sequential';

// Краткая карточка из списка
export interface LabSummary {
  id: string; // UUID, например '346674de-1837-4d21-a234-2e61a85a5701'
  title: string;
  description: string;
  kind: LabKind;
  is_demo: boolean;
  deadline: string | null; // ISO 8601, null — срок не установлен
  status: LabStatus;
  is_locked: boolean;
  blocked_reason: LabBlockedReason;
  position: number; // порядок прохождения задаёт сервер
}

export interface Assignment {
  group_id: string;
  lab_id: string;
  title: string;
  deadline: string | null;
}

export interface OpenExample {
  vector_index: number;
  reset_before: boolean;
  din: string;
  steps: number;
  expected_dout: string;
  mask: string;
}

// Полная карточка (GET /labs/{id})
export interface LabDetail extends LabSummary {
  open_examples: OpenExample[];
  statement: string;
  template: string;
  interface_description: string;
}

// Пользователь GET /auth/me

export type UserRole = 'student' | 'teacher';

export interface User {
  // Поля в точности как в ответе сервера /auth/me
  id: string;
  email: string;
  full_name: string;
  group: string | null; // учебная группа, например '8К51Т13'; у преподавателя null
  role: UserRole;
  is_active: boolean;
  created_at: string; // дата и время в формате ISO (2026-11-11T22:03:20Z)
}

// Отправленное решение (ответ POST /labs/{id}/submissions)
export interface SubmissionSummary {
  id: string;
  lab_id: string;
  created_at: string; // дата и время в UTC, например '2026-11-12T16:03:38Z'
}

// Отправленное решение вместе с кодом (GET /submissions/{id})
export type SubmissionLanguage = 'verilog' | 'systemverilog';
export interface SubmissionDetail extends SubmissionSummary {
  language: SubmissionLanguage;
  source_code: string;
}

// Статус проверки решения (GET /submissions/{id}/run).
// Имена полей как в ответе сервера
export type RunState = 'not_started' | 'queued' | 'running' | 'finished';
export type RunStage =
  'dispatch' | 'validating' | 'locking' | 'building' | 'programming' | 'testing' | 'finalizing';
export type RunResult =
  | 'passed'
  | 'mismatch'
  | 'build_error'
  | 'board_error'
  | 'invalid_input'
  | 'busy'
  | 'internal_error'
  | 'window_closed';

// Итоги по всем тестам, включая скрытые
export interface RunSummary {
  planned: number;
  executed: number;
  passed: number;
  failed: number;
}

// Один открытый тест: что подали на вход, что получили и что ожидали
export interface RunTest {
  vector_index: number;
  din: string; // вход, hex-строка из 10 бит, например '0x003'
  steps: number; // сколько тактов прошло
  dout: string; // полученный выход, hex-строка из 18 бит, например '0x00001'
  expected_dout: string; // ожидаемый выход
  mask: string; // какие биты выхода сравниваются
  match: boolean;
}

export interface RunPublicError {
  code: RunResult;
  message: string;
}

// Публичные журналы последней проверки (GET /submissions/{id}/logs)
export interface RunLogs {
  run_id: string | null;
  build: string | null;
  program: string | null;
  error: RunPublicError | null;
}

export interface RunStatus {
  submission_id: string;
  run_id: string | null; // null — проверку ещё не запускали
  state: RunState;
  queue_position: number | null;
  stage: RunStage | null;
  mode: 'hardware' | 'mock' | null;
  result_status: RunResult | null; // null, пока проверка не закончилась
  hardware_verified: boolean;
  queued_at: string | null;
  started_at: string | null;
  updated_at: string | null;
  finished_at: string | null;
  elapsed_seconds: number;
  poll_after_seconds: number | null; // через сколько секунд спросить снова; null — больше не нужно
  summary: RunSummary | null;
  tests: RunTest[];
  error: RunPublicError | null;
}

// Правила и доступность лабораторных (GET /me/labs)
export interface BookingLab {
  lab_id: string;
  title: string;
  position: number;
  deadline: string | null;
  min_minutes: number;
  max_minutes: number;
  status: LabStatus;
  blocked_reason: LabBlockedReason;
}

// Свободный интервал стенда (GET /bookings/slots)
export interface BookingSlot {
  slot_id: string;
  starts_at: string;
  ends_at: string;
  available: true;
}

// Запрос на создание брони (POST /bookings)
export interface BookingCreate {
  lab_id: string;
  slot_id: string;
  starts_at: string;
  ends_at: string;
}

// Запись о бронировании из API
export type BookingState = 'reserved' | 'active' | 'finished' | 'no_show' | 'cancelled';

export interface Booking {
  booking_id: string | null;
  lab_id: string | null;
  starts_at: string;
  ends_at: string;
  mine: boolean;
  state: BookingState;
}

// У собственной брони сервер всегда возвращает идентификаторы.
export type OwnBooking = Booking & {
  booking_id: string;
  lab_id: string;
  mine: true;
};

// Реальное состояние стенда (GET /board/status)
export interface BoardStatus {
  state: 'free' | 'busy' | 'unavailable';
  current_session: Booking | null;
  session_ends_at: string | null;
  released_at: string | null;
  updated_at: string | null;
  server_time: string;
}

export interface HistoryItem extends SubmissionSummary {
  language: SubmissionLanguage;
  is_trial: boolean;
  run_id: string | null;
  hardware_verified: boolean;
  error_code: RunResult | null;
  lab_title: string;
  run_state: RunState;
  result_status: RunResult | null;
  elapsed_seconds: number;
  open_passed: number | null;
  open_total: number | null;
  total_passed: number | null;
  total_tests: number | null;
}
export interface HistoryPageData {
  items: HistoryItem[];
  total: number;
}
