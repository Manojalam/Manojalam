"use client";

import { useId } from "react";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { useUIStore } from "@/store/ui-store";

export function LiveTemplateSyncSwitch() {
  const id = useId();
  const enabled = useUIStore(state => state.appSettings.liveTemplateSync);
  const updateAppSettings = useUIStore(state => state.updateAppSettings);
  return <div className="space-y-1">
    <div className="flex items-center justify-between gap-2">
      <Label htmlFor={id}>Live template sync</Label>
      <Switch id={id} checked={enabled} aria-describedby={`${id}-help`}
        onCheckedChange={liveTemplateSync => updateAppSettings({ liveTemplateSync })} />
    </div>
    <p id={`${id}-help`} className="text-xs text-muted-foreground">
      {enabled
        ? "Preview linked answers and separators as you type. Changes save after a pause or when you leave the field."
        : "Changes sync after a pause or when you leave the editor. Your autosave setting stays the same."}
    </p>
  </div>;
}
