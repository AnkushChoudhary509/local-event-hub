import axios from 'axios';
import { compressImage } from '../utils/compressImage';

export const API_BASE_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api';

const api = axios.create({ baseURL: API_BASE_URL });

api.interceptors.request.use((config) => {
  const token = localStorage.getItem('leh_token');
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

// Compresses an image in the browser, uploads it (multipart) to the API where
// Multer receives it and it is stored in MongoDB, and returns a relative path
// (e.g. "/api/images/<id>"). Resolve it for display with utils/imageUrl.js.
export async function uploadImage(file) {
  const compressed = await compressImage(file);
  const formData = new FormData();
  formData.append('image', compressed, file.name.replace(/\.\w+$/, '') + (compressed.type === 'image/jpeg' ? '.jpg' : ''));
  const res = await api.post('/images', formData);
  return res.data.imageUrl;
}

export default api;
