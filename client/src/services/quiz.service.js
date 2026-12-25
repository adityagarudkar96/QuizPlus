import { api } from "./api";

export async function listQuizzes() {
  const { data } = await api.get("/quizzes");
  return data.data.quizzes;
}

export async function getQuizById(quizId) {
  const { data } = await api.get(`/quizzes/${quizId}`);
  return data.data.quiz;
}

export async function createQuiz(payload) {
  const { data } = await api.post("/quizzes", payload);
  return data.data.quiz;
}

export async function updateQuiz(quizId, payload) {
  const { data } = await api.put(`/quizzes/${quizId}`, payload);
  return data.data.quiz;
}

export async function deleteQuiz(quizId) {
  const { data } = await api.delete(`/quizzes/${quizId}`);
  return data.data.quiz;
}
