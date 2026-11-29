export async function api(path) {
  const res = await fetch(path, {
    headers: { Accept: 'application/json' },
    cache: 'no-store',
  });
  if (!res.ok) {
    let message = '请求失败（HTTP ' + res.status + '）';
    try {
      const body = await res.json();
      if (body && typeof body.error === 'string') message = body.error;
    } catch (_) {
      /* 保留默认错误信息 */
    }
    throw new Error(message);
  }
  return res.json();
}
