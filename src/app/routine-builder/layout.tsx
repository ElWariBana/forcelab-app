// Authenticated segment: it reads the session, so navigation into it may block.
export const instant = false;

export default function RoutineBuilderLayout({ children }: { children: React.ReactNode }) {
  return children;
}
