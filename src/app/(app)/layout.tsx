import type { ReactNode } from "react";
import { ProjectProvider } from "@/components/project";

// The app screens share one project, so moving between them keeps the photo
// and the pipeline result. /lab is outside this group and has its own state.
export default function AppLayout({ children }: { children: ReactNode }) {
  return <ProjectProvider>{children}</ProjectProvider>;
}
