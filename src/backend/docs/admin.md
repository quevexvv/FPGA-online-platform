# Локальное управление ролями

После миграций и регистрации оператора выполните на сервере:

```sh
python -m app.modules.admin.grant operator@example.com
uvicorn app.modules.admin.local:app --host 127.0.0.1 --port 8001 --no-proxy-headers
```

Открывайте локальный Swagger на `http://127.0.0.1:8001/docs`. Войдите через
`POST /auth/login`, получите список через `GET /admin/users`.
Для `PATCH /admin/users/{id}/role` передайте `{"role":"teacher"}` или
`{"role":"student"}` и заголовок `X-CSRF-Token` из ответа входа.
Изменение применяется к уже открытым сессиям со следующего запроса.

Публичный прокси направляйте только на обычное приложение `app.main:app`.
Порт 8001 доступен на loopback. Административное полномочие хранится отдельно
от учебной роли. Для отзыва используйте ту же локальную команду с `--revoke`.
