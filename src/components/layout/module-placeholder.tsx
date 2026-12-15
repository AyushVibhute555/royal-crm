import { Layers } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

interface ModulePlaceholderProps {
  title: string;
  description: string;
  milestone: string;
}

export function ModulePlaceholder({
  title,
  description,
  milestone,
}: ModulePlaceholderProps) {
  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-foreground">
            {title}
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">{description}</p>
        </div>
        <Badge variant="outline">Scheduled · {milestone}</Badge>
      </div>

      <Card>
        <CardHeader>
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-accent-soft text-accent">
              <Layers className="h-4 w-4" />
            </div>
            <div>
              <CardTitle>{title} Workspace</CardTitle>
              <CardDescription>
                App shell route active. Full module implementation is planned for{" "}
                {milestone}.
              </CardDescription>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          <p className="text-sm text-muted-foreground">
            Database schema tables for this module are already provisioned in
            Drizzle Schema v1.
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
