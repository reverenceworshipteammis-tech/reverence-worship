import { NextResponse } from "next/server";
import { z } from "zod";
import { isTransientDatabaseError, withDatabaseRetry } from "@/lib/database-retry";
import { mobileAdminPermission } from "@/lib/mobile-admin";
import { parsePlaylistSessions, parsePlaylistServiceCount } from "@/lib/playlist-rules";
import { prisma } from "@/lib/prisma";

class InvalidDraft extends Error {}

const titledSessions = z.array(z.object({
  serviceNumber: z.number().int(),
  name: z.string().trim().max(80),
  songAssignments: z.array(z.object({
    songId: z.number().int().positive().optional(),
    title: z.string().trim().min(1).max(300),
    keySignature: z.string().trim().max(30),
    assignedSinger: z.string().trim().max(120),
  })),
}));

const sectionTitlesSchema = z.array(z.string().trim().max(60)).max(11);
const createPlaylistSchema = z.object({
  sectionTitles: sectionTitlesSchema.optional(),
  title: z.string().trim().min(1).max(300),
  serviceCount: z.number().int(),
  byTitle: z.boolean().optional(),
  sessions: z.array(z.unknown()).max(200),
});

export async function GET(request: Request) {
  const allowed = await mobileAdminPermission(request, "music-ministry", "view-playlists")
    ?? await mobileAdminPermission(request, "music-ministry", "manage-playlists")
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
  const [total, playlists] = await withDatabaseRetry(() => Promise.all([
    prisma.playlist.count({ where }),
    prisma.playlist.findMany({
      where, skip: (page - 1) * 5, take: 5,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      select: {
        id: true, title: true, description: true, serviceCount: true, sectionTitles: true,
        sessions: {
          orderBy: [{ serviceNumber: "asc" }, { displayOrder: "asc" }],
          select: {
            id: true, serviceNumber: true, displayOrder: true, name: true,
            songs: {
              orderBy: { displayOrder: "asc" },
              select: {
                keySignature: true, assignedSinger: true,
                song: { select: { id: true, title: true, artist: true, lyrics: true, youtubeLink: true } },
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

export async function PATCH(request: Request) {
  const user = await mobileAdminPermission(request, "music-ministry", "manage-playlists");
  if (!user) return NextResponse.json({ message: "Playlist management permission required." }, { status: 403 });
  const parsed = z.object({
    id: z.number().int().positive(),
    sectionTitles: sectionTitlesSchema.min(2),
  }).safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ message: "Invalid section names." }, { status: 400 });
  const { id, sectionTitles } = parsed.data;
  try {
    const result = await prisma.playlist.updateMany({
      where: { id, serviceCount: sectionTitles.length - 1 },
      data: { sectionTitles },
    });
    if (!result.count) return NextResponse.json({ message: "Playlist changed. Reopen it and try again." }, { status: 409 });
    return NextResponse.json({ sectionTitles });
  } catch {
    return NextResponse.json({ message: "Couldn’t save section names. Try again." }, { status: 503 });
  }
}

export async function DELETE(request: Request) {
  const user = await mobileAdminPermission(request, "music-ministry", "delete-playlists");
  if (!user) return NextResponse.json({ message: "You cannot delete playlists." }, { status: 403 });
  const id = Number(new URL(request.url).searchParams.get("id"));
  if (!Number.isSafeInteger(id) || id < 1) return NextResponse.json({ message: "Invalid playlist." }, { status: 400 });
  try {
    const result = await prisma.playlist.deleteMany({ where: { id } });
    if (!result.count) return NextResponse.json({ message: "Playlist no longer exists." }, { status: 404 });
    return NextResponse.json({ message: "Playlist deleted." });
  } catch {
    return NextResponse.json({ message: "Couldn’t delete playlist. Try again." }, { status: 503 });
  }
}

export async function POST(request: Request) {
  return savePlaylist(request);
}

export async function PUT(request: Request) {
  const id = Number(new URL(request.url).searchParams.get("id"));
  if (!Number.isSafeInteger(id) || id < 1) return NextResponse.json({ message: "Invalid playlist." }, { status: 400 });
  return savePlaylist(request, id);
}

async function savePlaylist(request: Request, playlistId?: number) {
  const user = await mobileAdminPermission(request, "music-ministry", "manage-playlists");
  if (!user) return NextResponse.json({ message: "You do not have permission to save playlists." }, { status: 403 });

  let input: unknown;
  try {
    input = await request.json();
  } catch {
    return NextResponse.json({ message: "Invalid playlist request." }, { status: 400 });
  }

  const parsed = createPlaylistSchema.safeParse(input);
  if (!parsed.success) {
    return NextResponse.json({ message: parsed.error.issues[0]?.message ?? "Invalid playlist." }, { status: 400 });
  }
  const serviceCount = parsePlaylistServiceCount(parsed.data.serviceCount);
  if (!serviceCount) {
    return NextResponse.json({ message: "Number of services must be between 1 and 10." }, { status: 400 });
  }

  const draft = parsed.data.byTitle ? titledSessions.safeParse(parsed.data.sessions) : null;
  if (draft && !draft.success) return NextResponse.json({ message: "Check song titles and session details." }, { status: 400 });

  try {
    const canCreate = draft && await mobileAdminPermission(request, "music-ministry", "manage-songs");
    const songsCreated = await prisma.$transaction(async (tx) => {
      let inputSessions = parsed.data.sessions;
      let created = 0;
      if (draft) {
        const titles = new Map<string, string>();
        const hymnIds = new Set<number>();
        for (const session of draft.data) {
          if (session.name === "Hymns") {
            for (const song of session.songAssignments) {
              if (!song.songId) throw new InvalidDraft("Choose each hymn from the song library.");
              hymnIds.add(song.songId);
            }
            continue;
          }
          const seen = new Set<string>();
          for (const { title } of session.songAssignments) {
            const key = title.toLowerCase();
            if (seen.has(key)) throw new InvalidDraft("Remove the duplicate song “" + title + "” from this session.");
            seen.add(key);
            if (!titles.has(key)) titles.set(key, title);
          }
        }

        if (hymnIds.size) {
          const hymns = await tx.song.findMany({
            where: { id: { in: [...hymnIds] }, isArchived: false },
            select: { lyrics: true },
          });
          if (hymns.length !== hymnIds.size || hymns.some((song) => !song.lyrics?.trim())) {
            throw new InvalidDraft("A selected hymn is no longer available with lyrics. Please choose it again.");
          }
        }
        const existing = await tx.song.findMany({
          where: { isArchived: false, title: { in: [...titles.values()], mode: "insensitive" } },
          select: { id: true, title: true },
          orderBy: { id: "asc" },
        });
        const ids = new Map<string, number>();
        for (const song of existing) {
          const key = song.title.toLowerCase();
          if (!ids.has(key)) ids.set(key, song.id);
        }
        const missing = [...titles].filter(([key]) => !ids.has(key));
        if (missing.length) {
          if (!canCreate) throw new InvalidDraft("“" + missing[0][1] + "” isn’t in Songs. Check the title or ask a song manager to add it.");
          const added = await tx.song.createManyAndReturn({
            data: missing.map(([, title]) => ({ title, createdBy: user.id })),
            select: { id: true, title: true },
          });
          created = added.length;
          for (const song of added) ids.set(song.title.toLowerCase(), song.id);
        }
        inputSessions = draft.data.map((session) => ({
          ...session,
          songAssignments: session.songAssignments.map((song) => ({
            ...song,
            songId: session.name === "Hymns" ? song.songId :
              existing.find((item) => item.id === song.songId && item.title === song.title)?.id ?? ids.get(song.title.toLowerCase()),
          })),
        }));
      }

      const { sessions, message } = parsePlaylistSessions(JSON.stringify(inputSessions), serviceCount);
      if (!sessions) throw new InvalidDraft(message ?? "Invalid playlist sessions.");
      if (!draft) {
        const songIds = [...new Set(sessions.flatMap((session) => session.songs.map((song) => song.songId)))];
        const count = await tx.song.count({ where: { id: { in: songIds } } });
        if (count !== songIds.length) throw new InvalidDraft("One or more selected songs no longer exist.");
      }

      const data = {
        title: parsed.data.title,
        serviceCount,
        sectionTitles: parsed.data.sectionTitles?.slice(0, serviceCount + 1) ?? [],
        sessions: {
          create: sessions.map((session) => ({
            serviceNumber: session.serviceNumber,
            name: session.name,
            displayOrder: session.displayOrder,
            songs: {
              create: session.songs.map((song, index) => ({
                songId: song.songId,
                displayOrder: index + 1,
                keySignature: song.keySignature || null,
                assignedSinger: song.assignedSinger || null,
              })),
            },
          })),
        },
      };
      if (playlistId) {
        await tx.playlist.update({
          where: { id: playlistId },
          data: { ...data, sessions: { deleteMany: {}, ...data.sessions } },
        });
      } else {
        await tx.playlist.create({ data: { ...data, createdBy: user.id } });
      }
      return created;
    }, { timeout: 30000 });
    return NextResponse.json({
      message: playlistId ? "Playlist updated." : "Playlist created successfully.", songsCreated,
    }, { status: playlistId ? 200 : 201 });
  } catch (error) {
    if (error instanceof InvalidDraft) return NextResponse.json({ message: error.message }, { status: 400 });
    if (!isTransientDatabaseError(error)) console.error("Mobile playlist save failed.", error);
    return NextResponse.json({ message: "Unable to save playlist." }, { status: 503 });
  }
}
