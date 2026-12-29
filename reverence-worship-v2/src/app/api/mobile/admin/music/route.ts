import { NextResponse } from "next/server";
import { z } from "zod";
import { isTransientDatabaseError, withDatabaseRetry } from "@/lib/database-retry";
import { mobileAdminPermission } from "@/lib/mobile-admin";
import { prisma } from "@/lib/prisma";

const songSchema = z.object({ title: z.string().trim().min(1).max(300), artist: z.string().trim().max(300).optional(), tempo: z.number().int().min(1).max(400).nullable().optional(), youtube_url: z.string().url().max(1000).nullable().optional() });
const pageSize = (request: Request) => Math.min(Math.max(Number(new URL(request.url).searchParams.get("limit")) || 30, 1), 50);
const cursorId = (request: Request) => {
  const value = Number(new URL(request.url).searchParams.get("cursor"));
  return Number.isInteger(value) && value > 0 ? value : undefined;
};

export async function GET(request: Request) {
  const user = await mobileAdminPermission(request, "music-ministry", "view");
  if (!user) return NextResponse.json({ message: "You do not have permission to view music." }, { status: 403 });
  try {
    const songId = Number(new URL(request.url).searchParams.get("id"));
    if (Number.isInteger(songId) && songId > 0) {
      const item = await withDatabaseRetry(() => prisma.song.findUnique({
        where: { id: songId },
        select: { id: true, title: true, artist: true, tempo: true, youtubeLink: true, lyrics: true, isArchived: true },
      }));
      if (!item) return NextResponse.json({ message: "Song not found." }, { status: 404 });
      return NextResponse.json({ item: { id: item.id, title: item.title, artist: item.artist, tempo: item.tempo, youtube_url: item.youtubeLink, lyrics: item.lyrics, archived: item.isArchived } }, { headers: { "Cache-Control": "no-store" } });
    }
    const limit = pageSize(request); const cursor = cursorId(request);
    const query = new URL(request.url).searchParams.get("q")?.trim().slice(0, 300);
    const results = await withDatabaseRetry(() => prisma.song.findMany({
      where: {
        OR: query ? [
          { title: { contains: query, mode: "insensitive" } },
          { artist: { contains: query, mode: "insensitive" } },
          { lyrics: { contains: query, mode: "insensitive" } },
        ] : undefined,
      },
      orderBy: [{ title: "asc" }, { id: "asc" }],
      take: limit + 1,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      select: { id: true, title: true, artist: true, tempo: true, youtubeLink: true, lyrics: true, isArchived: true },
    }));
    const items = results.slice(0, limit);
    return NextResponse.json({ items: items.map((item) => ({ id: item.id, title: item.title, artist: item.artist, tempo: item.tempo, youtube_url: item.youtubeLink, lyrics: item.lyrics, archived: item.isArchived })), next_cursor: results.length > limit ? items.at(-1)?.id ?? null : null }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (!isTransientDatabaseError(error)) console.error("Mobile music list failed.", error);
    return NextResponse.json({ message: "Unable to load songs." }, { status: 503 });
  }
}

export async function POST(request: Request) {
  const user = await mobileAdminPermission(request, "music-ministry", "manage-songs");
  if (!user) return NextResponse.json({ message: "You do not have permission to add songs." }, { status: 403 });
  try {
    const parsed = songSchema.safeParse(await request.json());
    if (!parsed.success) return NextResponse.json({ message: parsed.error.issues[0]?.message ?? "Invalid song." }, { status: 400 });
    const song = await withDatabaseRetry(() => prisma.song.create({ data: { title: parsed.data.title, artist: parsed.data.artist || null, tempo: parsed.data.tempo ?? null, youtubeLink: parsed.data.youtube_url ?? null, createdBy: user.id } }));
    return NextResponse.json({ item: { id: song.id, title: song.title, artist: song.artist, tempo: song.tempo, youtube_url: song.youtubeLink, archived: song.isArchived } }, { status: 201 });
  } catch (error) {
    if (!isTransientDatabaseError(error)) console.error("Mobile song creation failed.", error);
    return NextResponse.json({ message: "Unable to add the song." }, { status: 503 });
  }
}
