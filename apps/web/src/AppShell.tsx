import { cn, focusRing, ThemeToggle } from "@vitavision/ui";
import { CalendarRange, FolderGit2, ListTodo, Network, Settings as SettingsIcon, Sun } from "lucide-react";
import type { ComponentType } from "react";
import { NavLink, Outlet } from "react-router";

import { THEME_KEY } from "./lib/theme.ts";

interface NavItem {
  to: string;
  label: string;
  icon: ComponentType<{ className?: string }>;
}

const NAV: NavItem[] = [
  { to: "/", label: "Today", icon: Sun },
  { to: "/repos", label: "Repos", icon: FolderGit2 },
  { to: "/ecosystem", label: "Ecosystem", icon: Network },
  { to: "/weekly", label: "Weekly", icon: CalendarRange },
  { to: "/queue", label: "Queue", icon: ListTodo },
];

/**
 * Phone: content scrolls under a bottom tab bar. Desktop (md+): a fixed left rail.
 * Settings lives in the rail's footer and in the phone header, not in the tab bar.
 */
export function AppShell() {
  return (
    <div className="md:flex md:min-h-dvh">
      <aside className="hidden md:flex md:w-56 md:shrink-0 md:flex-col md:border-r md:border-line md:bg-surface">
        <div className="px-5 py-5 font-mono text-sm tracking-wide text-fg-muted">navigator</div>
        <nav aria-label="Main" className="flex flex-1 flex-col gap-0.5 px-2">
          {NAV.map((item) => (
            <RailLink key={item.to} item={item} />
          ))}
        </nav>
        <div className="flex items-center justify-between border-t border-line px-3 py-3">
          <RailLink item={{ to: "/settings", label: "Settings", icon: SettingsIcon }} />
          <ThemeToggle storageKey={THEME_KEY} />
        </div>
      </aside>

      <div className="min-w-0 flex-1">
        <header className="pt-safe sticky top-0 z-10 flex items-center justify-between border-b border-line bg-ground/90 px-4 py-2 backdrop-blur md:hidden">
          <span className="font-mono text-sm tracking-wide text-fg-muted">navigator</span>
          <div className="flex items-center gap-1">
            <ThemeToggle storageKey={THEME_KEY} />
            <NavLink to="/settings" aria-label="Settings" className={cn("rounded-control p-2 text-fg-muted hover:text-fg", focusRing)}>
              <SettingsIcon className="size-4" />
            </NavLink>
          </div>
        </header>
        <main className="pb-tabbar mx-auto w-full max-w-5xl px-4 py-5 md:px-8 md:py-8 md:pb-8">
          <Outlet />
        </main>
      </div>

      <nav
        aria-label="Main"
        className="fixed inset-x-0 bottom-0 z-10 border-t border-line bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden"
      >
        <ul className="grid grid-cols-5">
          {NAV.map(({ to, label, icon: Icon }) => (
            <li key={to}>
              <NavLink
                to={to}
                end={to === "/"}
                className={({ isActive }) =>
                  cn(
                    "flex h-16 flex-col items-center justify-center gap-1 text-[11px]",
                    focusRing,
                    isActive ? "text-signal" : "text-fg-muted",
                  )
                }
              >
                <Icon className="size-5" />
                {label}
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  );
}

function RailLink({ item: { to, label, icon: Icon } }: { item: NavItem }) {
  return (
    <NavLink
      to={to}
      end={to === "/"}
      className={({ isActive }) =>
        cn(
          "flex items-center gap-3 rounded-control px-3 py-2 text-sm",
          focusRing,
          isActive ? "bg-raised font-medium text-fg" : "text-fg-muted hover:bg-raised/60 hover:text-fg",
        )
      }
    >
      <Icon className="size-4" />
      {label}
    </NavLink>
  );
}
