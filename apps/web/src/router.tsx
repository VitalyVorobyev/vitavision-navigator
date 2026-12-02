import { createBrowserRouter } from "react-router";

import { AppShell } from "./AppShell.tsx";
import { Ecosystem } from "./routes/Ecosystem.tsx";
import { Queue } from "./routes/Queue.tsx";
import { RepoDetail } from "./routes/RepoDetail.tsx";
import { Repos } from "./routes/Repos.tsx";
import { Settings } from "./routes/Settings.tsx";
import { Today } from "./routes/Today.tsx";
import { Weekly } from "./routes/Weekly.tsx";

export const router = createBrowserRouter([
  {
    element: <AppShell />,
    children: [
      { index: true, element: <Today /> },
      { path: "repos", element: <Repos /> },
      { path: "repos/:name", element: <RepoDetail /> },
      { path: "ecosystem", element: <Ecosystem /> },
      { path: "weekly", element: <Weekly /> },
      { path: "queue", element: <Queue /> },
      { path: "settings", element: <Settings /> },
    ],
  },
]);
