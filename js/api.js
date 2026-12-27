const TOKEN_KEY = 'monitor_token';
const getToken = () => sessionStorage.getItem(TOKEN_KEY);

const ERROR_MESSAGES = {
  400: 'درخواست نامعتبر است. مقادیر فرم را بررسی کنید.',
  401: 'نام کاربری یا گذرواژه نادرست است.',
  404: 'آدرس مورد نظر پیدا نشد.',
  415: 'سرور قالب درخواست را نپذیرفت.',
  500: 'خطای داخلی سرور. کمی بعد دوباره تلاش کنید.',
};

// همهٔ درخواست‌ها از این تابع می‌گذرند. در صورت خطا، Error با پیام فارسی پرتاب می‌شود.
async function request(path, { method = 'GET', body, auth = true } = {}) {
  const headers = {};
  const token = getToken();
  if (body) headers['Content-Type'] = 'application/json';
  if (auth) headers.Authorization = `Bearer ${token}`;

  let response;
  try {
    response = await fetch(API_BASE_URL + path, { method, headers, body: body && JSON.stringify(body) });
  } catch {
    throw new Error('ارتباط با سرور برقرار نشد. اتصال شبکه و اجرای سرور را بررسی کنید.');
  }

  // پاسخ درخواستی که متعلق به نشست قبلی است نادیده گرفته می‌شود.
  if (auth && token !== getToken()) throw new Error('');

  if (response.status === 401 && auth) {
    logout('نشست شما معتبر نیست. دوباره وارد شوید.');
    throw new Error('');
  }

  const data = await response.json().catch(() => null);
  if (!response.ok) {
    if (response.status === 409) {
      throw new Error(data?.code === 'url_limit_reached'
        ? 'به سقف ۲۰ آدرس رسیده‌اید.'
        : 'این نام کاربری قبلاً ثبت شده است.');
    }
    throw new Error(ERROR_MESSAGES[response.status] || `خطای سرور (${response.status})`);
  }
  if (data === null) throw new Error('پاسخ سرور قابل خواندن نیست.');
  return data;
}
