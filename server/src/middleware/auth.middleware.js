import mongoose from "mongoose";
import { User } from "../models/User.js";
import { AppError } from "../utils/AppError.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { AUTH_COOKIE_NAME, verifyAuthToken } from "../utils/jwt.js";

export const requireAuth = asyncHandler(async (req, _res, next) => {
  const token = req.cookies?.[AUTH_COOKIE_NAME];
  if (!token) {
    throw new AppError("Authentication required", 401, "UNAUTHORIZED");
  }

  let payload;
  try {
    payload = verifyAuthToken(token);
  } catch {
    throw new AppError("Authentication required", 401, "UNAUTHORIZED");
  }

  const userId = payload?.sub;
  if (!userId || !mongoose.isValidObjectId(userId)) {
    throw new AppError("Authentication required", 401, "UNAUTHORIZED");
  }

  const user = await User.findById(userId);
  if (!user) {
    throw new AppError("Authentication required", 401, "UNAUTHORIZED");
  }

  req.user = user;
  next();
});
