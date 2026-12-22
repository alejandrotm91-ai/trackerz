import { Member, Project } from "../types";

export const INITIAL_PROJECT: Project = {
  id: "PROJ-OBRA-01",
  name: "PTAR Merinos & EBAR Progreso",
  code: "PTAR-EBAR-2026",
  location: "Planta de Tratamiento y Estación de Bombeo",
  description: "Proyecto de ingeniería, adquisiciones y construcción de PTAR Merinos & EBAR Progreso. Seguimiento de ruta crítica para reuniones de obra.",
  startDate: "2026-08-01",
  targetEndDate: "2026-12-15",
  phases: [
    "Ingenieria",
    "Compras",
    "Fabricacion",
    "Flete",
  ],
  budgetHours: 1200,
};

export const NO_USER_MEMBER: Member = {
  id: "MEM-NONE",
  name: "Sin usuario",
  email: "",
  role: "Sin usuario",
  phone: "",
  avatarColor: "bg-slate-400",
  initials: "SU",
  isOnline: false,
};
