import { MOCK_USERS, MOCK_COURSES, MOCK_SKILLS } from "../store/jsonStore.js";

export const getUsersList = () =>
  MOCK_USERS.map((u) => ({ ...u, isInstructor: u.role === "instructor" }));

export const getUserById = (id) => {
  const found = MOCK_USERS.find((u) => u._id === id);
  if (!found) {
    return {
      _id: id || "",
      name: "Unknown User",
      role: "student",
      isInstructor: false,
      avatarUrl: "",
    };
  }
  return { ...found, isInstructor: found.role === "instructor" };
};

export const getCoursesList = () => MOCK_COURSES;

export const getCourseById = (id) =>
  MOCK_COURSES.find((c) => c._id === id) || null;

export const getSkillsList = () => MOCK_SKILLS;

export const getSkillById = (id) =>
  MOCK_SKILLS.find((s) => s._id === id) || null;

export const getSkillsByIds = (ids = []) =>
  ids.map((id) => getSkillById(id)).filter(Boolean);