import { NextResponse } from "next/server";
import { z } from "zod";
import { isTransientDatabaseError, withDatabaseRetry } from "@/lib/database-retry";
import { mobileAdminPermission } from "@/lib/mobile-admin";
import { prisma } from "@/lib/prisma";

const songSchema = z.object({ title: z.string().trim().min(1).max(300), artist: z.string().trim().max(300).optional(), tempo: z.number().int().min(1).max(400).nullable().optional(), youtube_url: z.string().url().max(1000).nullable().optional() });

export async function GET(request: Request) {
  const user = await mobileAdminPermission(request, "music-ministry", "view");
  if (!user) return NextResponse.json({ message: "You do not have permission to view music." }, { status: 403 });
  try {
    const items = await withDatabaseRetry(() => prisma.song.findMany({ orderBy: { title: "asc" }, take: 200, select: { id: true, title: true, artist: true, tempo: true, youtubeLink: true, isArchived: true } }));
    return NextResponse.json({ items: items.map((item) => ({ id: item.id, title: item.title, artist: item.artist, tempo: item.tempo, youtube_url: item.youtubeLink, archived: item.isArchived })) }, { headers: { "Cache-Control": "no-store" } });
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
