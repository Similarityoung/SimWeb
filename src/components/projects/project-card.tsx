import {
  ArrowUpRight,
  Component,
  Globe,
  Network,
  PanelsTopLeft,
  Workflow,
} from "lucide-react";
import { Card } from "@/components/ui/card";
import type { Project } from "@/lib/projects/types";
import { cn } from "@/lib/utils";

const projectIcons = {
  component: Component,
  "panels-top-left": PanelsTopLeft,
  network: Network,
  globe: Globe,
  workflow: Workflow,
};

export function ProjectCard({
  project,
  layout = "compact",
}: {
  project: Project;
  layout?: "compact" | "directory";
}) {
  const Icon = projectIcons[project.icon];
  const interactive = Boolean(project.href);
  const title = project.href ? (
    <a
      href={project.href}
      target="_blank"
      rel="noreferrer"
      data-card-link
      data-focus-ring="none"
      aria-label={`${project.title}, view on GitHub`}
      className="transition-colors group-hover:text-accent focus-visible:text-accent after:absolute after:inset-0 after:rounded-xl"
    >
      {project.title}
    </a>
  ) : (
    project.title
  );

  if (layout === "directory") {
    return (
      <Card
        aria-label={project.title}
        className={cn(
          "grid h-full grid-cols-[1.75rem_minmax(0,1fr)_1rem] items-start gap-x-3 gap-y-4 p-5 sm:grid-cols-[2rem_minmax(0,1fr)_1.25rem] sm:gap-x-4 sm:px-6",
          interactive &&
            "group card-lift relative hover:border-foreground/30 hover:bg-muted/50",
        )}
      >
        <Icon
          className={cn(
            "mt-0.5 size-7 text-foreground-soft sm:size-8",
            interactive &&
              "transition-colors group-hover:text-accent group-has-[:focus-visible]:text-accent",
          )}
          strokeWidth={1.5}
          aria-hidden
        />
        <div className="min-w-0">
          <h2 className="text-title font-medium tracking-tight [overflow-wrap:anywhere]">
            {title}
          </h2>
          <p className="mt-0.5 text-footnote text-muted-foreground">
            {project.role}
          </p>
        </div>
        {project.href && (
          <ArrowUpRight
            className="mt-1.5 size-4 text-muted-foreground transition-colors group-hover:text-accent group-has-[:focus-visible]:text-accent sm:size-5"
            strokeWidth={1.5}
            aria-hidden
          />
        )}
        <div className="col-span-full min-w-0 sm:col-start-2 sm:col-end-3">
          <p className="max-w-[64ch] text-body text-foreground-soft">
            {project.summary}
          </p>
          <ul
            className="mt-4 flex flex-wrap gap-1.5 font-mono text-caption text-muted-foreground"
            aria-label="Technologies"
          >
            {project.tags.map((tag) => (
              <li key={tag} className="rounded-sm bg-muted px-1.5 py-0.5">
                {tag}
              </li>
            ))}
          </ul>
        </div>
      </Card>
    );
  }

  return (
    <Card
      aria-label={project.title}
      className={cn(
        "h-full gap-5 p-5",
        interactive &&
          "group card-lift relative hover:border-foreground/30 hover:bg-muted/50",
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <Icon
          className="size-5 text-muted-foreground"
          strokeWidth={1.5}
          aria-hidden
        />
        {project.href && (
          <ArrowUpRight
            className="size-4 text-muted-foreground transition-colors group-hover:text-accent group-has-[:focus-visible]:text-accent"
            strokeWidth={1.5}
            aria-hidden
          />
        )}
      </div>
      <div>
        <p className="mb-2 font-mono text-caption text-muted-foreground">
          {project.role}
        </p>
        <h3 className="text-card-title font-medium tracking-tight">{title}</h3>
        <p className="mt-2 text-body text-muted-foreground">
          {project.summary}
        </p>
      </div>
      <p className="mt-auto font-mono text-caption text-muted-foreground">
        {project.tags.join(" / ")}
      </p>
    </Card>
  );
}
