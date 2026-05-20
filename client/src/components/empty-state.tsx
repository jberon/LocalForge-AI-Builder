import { motion } from "framer-motion";
import type { LucideIcon } from "lucide-react";
import { Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { springs } from "@/lib/motion";

interface EmptyStateProps {
  icon?: LucideIcon;
  title: string;
  description?: string;
  action?: {
    label: string;
    onClick: () => void;
    icon?: LucideIcon;
    testId?: string;
  };
  size?: "sm" | "md" | "lg";
  className?: string;
  testId?: string;
}

export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
  size = "md",
  className = "",
  testId,
}: EmptyStateProps) {
  const pad = size === "sm" ? "py-8" : size === "lg" ? "py-16" : "py-12";
  const iconWrap =
    size === "sm" ? "w-10 h-10" : size === "lg" ? "w-14 h-14" : "w-12 h-12";
  const iconSize =
    size === "sm" ? "h-5 w-5" : size === "lg" ? "h-7 w-7" : "h-6 w-6";
  const titleCls =
    size === "sm" ? "text-sm font-medium" : "text-base font-medium";
  const descCls =
    size === "sm"
      ? "text-xs text-muted-foreground/70 mt-1.5 max-w-[220px]"
      : "text-sm text-muted-foreground/70 mt-2 max-w-[280px]";

  return (
    <motion.div
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={springs.gentle}
      className={`flex flex-col items-center justify-center text-center px-4 ${pad} ${className}`}
      data-testid={testId}
    >
      {Icon && (
        <div
          className={`flex items-center justify-center ${iconWrap} rounded-2xl bg-muted/60 mb-3`}
        >
          <Icon
            className={`${iconSize} text-muted-foreground/50`}
            strokeWidth={1.5}
          />
        </div>
      )}
      <p className={`${titleCls} text-foreground`}>{title}</p>
      {description && <p className={descCls}>{description}</p>}
      {action && (
        <Button
          size="sm"
          variant="outline"
          onClick={action.onClick}
          className="mt-4 rounded-lg gap-1.5"
          data-testid={action.testId}
        >
          {action.icon && <action.icon className="h-3.5 w-3.5" />}
          {action.label}
        </Button>
      )}
    </motion.div>
  );
}

interface HomeEmptyStateProps {
  onCreateProject: () => void;
}

export function HomeEmptyState({ onCreateProject }: HomeEmptyStateProps) {
  return (
    <div className="flex flex-col items-center justify-center h-full p-8 text-center fade-in">
      <div className="max-w-lg space-y-8">
        <div className="space-y-4">
          <h1 className="text-5xl font-bold tracking-tight">
            Think it. Build it.
          </h1>
          <p className="text-xl text-muted-foreground">
            Describe any app. Watch it come to life.
          </p>
        </div>

        <Button
          size="lg"
          onClick={onCreateProject}
          className="gap-2"
          data-testid="button-create-first-project"
        >
          <Sparkles className="w-5 h-5" />
          Start Creating
        </Button>
      </div>
    </div>
  );
}
