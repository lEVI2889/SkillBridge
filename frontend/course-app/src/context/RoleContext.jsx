import { createContext, useContext, useEffect, useMemo, useState } from "react";
import { api } from "../api";

// TEMPORARY: my partners will replace this with real JWT login. Their login should populate the same req.user shape and the same useCurrentUser() hook.
const STORAGE_KEY = "skillbridge_dev_role";
const RoleContext = createContext(null);

export function RoleProvider({ children }) {
  const [personas, setPersonas] = useState([]);
  const [currentUser, setCurrentUser] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem(STORAGE_KEY)) || null;
    } catch {
      return null;
    }
  });

  useEffect(() => {
    api("/dev/personas")
      .then((data) => {
        setPersonas(data.personas || []);
        if (!currentUser && data.personas?.length) {
          const instructor = data.personas.find((persona) => persona.role === "instructor") || data.personas[0];
          setCurrentUser(instructor);
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (currentUser) {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(currentUser));
    }
  }, [currentUser]);

  const switchRole = (role) => {
    const persona = personas.find((item) => item.role === role);
    if (persona) setCurrentUser(persona);
  };

  const value = useMemo(() => ({
    currentUser,
    role: currentUser?.role || null,
    personas,
    switchRole,
  }), [currentUser, personas]);

  return <RoleContext.Provider value={value}>{children}</RoleContext.Provider>;
}

export function useCurrentUser() {
  const context = useContext(RoleContext);
  if (!context) throw new Error("useCurrentUser must be used inside RoleProvider.");
  return context;
}
