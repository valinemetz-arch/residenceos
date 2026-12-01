"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Loader2, CheckSquare, Trash2, FolderInput, X } from "lucide-react";
import { PortalHeader } from "@/app/components/portal/PortalHeader";
import { PhotoPlateGrid } from "@/app/components/portal/PhotoPlateGrid";
import { PhotoUploadButton } from "@/app/components/portal/PhotoUploadButton";
import { toast } from "@/lib/toast";

interface Photo {
  id: string;
  url: string;
  caption: string | null;
  takeDate: string;
  createdAt: string;
  space: { id: string; name: string } | null;
}

interface Space {
  id: string;
  name: string;
}

type SortKey = "room" | "newest" | "oldest";
const UNASSIGNED = "Unassigned";

export default function PhotosPage() {
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [spaces, setSpaces] = useState<Space[]>([]);
  const [houseName, setHouseName] = useState("Nemetz Residence");
  const [phase, setPhase] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const [sort, setSort] = useState<SortKey>("room");
  const [roomFilter, setRoomFilter] = useState("all");
  const [selecting, setSelecting] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [moveTo, setMoveTo] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const [photosRes, spacesRes, houseRes] = await Promise.all([
      fetch("/api/photos"),
      fetch("/api/spaces"),
      fetch("/api/projects/house"),
    ]);
    const [photosData, spacesData, houseData] = await Promise.all([
      photosRes.json(),
      spacesRes.json(),
      houseRes.json(),
    ]);
    if (photosData.success) setPhotos(photosData.data);
    if (spacesData.success) setSpaces(spacesData.data);
    if (houseData.success) {
      setHouseName(houseData.data.name);
      setPhase(houseData.data.phase);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const time = (p: Photo) => new Date(p.takeDate || p.createdAt).getTime();
  const roomOf = (p: Photo) => p.space?.name ?? UNASSIGNED;

  // Rooms that actually have photos, for the filter.
  const roomsWithPhotos = useMemo(
    () => Array.from(new Set(photos.map(roomOf))).sort((a, b) => a.localeCompare(b)),
    [photos]
  );

  const visible = useMemo(
    () => (roomFilter === "all" ? photos : photos.filter((p) => roomOf(p) === roomFilter)),
    [photos, roomFilter]
  );

  // Grouped by room (A–Z, newest first inside each room), or one flat list by date.
  const groups: [string, Photo[]][] = useMemo(() => {
    if (sort !== "room") {
      const dir = sort === "newest" ? -1 : 1;
      return [["", [...visible].sort((a, b) => dir * (time(a) - time(b)))]];
    }
    const byRoom = new Map<string, Photo[]>();
    for (const p of visible) {
      const k = roomOf(p);
      if (!byRoom.has(k)) byRoom.set(k, []);
      byRoom.get(k)!.push(p);
    }
    return Array.from(byRoom.entries())
      .sort(([a], [b]) => (a === UNASSIGNED ? 1 : b === UNASSIGNED ? -1 : a.localeCompare(b)))
      .map(([k, list]) => [k, list.sort((a, b) => time(b) - time(a))] as [string, Photo[]]);
  }, [visible, sort]);

  const toggle = (id: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const setMany = (ids: string[], on: boolean) =>
    setSelected((prev) => {
      const next = new Set(prev);
      ids.forEach((id) => (on ? next.add(id) : next.delete(id)));
      return next;
    });

  const exitSelect = () => {
    setSelecting(false);
    setSelected(new Set());
    setMoveTo("");
  };

  const deleteSelected = async () => {
    const ids = Array.from(selected);
    if (ids.length === 0) return;
    if (!confirm(`Delete ${ids.length} photo${ids.length === 1 ? "" : "s"}? This can't be undone.`)) return;
    setBusy(true);
    try {
      const res = await fetch("/api/photos", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || "Delete failed");
      setPhotos((prev) => prev.filter((p) => !selected.has(p.id)));
      toast.success("Photos deleted", `${data.data.deleted} photo${data.data.deleted === 1 ? "" : "s"} removed`);
      exitSelect();
    } catch (e) {
      toast.error("Error", e instanceof Error ? e.message : "Failed to delete photos");
    } finally {
      setBusy(false);
    }
  };

  const moveSelected = async () => {
    const ids = Array.from(selected);
    if (ids.length === 0 || !moveTo) return;
    const spaceId = moveTo === UNASSIGNED ? null : moveTo;
    setBusy(true);
    try {
      const res = await fetch("/api/photos", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids, spaceId }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || "Move failed");
      const space = spaces.find((s) => s.id === spaceId) || null;
      setPhotos((prev) => prev.map((p) => (selected.has(p.id) ? { ...p, space: space ? { id: space.id, name: space.name } : null } : p)));
      toast.success("Photos moved", `${data.data.updated} moved to ${space?.name ?? UNASSIGNED}`);
      exitSelect();
    } catch (e) {
      toast.error("Error", e instanceof Error ? e.message : "Failed to move photos");
    } finally {
      setBusy(false);
    }
  };

  const allVisibleIds = visible.map((p) => p.id);
  const allVisibleSelected = allVisibleIds.length > 0 && allVisibleIds.every((id) => selected.has(id));

  return (
    <div className="classical">
      <PortalHeader projectName={houseName} pageTitle="Photos" phase={phase} />

      <div style={{ display: "flex", flexWrap: "wrap", gap: 10, alignItems: "center", marginBottom: 16 }}>
        <PhotoUploadButton spaces={spaces} onUploaded={load} />

        <label style={{ fontSize: 13, display: "flex", gap: 6, alignItems: "center" }}>
          Sort
          <select value={sort} onChange={(e) => setSort(e.target.value as SortKey)} aria-label="Sort photos">
            <option value="room">By room</option>
            <option value="newest">Newest first</option>
            <option value="oldest">Oldest first</option>
          </select>
        </label>

        <label style={{ fontSize: 13, display: "flex", gap: 6, alignItems: "center" }}>
          Room
          <select value={roomFilter} onChange={(e) => setRoomFilter(e.target.value)} aria-label="Filter by room">
            <option value="all">All rooms ({photos.length})</option>
            {roomsWithPhotos.map((r) => (
              <option key={r} value={r}>
                {r} ({photos.filter((p) => roomOf(p) === r).length})
              </option>
            ))}
          </select>
        </label>

        {!selecting ? (
          <button className="btn btn-secondary" onClick={() => setSelecting(true)} disabled={photos.length === 0}>
            <CheckSquare size={14} strokeWidth={1.8} /> Select
          </button>
        ) : (
          <button className="btn btn-secondary" onClick={exitSelect}>
            <X size={14} strokeWidth={1.8} /> Done
          </button>
        )}
      </div>

      {selecting && (
        <div
          className="card"
          style={{
            position: "sticky",
            top: 8,
            zIndex: 5,
            display: "flex",
            flexWrap: "wrap",
            gap: 10,
            alignItems: "center",
            marginBottom: 16,
            padding: "10px 12px",
          }}
        >
          <strong style={{ fontSize: 14 }}>{selected.size} selected</strong>
          <button className="btn btn-secondary" onClick={() => setMany(allVisibleIds, !allVisibleSelected)}>
            {allVisibleSelected ? "Clear all" : `Select all ${allVisibleIds.length}`}
          </button>
          <span style={{ flex: 1 }} />
          <select value={moveTo} onChange={(e) => setMoveTo(e.target.value)} aria-label="Move to room">
            <option value="">Move to room…</option>
            {spaces
              .slice()
              .sort((a, b) => a.name.localeCompare(b.name))
              .map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            <option value={UNASSIGNED}>Unassigned</option>
          </select>
          <button className="btn btn-secondary" onClick={moveSelected} disabled={busy || selected.size === 0 || !moveTo}>
            <FolderInput size={14} strokeWidth={1.8} /> Move
          </button>
          <button className="btn btn-primary" onClick={deleteSelected} disabled={busy || selected.size === 0}>
            {busy ? <Loader2 size={14} className="animate-spin" /> : <Trash2 size={14} strokeWidth={1.8} />} Delete
            selected
          </button>
        </div>
      )}

      {loading ? (
        <div className="flex items-center justify-center py-12">
          <Loader2 className="h-6 w-6 animate-spin" />
        </div>
      ) : visible.length === 0 ? (
        <p className="card-meta">No photos yet.</p>
      ) : (
        groups.map(([groupName, list]) => {
          const ids = list.map((p) => p.id);
          const allOn = ids.every((id) => selected.has(id));
          return (
            <div key={groupName || "all"} style={{ marginBottom: 26 }}>
              {groupName && (
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 10,
                    fontSize: 12,
                    textTransform: "uppercase",
                    letterSpacing: "0.08em",
                    color: "var(--color-accent-700)",
                    marginBottom: 10,
                  }}
                >
                  <span>
                    {groupName} · {list.length}
                  </span>
                  {selecting && (
                    <button
                      className="btn btn-secondary"
                      style={{ fontSize: 11, padding: "2px 8px", textTransform: "none", letterSpacing: 0 }}
                      onClick={() => setMany(ids, !allOn)}
                    >
                      {allOn ? "Clear room" : "Select room"}
                    </button>
                  )}
                </div>
              )}
              <PhotoPlateGrid
                photos={list.map((p) => ({ id: p.id, url: p.url, caption: p.caption }))}
                selected={selecting ? selected : undefined}
                onToggle={toggle}
                onDeleted={(id) => setPhotos((prev) => prev.filter((p) => p.id !== id))}
              />
            </div>
          );
        })
      )}
    </div>
  );
}
