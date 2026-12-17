import { NextResponse } from "next/server";
import { isTransientDatabaseError, withDatabaseRetry } from "@/lib/database-retry";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Public, read-only content for the Reverence Worship mobile app.
 * It intentionally returns published landing-page content only.
 */
export async function GET() {
  try {
    const [events, videos, images] = await withDatabaseRetry(() => Promise.all([
      prisma.publicBoardItem.findMany({
        where: { isPublished: true },
        orderBy: [{ isPinned: "desc" }, { eventDate: "asc" }, { createdAt: "desc" }],
        take: 30,
        select: { id: true, title: true, content: true, type: true, eventDate: true, createdAt: true },
      }),
      prisma.landingYoutubeVideo.findMany({
        where: { isPublished: true },
        orderBy: [{ sortOrder: "asc" }, { createdAt: "desc" }],
        take: 30,
        select: { id: true, title: true, youtubeId: true },
      }),
      prisma.landingFeaturedImage.findMany({
        where: { isPublished: true },
        orderBy: [{ isHero: "desc" }, { sortOrder: "asc" }, { createdAt: "desc" }],
        take: 20,
        select: { id: true, title: true, imagePath: true, description: true, isHero: true },
      }),
    ]), 3);

    return NextResponse.json({
      events: events.map((event) => ({
        id: event.id,
        title: event.title,
        description: event.content,
        type: event.type,
        starts_at: (event.eventDate ?? event.createdAt).toISOString(),
      })),
      videos: videos.map((video) => ({
        id: video.id,
        title: video.title,
        youtube_id: video.youtubeId,
        url: `https://www.youtube.com/watch?v=${video.youtubeId}`,
      })),
      images: images.map((image) => ({
        id: image.id,
        title: image.title,
        description: image.description,
        image_path: image.imagePath,
        is_hero: image.isHero,
      })),
      updated_at: new Date().toISOString(),
    }, {
      headers: { "Cache-Control": "public, max-age=60, s-maxage=60, stale-while-revalidate=300" },
    });
  } catch (error) {
    if (!isTransientDatabaseError(error)) console.error("Unable to load public mobile content.", error);
    return NextResponse.json({ message: "Mobile content is temporarily unavailable." }, { status: 503 });
  }
}
