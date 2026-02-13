import axios from "axios";

const API = process.env.REACT_APP_BACKEND_URL;

const api = axios.create({
  baseURL: `${API}/api`,
  headers: {
    "Content-Type": "application/json"
  }
});

// Add auth token to requests
api.interceptors.request.use((config) => {
  const token = localStorage.getItem("token");
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

// Handle auth errors
api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401) {
      localStorage.removeItem("token");
      localStorage.removeItem("user");
      window.location.href = "/";
    }
    return Promise.reject(error);
  }
);

// Auth API
export const authApi = {
  googleLogin: (data) => api.post("/auth/google", data),
  getMe: () => api.get("/auth/me"),
  logout: () => api.post("/auth/logout")
};

// Photos API
export const photosApi = {
  getPhotos: (params) => api.get("/photos", { params }),
  searchPhotos: (params) => api.get("/photos/search", { params }),
  getPhoto: (id) => api.get(`/photos/${id}`),
  updatePhoto: (id, data) => api.patch(`/photos/${id}`, data),
  deletePhoto: (id, permanent = false) => 
    api.delete(`/photos/${id}`, { params: { permanent } }),
  restorePhoto: (id) => api.post(`/photos/${id}/restore`),
  getStats: () => api.get("/photos/stats"),
  getTimeline: () => api.get("/photos/timeline"),
  getTrash: (params) => api.get("/photos/trash/list", { params }),
  emptyTrash: () => api.delete("/photos/trash/empty"),
  uploadPhoto: (file) => {
    const formData = new FormData();
    formData.append("file", file);
    return api.post("/photos/upload", formData, {
      headers: { "Content-Type": "multipart/form-data" }
    });
  }
};

// Sync API
export const syncApi = {
  startSync: () => api.post("/sync/start"),
  getStatus: () => api.get("/sync/status"),
  stopSync: () => api.post("/sync/stop")
};

// Duplicates API
export const duplicatesApi = {
  analyze: (threshold = 0.85) => 
    api.post("/duplicates/analyze", null, { params: { threshold } }),
  getStatus: () => api.get("/duplicates/status"),
  getGroups: (params) => api.get("/duplicates/groups", { params }),
  cleanup: (data) => api.post("/duplicates/cleanup", data),
  dismissGroup: (groupId) => api.delete(`/duplicates/groups/${groupId}`)
};

export default api;
