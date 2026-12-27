const $ = (selector) => document.querySelector(selector);
const STATUS_LABELS = { pending: 'در انتظار بررسی', up: 'در دسترس (up)', down: 'خارج از دسترس (down)' };
let selectedId = null;

const formatTime = (iso) => new Date(iso).toLocaleString('fa-IR', { timeZone: 'UTC' }) + ' UTC';

function showMessage(text, isError = false) {
  const box = $('#message');
  box.textContent = text;
  box.className = isError ? 'error' : '';
  box.hidden = !text;
}

const showError = (error) => { if (error.message) showMessage(error.message, true); };

// هنگام ارسال فرم، دکمه غیرفعال می‌شود تا درخواست تکراری فرستاده نشود.
function onSubmit(form, handler) {
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const button = event.submitter || form.querySelector('button');
    button.disabled = true;
    showMessage('در حال ارسال…');
    try {
      await handler(Object.fromEntries(new FormData(form)));
    } catch (error) {
      showError(error);
    }
    button.disabled = false;
  });
}

function showView() {
  const loggedIn = Boolean(getToken());
  $('#auth').hidden = loggedIn;
  $('#dashboard').hidden = !loggedIn;
  $('#logout').hidden = !loggedIn;
  if (loggedIn) loadUrls();
}

function logout(message = 'از حساب خارج شدید.') {
  sessionStorage.removeItem(TOKEN_KEY);
  selectedId = null;
  $('#urls').replaceChildren();
  $('#details').hidden = true;
  document.querySelectorAll('form').forEach((form) => form.reset());
  showView();
  showMessage(message);
}

/* ---------- فهرست آدرس‌ها ---------- */

function renderUrl(item) {
  const li = $('#url-item').content.firstElementChild.cloneNode(true);
  li.dataset.id = item.id;
  li.className = item.status;

  const link = li.querySelector('a');
  link.textContent = item.url;
  if (/^https?:\/\//.test(item.url)) link.href = item.url;
  li.querySelector('.badge').textContent = STATUS_LABELS[item.status];

  const lastCheck = item.last_checked_at
    ? `آخرین بررسی: ${formatTime(item.last_checked_at)}، کد وضعیت: ${item.last_status_code ?? 'بدون پاسخ HTTP'}`
    : 'هنوز بررسی‌ای انجام نشده است';
  li.querySelector('.info').textContent = `${lastCheck}، خطاهای متوالی: ${item.consecutive_failures}`;

  const form = li.querySelector('form');
  form.elements.interval_seconds.value = item.interval_seconds;
  form.elements.failure_threshold.value = item.failure_threshold;
  onSubmit(form, async (values) => {
    const updated = await request(`/urls/${item.id}`, {
      method: 'PATCH',
      body: {
        interval_seconds: Number(values.interval_seconds),
        failure_threshold: Number(values.failure_threshold),
      },
    });
    li.replaceWith(renderUrl(updated));
    showMessage(`ذخیره شد: بازه ${updated.interval_seconds} ثانیه، آستانه ${updated.failure_threshold}`);
  });

  li.querySelector('.show').addEventListener('click', () => selectUrl(item));
  return li;
}

async function loadUrls() {
  const state = $('#list-state');
  state.textContent = 'در حال بارگذاری…';
  $('#refresh').disabled = true;
  try {
    const items = await request('/urls');
    $('#urls').replaceChildren(...items.map(renderUrl));
    state.textContent = items.length ? '' : 'هنوز آدرسی ثبت نکرده‌اید. از فرم بالا اولین آدرس را ثبت کنید.';
  } catch (error) {
    state.textContent = error.message && 'دریافت فهرست ناموفق بود.';
    showError(error);
  }
  $('#refresh').disabled = false;
}

/* ---------- آمار و هشدارها ---------- */

function selectUrl(item) {
  selectedId = item.id;
  $('#details').hidden = false;
  $('#selected').textContent = item.url;
  $('#stats').replaceChildren();
  $('#stats-form').elements.date.value = new Date().toISOString().slice(0, 10);
  $('#details').scrollIntoView();
  $('#stats-form').requestSubmit();
  loadAlerts(item.id);
}

function element(tag, text, className = '') {
  const node = document.createElement(tag);
  node.textContent = text;
  node.className = className;
  return node;
}

function renderStats(stats) {
  const nodes = [element('p', `تاریخ ${stats.date}، کل بررسی‌ها: ${stats.total_checks}`)];
  if (stats.total_checks === 0) {
    nodes.push(element('p', 'در این روز داده‌ای ثبت نشده است.'));
  } else {
    for (const [label, count, kind] of [
      ['موفق', stats.successful_checks, 'bar'],
      ['ناموفق', stats.failed_checks, 'bar failed'],
    ]) {
      const bar = element('div', '', kind);
      bar.style.width = `${(count / stats.total_checks) * 100}%`;
      nodes.push(element('span', `${label}: ${count}`), bar);
    }
  }
  $('#stats').replaceChildren(...nodes);
}

async function loadAlerts(id) {
  const box = $('#alerts');
  box.textContent = 'در حال بارگذاری…';
  try {
    const alerts = await request(`/urls/${id}/alerts`);
    if (id !== selectedId) return;
    box.replaceChildren(...alerts.map((alert) => element('p',
      `${formatTime(alert.created_at)}: تعداد خطا ${alert.failure_count}، آستانه در زمان هشدار ${alert.failure_threshold}`)));
    if (!alerts.length) box.textContent = 'هشداری برای این آدرس ثبت نشده است.';
  } catch (error) {
    if (id !== selectedId) return;
    box.textContent = error.message;
  }
}

/* ---------- رویدادها ---------- */

onSubmit($('#register-form'), async (values) => {
  const user = await request('/users', { method: 'POST', body: values, auth: false });
  $('#register-form').reset();
  showMessage(`حساب «${user.username}» ساخته شد. اکنون وارد شوید.`);
});

onSubmit($('#login-form'), async (values) => {
  const data = await request('/login', { method: 'POST', body: values, auth: false });
  sessionStorage.setItem(TOKEN_KEY, data.access_token);
  $('#login-form').reset();
  showMessage('');
  showView();
});

onSubmit($('#create-form'), async (values) => {
  const created = await request('/urls', {
    method: 'POST',
    body: {
      url: values.url,
      interval_seconds: Number(values.interval_seconds),
      failure_threshold: Number(values.failure_threshold),
    },
  });
  $('#urls').append(renderUrl(created));
  $('#list-state').textContent = '';
  $('#create-form').reset();
  showMessage(`ثبت شد: ${created.url} (شناسه ${created.id}، ${STATUS_LABELS[created.status]})`);
});

onSubmit($('#stats-form'), async ({ date }) => {
  const id = selectedId;
  $('#stats').textContent = 'در حال بارگذاری…';
  try {
    const stats = await request(`/urls/${id}/statistics?date=${date}`);
    if (id !== selectedId) return;
    renderStats(stats);
    showMessage('');
  } catch (error) {
    $('#stats').textContent = '';
    throw error;
  }
});

$('#logout').addEventListener('click', () => logout());
$('#refresh').addEventListener('click', () => { showMessage(''); loadUrls(); });
showView();
