"use client";

import { useState } from "react";
import { Trash2, Loader2, Image as ImageIcon, Check } from "lucide-react";
import { toast } from "@/lib/toast";
import { getAccessibleBlobUrl } from "@/lib/blob-url";

interface PlatePhoto {
  id: string;
  url: string;
  caption: string | null;
}

interface PhotoPlateGridProps {
  photos: PlatePhoto[];
  // Show the per-photo delete button (owner only - contractors can't delete).
  canDelete?: boolean;
  // Selection mode: when `selected` is passed, clicking a photo toggles it.
  selected?: Set<string>;
  onToggle?: (id: string) => void;
  onDeleted?: (id: string) => void;
}

export function PhotoPlateGrid({ photos: all, canDelete = true, selected, onToggle, onDeleted }: PhotoPlateGridProps) {
  // Render the parent's list (it sorts, filters and bulk-deletes), minus any
  // photo deleted here with the single-photo button.
  const [removed, setRemoved] = useState<Set<string>>(new Set());
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const selecting = !!selected;
  const photos = all.filter((p) => !removed.has(p.id));

  const handleDelete = async (photoId: string) => {
    if (!confirm("Delete this photo?")) return;
    setDeletingId(photoId);
    try {
      const res = await fetch(`/api/photos?id=${photoId}`, { method: "DELETE" });
      if (!res.ok) throw new Error("Delete failed");
      setRemoved((prev) => new Set(prev).add(photoId));
      onDeleted?.(photoId);
      toast.success("Photo deleted", "Photo removed successfully");
    } catch {
      toast.error("Error", "Failed to delete photo");
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(120px, 1fr))", gap: 10 }}>
      {photos.map((photo) => {
        const isSelected = !!selected?.has(photo.id);
        return (
          <div
            key={photo.id}
            className="plate"
            style={{
              aspectRatio: "1",
              padding: 0,
              overflow: "hidden",
              position: "relative",
              cursor: selecting ? "pointer" : undefined,
              outline: isSelected ? "3px solid var(--color-accent-700)" : undefined,
              outlineOffset: -3,
            }}
            title={photo.caption ?? undefined}
            onClick={selecting ? () => onToggle?.(photo.id) : undefined}
            role={selecting ? "checkbox" : undefined}
            aria-checked={selecting ? isSelected : undefined}
            aria-label={selecting ? photo.caption || "Photo" : undefined}
          >
            {photo.url ? (
              <img
                src={getAccessibleBlobUrl(photo.url)}
                alt={photo.caption || "Jobsite photo"}
                loading="lazy"
                style={{ opacity: selecting && !isSelected ? 0.85 : 1 }}
              />
            ) : (
              <div
                style={{
                  width: "100%",
                  height: "100%",
                  background: "var(--color-neutral-300)",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  color: "var(--color-neutral-600)",
                }}
              >
                <ImageIcon size={22} strokeWidth={1.6} />
              </div>
            )}
            {selecting ? (
              <span
                aria-hidden
                style={{
                  position: "absolute",
                  top: 6,
                  left: 6,
                  width: 22,
                  height: 22,
                  borderRadius: 4,
                  border: "2px solid #fff",
                  boxShadow: "0 0 0 1px rgba(0,0,0,.35)",
                  background: isSelected ? "var(--color-accent-700)" : "rgba(0,0,0,.25)",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  color: "#fff",
                }}
              >
                {isSelected && <Check size={14} strokeWidth={3} />}
              </span>
            ) : (
              canDelete && (
                <button
                  className="btn btn-icon"
                  onClick={() => handleDelete(photo.id)}
                  disabled={deletingId === photo.id}
                  aria-label="Delete photo"
                  style={{ position: "absolute", top: 4, right: 4, background: "var(--color-bg)" }}
                >
                  {deletingId === photo.id ? (
                    <Loader2 size={14} className="animate-spin" />
                  ) : (
                    <Trash2 size={14} strokeWidth={1.8} />
                  )}
                </button>
              )
            )}
          </div>
        );
      })}
    </div>
  );
}
