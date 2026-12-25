import { Router } from "express";
import { getMongoStatus, isMongoConnected } from "../config/db.js";
import { getRedisStatus, isRedisReady } from "../config/redis.js";

const router = Router();

router.get("/", (_req, res) => {
  const mongoConnected = isMongoConnected();
  const redisConnected = isRedisReady();

  let status = "unavailable";
  let httpStatus = 503;
  let success = false;
  let message = "Required database service is unavailable";

  if (mongoConnected && redisConnected) {
    status = "ok";
    httpStatus = 200;
    success = true;
    message = "All services are healthy";
  } else if (mongoConnected && !redisConnected) {
    status = "degraded";
    httpStatus = 503;
    success = false;
    message = "Server is running in degraded mode (Redis unavailable)";
  }

  return res.status(httpStatus).json({
    success,
    message,
    data: {
      status,
      services: {
        mongodb: getMongoStatus(),
        redis: getRedisStatus(),
      },
      timestamp: new Date().toISOString(),
    },
  });
});

export default router;
