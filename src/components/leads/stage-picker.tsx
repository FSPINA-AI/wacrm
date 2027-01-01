"use client";

import { Check, ChevronDown } from "lucide-react";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";
import type { PipelineStage } from "@/types";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

const WON = "#15803d";
const LOST = "#b91c1c";

/** Where the lead stands: a stage id, or one of the two ways it closes. */
export function StagePicker({
  pipelineName,
  stages,
  stageId,
  value,
  disabled,
  onChange,
}: {
  pipelineName: string;
  stages: PipelineStage[];
  /** Stage the lead is (or was, once closed) in. */
  stageId: string;
  value: string;
  disabled: boolean;
  onChange: (value: string) => void;
}) {
  const t = useTranslations("Lead");
  const index = stages.findIndex((s) => s.id === (value === "won" || value === "lost" ? stageId : value));
  const closings = [
    { id: "won", name: t("won"), color: WON },
    { id: "lost", name: t("lost"), color: LOST },
  ];
  const current = [...stages, ...closings].find((s) => s.id === value);

  const item = (s: { id: string; name: string; color: string }) => (
    <DropdownMenuItem key={s.id} onClick={() => onChange(s.id)} className="gap-2 py-2 font-medium">
      <span className="size-3 shrink-0 rounded-sm" style={{ backgroundColor: s.color }} />
      <span className="min-w-0 flex-1 break-words">{s.name}</span>
      {s.id === value && <Check className="size-4" />}
    </DropdownMenuItem>
  );

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        disabled={disabled}
        aria-label={t("changeStage", { stage: current?.name ?? "" })}
        className="block w-full rounded-lg px-2 py-1.5 text-left outline-none hover:bg-white/10 focus-visible:ring-2 focus-visible:ring-white/60"
      >
        <span className="block truncate text-xs text-slate-300">{pipelineName}</span>
        <span className="flex items-center gap-2 text-sm font-semibold text-white">
          <span className="min-w-0 flex-1 truncate">{current?.name}</span>
          <ChevronDown className="size-4 text-slate-300" />
        </span>
        <span className="mt-2 flex gap-0.5">
          {stages.map((s, i) => (
            <span
              key={s.id}
              className={cn("h-1.5 flex-1 rounded-full", value !== "won" && i > index && "bg-white/20")}
              style={value === "won" || i <= index ? { backgroundColor: current?.color } : undefined}
            />
          ))}
        </span>
      </DropdownMenuTrigger>
      <DropdownMenuContent>
        {stages.map(item)}
        <DropdownMenuSeparator />
        {closings.map(item)}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
