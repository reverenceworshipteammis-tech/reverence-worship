import { NextResponse } from "next/server";
import { isTransientDatabaseError, withDatabaseRetry } from "@/lib/database-retry";
import { mobileAdminPermission } from "@/lib/mobile-admin";
import { prisma } from "@/lib/prisma";

export async function GET(request: Request) {
  const user = await mobileAdminPermission(request, "music-ministry", "manage-playlists");
  if (!user) return NextResponse.json({ message: "You do not have permission to assign playlist songs." }, { status: 403 });

  const query = new URL(request.url).searchParams.get("q")?.trim().slice(0, 300) ?? "";
  if (!query) return NextResponse.json({ items: [] });

  try {
    const match = { contains: query, mode: "insensitive" as const };
    const options = {
      orderBy: [{ title: "asc" as const }, { id: "asc" as const }],
      select: { id: true, title: true, lyrics: true } as const,
    };
    const songs = await withDatabaseRetry(() => prisma.song.findMany({
      ...options,
      where: { isArchived: false, lyrics: { not: "" }, title: match },
      take: 30,
    }));
    if (songs.length < 30) {
      const byLyrics = await withDatabaseRetry(() => prisma.song.findMany({
        ...options,
        where: { isArchived: false, lyrics: match, NOT: { title: match } },
        take: 30 - songs.length,
      }));
      songs.push(...byLyrics);
    }
    const items = songs.flatMap(({ id, title, lyrics }) => {
      const preview = lyrics?.trim().split(/\r?\n/, 1)[0].slice(0, 90);
      return preview ? [{ id, title, preview }] : [];
    });
    return NextResponse.json({ items }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (!isTransientDatabaseError(error)) console.error("Mobile playlist song search failed.", error);
    return NextResponse.json({ message: "Unable to search songs." }, { status: 503 });
  }
}
