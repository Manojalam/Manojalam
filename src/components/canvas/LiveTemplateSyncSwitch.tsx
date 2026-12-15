"use client";

import { useId } from "react";
import { RefreshCw } from "lucide-react";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { useUIStore } from "@/store/ui-store";

export function LiveTemplateSyncSwitch({ compact }: { compact?: boolean }) {
  const id = useId();
  const enabled = useUIStore(state => state.appSettings.liveTemplateSync);
  const updateAppSettings = useUIStore(state => state.updateAppSettings);
  return <div className={compact ? "px-2 py-3" : "space-y-1"}
    title={compact ? "Preview changes as you type. Turn off to update after a pause." : undefined}>
    <div className="flex items-center justify-between gap-2">
      <Label htmlFor={id} className={compact ? "flex cursor-pointer items-center gap-2.5 text-[13px]" : undefined}>
        {compact && <RefreshCw size={16} aria-hidden className="opacity-75" />}Live template sync
      </Label>
      <Switch id={id} checked={enabled} aria-describedby={`${id}-help`}
        onCheckedChange={liveTemplateSync => updateAppSettings({ liveTemplateSync })} />
    </div>
    <p id={`${id}-help`} className={compact ? "sr-only" : "text-xs text-muted-foreground"}>
      {enabled
        ? "Preview linked answers and separators as you type. Changes save after a pause or when you leave the field."
        : "Changes sync after a pause or when you leave the editor. Your autosave setting stays the same."}
    </p>
  </div>;
}
