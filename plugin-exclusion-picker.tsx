import { useEffect, useState } from "react";
import { experimental_usePluginId, useSdk } from "@get-bb/plugin-sdk/app";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { parsePluginExclusions } from "./lib/plugin-exclusions";

interface PluginOption {
  id: string;
  name: string;
  installed: boolean;
}

function PluginExclusionSelection({ close }: { close: () => void }) {
  const sdk = useSdk();
  const pluginId = experimental_usePluginId();
  const [loaded, setLoaded] = useState<{ options: PluginOption[]; excluded: string[] } | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [search, setSearch] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void Promise.all([sdk.plugins.list(), sdk.plugins.getSettings({ pluginId })]).then(([installed, settings]) => {
      if (!active) return;
      const excluded = parsePluginExclusions(settings.values.excludePluginSettings);
      const options = installed.plugins
        .filter(plugin => plugin.id !== pluginId && plugin.hasSettings)
        .map(plugin => ({ id: plugin.id, name: plugin.name?.trim() || plugin.id, installed: true }))
        .sort((left, right) => left.name.localeCompare(right.name) || left.id.localeCompare(right.id));
      const installedIds = new Set(options.map(plugin => plugin.id));
      for (const id of excluded) {
        if (!installedIds.has(id)) options.push({ id, name: id, installed: false });
      }
      setSelected(new Set(excluded));
      setLoaded({ options, excluded });
    }).catch((cause: unknown) => {
      if (active) setError(cause instanceof Error ? cause.message : String(cause));
    });
    return () => { active = false; };
  }, [pluginId, sdk]);

  const save = async () => {
    if (!loaded || saving) return;
    setSaving(true);
    setError(null);
    try {
      await sdk.plugins.updateSettings({
        pluginId,
        values: { excludePluginSettings: [...selected].sort().join("\n") },
      });
      close();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setSaving(false);
    }
  };

  const query = search.trim().toLowerCase();
  const visible = loaded?.options.filter(plugin =>
    plugin.name.toLowerCase().includes(query) || plugin.id.toLowerCase().includes(query)) ?? [];
  const changed = loaded !== null &&
    (selected.size !== loaded.excluded.length || loaded.excluded.some(id => !selected.has(id)));

  return (
    <>
      <DialogHeader>
        <DialogTitle>Exclude plugin settings</DialogTitle>
        <DialogDescription>Selected plugins keep their local settings on pull and their Git settings on push.</DialogDescription>
      </DialogHeader>
      {loaded && (
        <fieldset disabled={saving} className="min-w-0 space-y-3">
          <legend className="sr-only">Plugins to exclude</legend>
          <input
            type="search"
            aria-label="Search plugins"
            placeholder="Search plugins…"
            className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
            value={search}
            onChange={event => setSearch(event.target.value)}
          />
          <div className="max-h-64 overflow-y-auto rounded-md border border-border">
            {visible.length === 0 ? (
              <p className="px-3 py-2 text-sm text-muted-foreground">
                {query ? "No matching plugins." : "No plugins with settings."}
              </p>
            ) : visible.map(plugin => (
              <label key={plugin.id} className="flex cursor-pointer items-start gap-3 border-b border-border px-3 py-2 text-sm last:border-b-0 hover:bg-muted/50">
                <input
                  type="checkbox"
                  className="mt-0.5 size-4 shrink-0 accent-foreground"
                  checked={selected.has(plugin.id)}
                  onChange={event => {
                    const checked = event.target.checked;
                    setSelected(previous => {
                      const next = new Set(previous);
                      if (checked) next.add(plugin.id);
                      else next.delete(plugin.id);
                      return next;
                    });
                  }}
                />
                <span className="min-w-0 break-words">
                  <span className="block font-medium">{plugin.name}</span>
                  {!plugin.installed && <span className="block text-xs text-muted-foreground">Unavailable on this installation</span>}
                  {plugin.installed && plugin.name !== plugin.id && <span className="block text-xs text-muted-foreground">{plugin.id}</span>}
                </span>
              </label>
            ))}
          </div>
          <p className="text-xs text-muted-foreground" role="status">{selected.size} selected</p>
        </fieldset>
      )}
      {loaded === null && error === null && <p role="status" className="text-sm text-muted-foreground">Loading plugins…</p>}
      {error !== null && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <DialogFooter>
        <DialogClose asChild><Button variant="outline" disabled={saving}>Cancel</Button></DialogClose>
        <Button disabled={!changed || saving} onClick={() => void save()}>{saving ? "Saving…" : "Save exclusions"}</Button>
      </DialogFooter>
    </>
  );
}

export function PluginExclusionPicker() {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild><Button variant="outline">Choose plugins to exclude</Button></DialogTrigger>
      <DialogContent>
        {open && <PluginExclusionSelection close={() => setOpen(false)} />}
      </DialogContent>
    </Dialog>
  );
}
