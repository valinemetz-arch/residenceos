import { prisma } from "@/lib/prisma";
import { NextRequest, NextResponse } from "next/server";

interface ApiResponse<T> {
  success: boolean;
  data?: T;
  error?: string;
}

// GET /api/photos - List all house photos (Owner Dashboard / Contractor
// Portal "Photos" tab groups these by space).
export async function GET() {
  try {
    const photos = await prisma.photo.findMany({
      include: { space: { select: { id: true, name: true } } },
      orderBy: { takeDate: "desc" },
    });

    return NextResponse.json<ApiResponse<typeof photos>>({
      success: true,
      data: photos,
    });
  } catch (error) {
    console.error("Photo list error:", error);
    return NextResponse.json<ApiResponse<unknown>>(
      { success: false, error: "Failed to list photos" },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { url, fileUrl, caption, spaceId, assetId, taskId, budgetItemId } =
      body;

    if (!fileUrl) {
      return NextResponse.json<ApiResponse<unknown>>(
        { success: false, error: "File URL required" },
        { status: 400 }
      );
    }

    const data: any = {
      url: fileUrl,
      caption: caption || null,
    };

    if (spaceId) data.space = { connect: { id: spaceId } };
    if (assetId) data.asset = { connect: { id: assetId } };
    if (taskId) data.task = { connect: { id: taskId } };
    if (budgetItemId) data.budgetItem = { connect: { id: budgetItemId } };

    const photo = await prisma.photo.create({ data });

    return NextResponse.json<ApiResponse<typeof photo>>(
      { success: true, data: photo },
      { status: 201 }
    );
  } catch (error) {
    console.error("Photo creation error:", error);
    const errorMsg =
      error instanceof Error ? error.message : "Failed to create photo record";
    return NextResponse.json<ApiResponse<unknown>>(
      { success: false, error: errorMsg },
      { status: 500 }
    );
  }
}

// DELETE /api/photos?id=...            - one photo
// DELETE /api/photos  { ids: [...] }     - several at once (owner only; proxy.ts)
export async function DELETE(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    let ids: string[] = [];
    const single = searchParams.get("id");
    if (single) ids = [single];
    else {
      const body = await request.json().catch(() => ({}));
      if (Array.isArray(body.ids)) ids = body.ids.filter((x: unknown): x is string => typeof x === "string");
    }

    if (ids.length === 0) {
      return NextResponse.json<ApiResponse<unknown>>(
        { success: false, error: "Photo ID(s) required" },
        { status: 400 }
      );
    }
    if (ids.length > 500) {
      return NextResponse.json<ApiResponse<unknown>>(
        { success: false, error: "Delete at most 500 photos at a time" },
        { status: 400 }
      );
    }

    const result = await prisma.photo.deleteMany({ where: { id: { in: ids } } });

    return NextResponse.json<ApiResponse<{ deleted: number }>>({
      success: true,
      data: { deleted: result.count },
    });
  } catch (error) {
    console.error("Photo deletion error:", error);
    return NextResponse.json<ApiResponse<unknown>>(
      { success: false, error: "Failed to delete photo(s)" },
      { status: 500 }
    );
  }
}

// PATCH /api/photos { ids: [...], spaceId: "..." | null } - move photos to a
// room (or to Unassigned). Owner only (proxy.ts).
export async function PATCH(request: NextRequest) {
  try {
    const body = await request.json().catch(() => ({}));
    const ids: string[] = Array.isArray(body.ids) ? body.ids.filter((x: unknown): x is string => typeof x === "string") : [];
    if (ids.length === 0 || !("spaceId" in body)) {
      return NextResponse.json<ApiResponse<unknown>>(
        { success: false, error: "ids and spaceId are required" },
        { status: 400 }
      );
    }
    const spaceId = body.spaceId ? String(body.spaceId) : null;
    if (spaceId && !(await prisma.space.findUnique({ where: { id: spaceId }, select: { id: true } }))) {
      return NextResponse.json<ApiResponse<unknown>>({ success: false, error: "Room not found" }, { status: 404 });
    }
    const result = await prisma.photo.updateMany({ where: { id: { in: ids } }, data: { spaceId } });
    return NextResponse.json<ApiResponse<{ updated: number }>>({ success: true, data: { updated: result.count } });
  } catch (error) {
    console.error("Photo move error:", error);
    return NextResponse.json<ApiResponse<unknown>>(
      { success: false, error: "Failed to move photo(s)" },
      { status: 500 }
    );
  }
}
