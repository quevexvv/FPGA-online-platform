const status = document.querySelector('#status');
const login = document.querySelector('#login');
const logout = document.querySelector('#logout');
const accounts = document.querySelector('#accounts');
const roles = { student: 'Студент', teacher: 'Преподаватель' };
const pageSize = 50;

function announce(message, error = false) {
  status.textContent = message;
  status.toggleAttribute('data-error', error);
}

async function request(path, { method = 'GET', body, csrf } = {}) {
  const headers = {};
  if (body) headers['Content-Type'] = 'application/json';
  if (csrf) headers['X-CSRF-Token'] = csrf;
  const response = await fetch(path, { method, headers, body: JSON.stringify(body) });
  if (!response.ok) throw response.status;
  if (response.status !== 204) return response.json();
}

function errorMessage(code, fallback) {
  if (code === 401) return 'Сеанс завершён. Войдите снова.';
  if (code === 403) return 'Для этого действия нужны права локального администратора.';
  if (code === 409) return 'Права этой записи изменились. Обновите список.';
  return fallback;
}

async function withCsrf(path, options) {
  const { csrf_token } = await request('/auth/csrf');
  return request(path, { ...options, csrf: csrf_token });
}

login.addEventListener('submit', async (event) => {
  event.preventDefault();
  const submit = event.submitter;
  submit.disabled = true;
  announce('Выполняется вход…');
  try {
    try {
      await request('/auth/login', {
        method: 'POST',
        body: Object.fromEntries(new FormData(login)),
      });
    } finally {
      login.elements.password.value = '';
    }
    await request('/admin/users?limit=1');
    location.replace('/admin/');
  } catch (code) {
    announce(
      code === 401 ? 'Проверьте почту и пароль.' : errorMessage(code, 'Вход не удался.'),
      true,
    );
    submit.disabled = false;
  }
});

logout.addEventListener('click', async () => {
  logout.disabled = true;
  try {
    await withCsrf('/auth/logout', { method: 'POST' });
    location.replace('/admin/login');
  } catch (code) {
    if (code === 401) location.replace('/admin/login');
    else announce(errorMessage(code, 'Не удалось выйти. Попробуйте ещё раз.'), true);
    logout.disabled = false;
  }
});

function accountRow(account) {
  const row = document.querySelector('#account-row').content.cloneNode(true);
  row.querySelector('strong').textContent = account.full_name;
  row.querySelector('.email').textContent = account.email;
  const role = row.querySelector('.role');
  const action = row.querySelector('button');
  const managed = row.querySelector('.managed');
  function showRole() {
    const text = roles[account.role];
    role.textContent = account.local_admin ? `${text}, администратор` : text;
    action.textContent = account.role === 'student' ? 'Выдать роль' : 'Отозвать роль';
    action.classList.toggle('primary', account.role === 'student');
    action.setAttribute(
      'aria-label',
      `${action.textContent} преподавателя для ${account.full_name}`,
    );
    action.hidden = account.local_admin;
    managed.hidden = !account.local_admin;
  }
  showRole();
  action.addEventListener('click', async () => {
    const nextRole = account.role === 'student' ? 'teacher' : 'student';
    action.disabled = true;
    announce('Роль обновляется…');
    try {
      Object.assign(
        account,
        await withCsrf(`/admin/users/${account.id}/role`, {
          method: 'PATCH',
          body: { role: nextRole },
        }),
      );
      showRole();
      announce(`${account.full_name} — ${roles[account.role]}.`);
    } catch (code) {
      announce(errorMessage(code, 'Роль не обновлена. Попробуйте ещё раз.'), true);
    } finally {
      action.disabled = false;
    }
  });
  return row;
}

async function loadAccounts() {
  logout.hidden = false;
  announce('Загружаем учётные записи…');
  const page = Number(new URLSearchParams(location.search).get('page')) || 1;
  const current =
    Number.isSafeInteger(page) && page > 0 && page <= Math.floor(2 ** 31 / pageSize) ? page : 1;
  try {
    const users = await request(
      `/admin/users?limit=${pageSize + 1}&offset=${(current - 1) * pageSize}`,
    );
    document.querySelector('tbody').replaceChildren(...users.slice(0, pageSize).map(accountRow));
    accounts.hidden = false;
    document.querySelector('#account-table').hidden = !users.length;
    document.querySelector('#page').textContent = `Страница ${current}`;
    const previous = document.querySelector('#previous');
    const next = document.querySelector('#next');
    previous.hidden = current === 1;
    previous.href = `?page=${current - 1}`;
    next.hidden = users.length <= pageSize;
    next.href = `?page=${current + 1}`;
    document.querySelector('nav').hidden = previous.hidden && next.hidden;
    announce(users.length ? '' : 'На этой странице нет учётных записей.');
  } catch (code) {
    if (code === 401) location.replace('/admin/login');
    else announce(errorMessage(code, 'Список не загрузился. Обновите страницу.'), true);
  }
}

if (location.pathname === '/admin/login') {
  document.body.classList.add('sign-in');
  login.hidden = false;
  announce('Войдите под учётной записью локального администратора.');
} else {
  loadAccounts();
}
