import { cn } from "@/lib/utils";

interface BrandLogoProps {
  collapsed?: boolean;
  className?: string;
  invert?: boolean;
}

export function BrandLogo({
  collapsed = false,
  className,
  invert = false,
}: BrandLogoProps) {
  return (
    <div className={cn("flex items-center gap-2.5 select-none", className)}>
      <svg
        width="32"
        height="32"
        viewBox="0 0 32 32"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="shrink-0"
      >
        <rect
          x="1"
          y="1"
          width="30"
          height="30"
          rx="7"
          fill={invert ? "#292722" : "#B58E3E"}
          fillOpacity={invert ? "1" : "0.16"}
          stroke="#C9A456"
          strokeWidth="1.5"
        />
        <path
          d="M9 22V11.5L16 7.5L23 11.5V22"
          stroke="#C9A456"
          strokeWidth="1.75"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M13 22V16H19V22"
          stroke={invert ? "#FAF8F4" : "#C9A456"}
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
      {!collapsed && (
        <div className="flex flex-col leading-tight">
          <span
            className={cn(
              "text-sm font-semibold tracking-tight",
              invert ? "text-foreground" : "text-sidebar-foreground",
            )}
          >
            Royal Infra Realty
          </span>
          <span
            className={cn(
              "text-[10px] font-medium uppercase tracking-widest",
              invert ? "text-muted-foreground" : "text-sidebar-muted",
            )}
          >
            Private Lead CRM
          </span>
        </div>
      )}
    </div>
  );
}
