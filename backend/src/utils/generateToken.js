import jwt from "jsonwebtoken";
import { config } from "../config/env.js";

/**
 * Shared cookie attributes so login/register and logout match across dev and HTTPS deploys.
 */
export function getJwtCookieOptions() {
  return {
    httpOnly: true, // Prevents client-side JS from reading the cookie (anti-XSS)
    secure: config.cookieSecure, // HTTPS only in production
    sameSite: config.cookieSameSite // "none" for cross-origin production deploys, "lax" in dev
  };
}

export function generateTokenAndSetCookie(res, userId) {
  const token = jwt.sign({ id: userId }, config.jwtSecret, {
    expiresIn: "30d"
  });

  res.cookie("jwt", token, {
    ...getJwtCookieOptions(),
    maxAge: 30 * 24 * 60 * 60 * 1000 // 30 days in milliseconds
  });

  return token;
}
