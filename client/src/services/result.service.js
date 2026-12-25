import { api } from "./api";

export async function listResults({ page = 1, limit = 20 } = {}) {
  const response = await api.get("/results", {
    params: { page, limit },
  });
  return response.data.data;
}

export async function getResultById(resultId) {
  const response = await api.get(`/results/${resultId}`);
  return response.data.data.result;
}
