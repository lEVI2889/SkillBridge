import express from "express";
import { attachCurrentUser } from "../adapters/auth.adapter.js";
import {
  getMeta,
  resetDemoData,
  listThreads,
  createThread,
  getThreadDetail,
  updateThread,
  deleteThread,
  toggleAcceptedAnswer,
} from "../controllers/thread.controller.js";
import {
  createReply,
  updateReply,
  deleteReply,
} from "../controllers/reply.controller.js";
import { toggleVote } from "../controllers/vote.controller.js";

const router = express.Router();

router.use(attachCurrentUser);

// Metadata & dev helper
router.get("/meta", getMeta);
router.post("/dev/reset", resetDemoData);

// Threads CRUD & Accepted Answer
router.get("/threads", listThreads);
router.post("/threads", createThread);
router.get("/threads/:id", getThreadDetail);
router.patch("/threads/:id", updateThread);
router.delete("/threads/:id", deleteThread);
router.patch("/threads/:id/accept", toggleAcceptedAnswer);

// Replies CRUD
router.post("/threads/:threadId/replies", createReply);
router.patch("/replies/:replyId", updateReply);
router.delete("/replies/:replyId", deleteReply);

// Upvotes (threads & replies)
router.post("/votes/toggle", toggleVote);

export default router;