import { formatUser, loginUser, registerUser } from "../services/auth.service.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import {
  AUTH_COOKIE_NAME,
  getAuthClearCookieOptions,
  getAuthCookieOptions,
  signAuthToken,
} from "../utils/jwt.js";
import { sendSuccess } from "../utils/response.js";
import { validateLoginInput, validateRegisterInput } from "../validators/auth.validator.js";

export const register = asyncHandler(async (req, res) => {
  const input = validateRegisterInput(req.body);
  const user = await registerUser(input);
  const token = signAuthToken(user.id);

  res.cookie(AUTH_COOKIE_NAME, token, getAuthCookieOptions());

  return sendSuccess(res, 201, "Registration successful", { user });
});

export const login = asyncHandler(async (req, res) => {
  const input = validateLoginInput(req.body);
  const user = await loginUser(input);
  const token = signAuthToken(user.id);

  res.cookie(AUTH_COOKIE_NAME, token, getAuthCookieOptions());

  return sendSuccess(res, 200, "Login successful", { user });
});

export const me = asyncHandler(async (req, res) => {
  return sendSuccess(res, 200, "Authenticated host retrieved", {
    user: formatUser(req.user),
  });
});

export const logout = asyncHandler(async (_req, res) => {
  res.clearCookie(AUTH_COOKIE_NAME, getAuthClearCookieOptions());

  return sendSuccess(res, 200, "Logout successful", {});
});
