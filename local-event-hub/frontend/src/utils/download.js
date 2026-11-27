import api from '../api/api';

// Fetches a protected file with the login token and saves it (a plain <a href> could not send the token).
export async function downloadFile(path, fallbackName, params) {
  const res = await api.get(path, { responseType: 'blob', params });
  const cd = res.headers['content-disposition'] || '';
  const m = /filename="?([^";]+)"?/i.exec(cd);
  const url = URL.createObjectURL(res.data);
  const a = document.createElement('a');
  a.href = url;
  a.download = m ? m[1] : fallbackName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

// Errors from blob requests carry a Blob body; turn it back into the server message
export async function blobErrMsg(err) {
  try {
    const d = err?.response?.data;
    if (d instanceof Blob) return JSON.parse(await d.text()).message;
  } catch { /* ignore */ }
  return err?.response?.data?.message || err?.message || 'Download failed';
}
