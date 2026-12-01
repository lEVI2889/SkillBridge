import fs from "fs";
import path from "path";
import crypto from "crypto";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DB_FILE = path.join(__dirname, "db.json");

// Generates a valid 24-character hex ID (100% compatible with MongoDB ObjectId later)
export const generateId = () => crypto.randomBytes(12).toString("hex");

// Mock data representing your teammates' modules
export const MOCK_USERS = [
  {
    _id: "660000000000000000000101",
    name: "Alex Rivera",
    role: "student",
    avatarUrl: "",
  },
  {
    _id: "660000000000000000000102",
    name: "Maya Chen",
    role: "student",
    avatarUrl: "",
  },
  {
    _id: "660000000000000000000103",
    name: "Dr. Sarah Lin",
    role: "instructor",
    avatarUrl: "",
  },
];

export const MOCK_COURSES = [
  {
    _id: "660000000000000000000201",
    title: "Full-Stack MERN Development",
    code: "CS-301",
  },
  {
    _id: "660000000000000000000202",
    title: "Database Design with MongoDB",
    code: "CS-204",
  },
  {
    _id: "660000000000000000000203",
    title: "Modern UI Engineering with Tailwind",
    code: "FE-110",
  },
];

export const MOCK_SKILLS = [
  { _id: "660000000000000000000301", name: "JavaScript" },
  { _id: "660000000000000000000302", name: "React" },
  { _id: "660000000000000000000303", name: "Node.js" },
  { _id: "660000000000000000000304", name: "MongoDB" },
  { _id: "660000000000000000000305", name: "TailwindCSS" },
  { _id: "660000000000000000000306", name: "REST APIs" },
];

const INITIAL_DATA = {
  threads: [
    {
      _id: "660000000000000000001001",
      title: "How should we structure Express routes for modular team projects?",
      body: "Our team has 4 members working on different modules. Should we put every route in one index.js file or split them into separate feature routers?",
      category: "course",
      courseId: "660000000000000000000201",
      skillId: null,
      skillTags: ["660000000000000000000303", "660000000000000000000306"],
      authorId: "660000000000000000000101",
      acceptedReplyId: "660000000000000000002002",
      upvoteCount: 2,
      replyCount: 2,
      isEdited: false,
      createdAt: "2026-11-28T09:30:00.000Z",
      updatedAt: "2026-11-28T09:30:00.000Z",
    },
    {
      _id: "660000000000000000001002",
      title: "Best way to sync React filters with URL query parameters?",
      body: "I want users to share filtered discussion links like /discussions?category=skill&skillId=123. Is useSearchParams from react-router-dom enough?",
      category: "skill",
      courseId: null,
      skillId: "660000000000000000000302",
      skillTags: ["660000000000000000000301", "660000000000000000000302"],
      authorId: "660000000000000000000102",
      acceptedReplyId: null,
      upvoteCount: 1,
      replyCount: 1,
      isEdited: false,
      createdAt: "2026-11-29T14:15:00.000Z",
      updatedAt: "2026-11-29T14:15:00.000Z",
    },
    {
      _id: "660000000000000000001003",
      title: "Welcome to the General Discussion Board!",
      body: "Introduce yourself, share study resources, or ask general questions about the platform here.",
      category: "general",
      courseId: null,
      skillId: null,
      skillTags: ["660000000000000000000305"],
      authorId: "660000000000000000000103",
      acceptedReplyId: null,
      upvoteCount: 1,
      replyCount: 0,
      isEdited: false,
      createdAt: "2026-11-30T08:00:00.000Z",
      updatedAt: "2026-11-30T08:00:00.000Z",
    },
  ],
  replies: [
    {
      _id: "660000000000000000002001",
      threadId: "660000000000000000001001",
      authorId: "660000000000000000000102",
      body: "We tried putting everything in one file last semester and got constant git merge conflicts. Definitely split by feature!",
      upvoteCount: 1,
      isEdited: false,
      createdAt: "2026-11-28T10:00:00.000Z",
      updatedAt: "2026-11-28T10:00:00.000Z",
    },
    {
      _id: "660000000000000000002002",
      threadId: "660000000000000000001001",
      authorId: "660000000000000000000103",
      body: "Create one express.Router() per module (for example, modules/discussions/routes/discussion.routes.js) and mount it with a single line in index.js: app.use('/api/discussions', discussionRoutes). That keeps merge conflicts near zero.",
      upvoteCount: 2,
      isEdited: false,
      createdAt: "2026-11-28T11:20:00.000Z",
      updatedAt: "2026-11-28T11:20:00.000Z",
    },
    {
      _id: "660000000000000000002003",
      threadId: "660000000000000000001002",
      authorId: "660000000000000000000103",
      body: "Yes! useSearchParams() is the cleanest approach. Read the initial filters from the URL on mount and update them with setSearchParams(next, { replace: true }) so browser back/forward stays clean.",
      upvoteCount: 1,
      isEdited: false,
      createdAt: "2026-11-29T16:00:00.000Z",
      updatedAt: "2026-11-29T16:00:00.000Z",
    },
  ],
  votes: [
    {
      _id: "660000000000000000003001",
      userId: "660000000000000000000102",
      targetType: "thread",
      targetId: "660000000000000000001001",
    },
    {
      _id: "660000000000000000003002",
      userId: "660000000000000000000103",
      targetType: "thread",
      targetId: "660000000000000000001001",
    },
    {
      _id: "660000000000000000003003",
      userId: "660000000000000000000101",
      targetType: "reply",
      targetId: "660000000000000000002002",
    },
    {
      _id: "660000000000000000003004",
      userId: "660000000000000000000102",
      targetType: "reply",
      targetId: "660000000000000000002002",
    },
    {
      _id: "660000000000000000003005",
      userId: "660000000000000000000101",
      targetType: "reply",
      targetId: "660000000000000000002001",
    },
    {
      _id: "660000000000000000003006",
      userId: "660000000000000000000101",
      targetType: "thread",
      targetId: "660000000000000000001002",
    },
    {
      _id: "660000000000000000003007",
      userId: "660000000000000000000102",
      targetType: "reply",
      targetId: "660000000000000000002003",
    },
    {
      _id: "660000000000000000003008",
      userId: "660000000000000000000101",
      targetType: "thread",
      targetId: "660000000000000000001003",
    },
  ],
};

export const readDB = () => {
  if (!fs.existsSync(DB_FILE)) {
    fs.writeFileSync(DB_FILE, JSON.stringify(INITIAL_DATA, null, 2), "utf-8");
    return structuredClone(INITIAL_DATA);
  }
  const raw = fs.readFileSync(DB_FILE, "utf-8");
  return JSON.parse(raw);
};

export const writeDB = (data) => {
  fs.writeFileSync(DB_FILE, JSON.stringify(data, null, 2), "utf-8");
};

export const resetDB = () => {
  fs.writeFileSync(DB_FILE, JSON.stringify(INITIAL_DATA, null, 2), "utf-8");
  return structuredClone(INITIAL_DATA);
};