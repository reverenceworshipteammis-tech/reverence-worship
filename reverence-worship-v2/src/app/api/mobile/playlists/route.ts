import { NextResponse } from "next/server";
import { withDatabaseRetry } from "@/lib/database-retry";
import { mobileAdminPermission } from "@/lib/mobile-admin";
import { prisma } from "@/lib/prisma";

export async function GET(request: Request) {
  const allowed = await mobileAdminPermission(request, "music-ministry", "view-playlists")
    ?? await mobileAdminPermission(request, "music-ministry", "view");
  if (!allowed) return NextResponse.json({ message: "Playlist access required." }, { status: 403 });

  const params = new URL(request.url).searchParams;
  const page = Number(params.get("page") ?? 1);
  if (!Number.isInteger(page) || page < 1 || page > 1_000_000) {
    return NextResponse.json({ message: "Invalid page." }, { status: 400 });
  }
  const query = params.get("q")?.trim().slice(0, 300);
  const match = { contains: query, mode: "insensitive" as const };
  const where = query ? { OR: [
    { title: match }, { description: match },
    { sessions: { some: { songs: { some: { song: { OR: [{ title: match }, { artist: match }] } } } } } },
  ] } : {};
  const [total, playlists] = await withDatabaseRetry(() => prisma.$transaction([
    prisma.playlist.count({ where }),
    prisma.playlist.findMany({
      where, skip: (page - 1) * 5, take: 5,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      select: {
        id: true, title: true, description: true, serviceCount: true,
        sessions: {
          orderBy: [{ serviceNumber: "asc" }, { displayOrder: "asc" }],
          select: {
            id: true, serviceNumber: true, displayOrder: true, name: true,
            songs: {
              orderBy: { displayOrder: "asc" },
              select: {
                keySignature: true, assignedSinger: true,
                song: { select: { title: true, artist: true } },
              },
            },
          },
        },
      },
    }),
  ]));
  const items = playlists.map((playlist) => ({
    ...playlist,
    sessions: playlist.sessions.map((session) => ({
      ...session,
      songs: session.songs.map(({ song, ...details }) => ({ ...song, ...details })),
    })),
  }));
  return NextResponse.json({ total, items }, { headers: { "Cache-Control": "no-store" } });
}
