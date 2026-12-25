import { AppError } from "../utils/AppError.js";

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const MIN_NAME_LENGTH = 2;
export const MAX_NAME_LENGTH = 50;
export const MIN_PASSWORD_LENGTH = 8;
export const MAX_PASSWORD_BYTES = 72;

export function normalizeEmail(email) {
  if (typeof email !== "string") {
    return "";
  }
  return email.trim().toLowerCase();
}

export function validateRegisterInput(body = {}) {
  const { name, email, password } = body;

  if (typeof name !== "string") {
    throw new AppError("Name is required", 400, "INVALID_NAME");
  }
  const trimmedName = name.trim();
  if (trimmedName.length < MIN_NAME_LENGTH || trimmedName.length > MAX_NAME_LENGTH) {
    throw new AppError(
      `Name must be between ${MIN_NAME_LENGTH} and ${MAX_NAME_LENGTH} characters`,
      400,
      "INVALID_NAME"
    );
  }

  const normalizedEmail = normalizeEmail(email);
  if (!normalizedEmail || !EMAIL_REGEX.test(normalizedEmail)) {
    throw new AppError("Please provide a valid email address", 400, "INVALID_EMAIL");
  }

  if (typeof password !== "string") {
    throw new AppError("Password is required", 400, "INVALID_PASSWORD");
  }
  if (password.length < MIN_PASSWORD_LENGTH) {
    throw new AppError(
      `Password must be at least ${MIN_PASSWORD_LENGTH} characters`,
      400,
      "INVALID_PASSWORD"
    );
  }
  if (Buffer.byteLength(password, "utf8") > MAX_PASSWORD_BYTES) {
    throw new AppError(
      `Password must not exceed ${MAX_PASSWORD_BYTES} UTF-8 bytes`,
      400,
      "INVALID_PASSWORD"
    );
  }

  return {
    name: trimmedName,
    email: normalizedEmail,
    password,
  };
}

export function validateLoginInput(body = {}) {
  const { email, password } = body;

  const normalizedEmail = normalizeEmail(email);
  if (!normalizedEmail || !EMAIL_REGEX.test(normalizedEmail)) {
    throw new AppError("Invalid email or password", 401, "INVALID_CREDENTIALS");
  }

  if (typeof password !== "string" || password.length === 0) {
    throw new AppError("Invalid email or password", 401, "INVALID_CREDENTIALS");
  }

  return {
    email: normalizedEmail,
    password,
  };
}
