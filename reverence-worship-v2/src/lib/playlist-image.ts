import { playlistDisplayGroups } from "@/lib/playlist-rules";

export type PlaylistSummary = {
  id: number;
  title: string;
  description: string | null;
  serviceCount: number;
  sectionTitles?: string[];
  sessions: {
    id: number;
    serviceNumber: number;
    displayOrder: number;
    name: string;
    songs: {
      id: number;
      title: string;
      artist: string | null;
      lyrics?: string | null;
      youtubeLink?: string | null;
      keySignature: string | null;
      assignedSinger: string | null;
    }[];
  }[];
};

function drawRoundedRectangle(
  context: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
) {
  const cornerRadius = Math.min(radius, width / 2, height / 2);
  context.beginPath();
  context.moveTo(x + cornerRadius, y);
  context.lineTo(x + width - cornerRadius, y);
  context.quadraticCurveTo(x + width, y, x + width, y + cornerRadius);
  context.lineTo(x + width, y + height - cornerRadius);
  context.quadraticCurveTo(x + width, y + height, x + width - cornerRadius, y + height);
  context.lineTo(x + cornerRadius, y + height);
  context.quadraticCurveTo(x, y + height, x, y + height - cornerRadius);
  context.lineTo(x, y + cornerRadius);
  context.quadraticCurveTo(x, y, x + cornerRadius, y);
  context.closePath();
}

function fitCanvasText(context: CanvasRenderingContext2D, value: string, maxWidth: number) {
  if (context.measureText(value).width <= maxWidth) return value;

  let shortened = value;
  while (shortened.length > 1 && context.measureText(`${shortened}…`).width > maxWidth) {
    shortened = shortened.slice(0, -1);
  }
  return `${shortened.trimEnd()}…`;
}

function loadCanvasImage(source: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new window.Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error(`Unable to load image: ${source}`));
    image.src = source;
  });
}

export async function downloadPlaylistImage(playlist: PlaylistSummary) {
  const width = 1080;
  const serviceGroups = playlistDisplayGroups(playlist.serviceCount, playlist.sessions, playlist.sectionTitles).map((service) => ({
    ...service,
    sessions: service.sessions.filter((session) => session.name.trim() || session.songs.length > 0),
  }));
  const bodyHeight = serviceGroups.reduce(
    (total, service) => total + 114 + service.sessions.reduce(
      (sessionTotal, session) => sessionTotal + (session.name.trim() ? 94 : 18) + Math.max(session.songs.length, 1) * 70,
      0,
    ),
    0,
  );
  const height = Math.max(1080, 550 + bodyHeight);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;

  const context = canvas.getContext("2d");
  if (!context) throw new Error("Image generation is not supported in this browser.");

  const background = context.createLinearGradient(0, 0, width, height);
  background.addColorStop(0, "#fffdf8");
  background.addColorStop(0.58, "#ffffff");
  background.addColorStop(1, "#fff8e8");
  context.fillStyle = background;
  context.fillRect(0, 0, width, height);

  context.fillStyle = "#08264d";
  context.beginPath();
  context.moveTo(760, 0);
  context.lineTo(width, 0);
  context.lineTo(width, 330);
  context.quadraticCurveTo(920, 245, 760, 0);
  context.fill();

  try {
    const logo = await loadCanvasImage("/reverence-logo-transparent.png");
    const logoWidth = 330;
    const logoHeight = logoWidth * (logo.height / logo.width);
    context.drawImage(logo, 72, 48, logoWidth, logoHeight);
  } catch {
    context.fillStyle = "#08264d";
    context.font = "700 32px Arial, sans-serif";
    context.fillText("REVERENCE WORSHIP TEAM", 72, 90);
  }

  context.fillStyle = "#e0a41d";
  context.font = "700 54px Georgia, serif";
  context.fillText("♫", 868, 92);
  context.font = "700 34px Georgia, serif";
  context.fillText("♪", 952, 158);

  const heading = playlist.title.trim();
  context.textAlign = "center";
  context.fillStyle = "#08264d";
  context.font = "800 70px Arial, sans-serif";
  context.fillText(fitCanvasText(context, heading, 850), width / 2, 280);

  let currentY = 366;
  for (const service of serviceGroups) {
    const serviceTitle = service.label.toUpperCase();
    context.font = "800 30px Arial, sans-serif";
    const badgeWidth = Math.min(520, Math.max(390, context.measureText(serviceTitle).width + 100));
    const badgeX = (width - badgeWidth) / 2;

    context.strokeStyle = "#d89b13";
    context.lineWidth = 3;
    context.beginPath();
    context.moveTo(82, currentY + 31);
    context.lineTo(badgeX - 18, currentY + 31);
    context.moveTo(badgeX + badgeWidth + 18, currentY + 31);
    context.lineTo(width - 82, currentY + 31);
    context.stroke();

    drawRoundedRectangle(context, badgeX, currentY, badgeWidth, 62, 31);
    context.fillStyle = "#08264d";
    context.fill();
    context.fillStyle = "#ffffff";
    context.textAlign = "center";
    context.fillText(fitCanvasText(context, serviceTitle, badgeWidth - 48), width / 2, currentY + 41);
    currentY += 94;

    for (const session of service.sessions) {
      const sessionTitle = session.name.trim().toUpperCase();
      if (sessionTitle) {
        context.font = "800 25px Arial, sans-serif";
        const sessionBadgeWidth = Math.min(680, Math.max(360, context.measureText(sessionTitle).width + 90));
        const sessionBadgeX = (width - sessionBadgeWidth) / 2;
        drawRoundedRectangle(context, sessionBadgeX, currentY, sessionBadgeWidth, 50, 25);
        context.fillStyle = "#f8edc8";
        context.fill();
        context.strokeStyle = "#e7c66d";
        context.lineWidth = 2;
        context.stroke();
        context.fillStyle = "#08264d";
        context.textAlign = "center";
        context.fillText(fitCanvasText(context, sessionTitle, sessionBadgeWidth - 60), width / 2, currentY + 34);
        currentY += 76;
      }

      if (session.songs.length === 0) {
        context.fillStyle = "#8994a5";
        context.font = "500 23px Arial, sans-serif";
        context.fillText("No songs assigned", width / 2, currentY + 16);
        currentY += 70;
      } else {
        session.songs.forEach((song, index) => {
          if (index % 2 === 0) {
            drawRoundedRectangle(context, 58, currentY - 29, width - 116, 60, 15);
            context.fillStyle = "rgba(8, 38, 77, 0.045)";
            context.fill();
          }

          context.fillStyle = "#d89b13";
          context.font = "800 30px Arial, sans-serif";
          context.textAlign = "right";
          context.fillText(`${index + 1}.`, 112, currentY + 9);

          context.fillStyle = "#08264d";
          context.font = "700 27px Arial, sans-serif";
          context.textAlign = "left";
          const details = song.keySignature ? `Key: ${song.keySignature}` : "";
          const leader = song.assignedSinger?.trim();
          const suffix = leader ? ` (${fitCanvasText(context, leader, 280)})` : "";
          const available = width - 204 - (details ? 235 : 0);
          const title = fitCanvasText(context, song.title, available - context.measureText(suffix).width);
          context.fillText(title + suffix, 132, currentY + 9);
          if (details) {
            context.fillStyle = "#5f6f84";
            context.font = "600 22px Arial, sans-serif";
            context.textAlign = "right";
            context.fillText(fitCanvasText(context, details, 210), width - 72, currentY + 7);
          }
          currentY += 70;
        });
      }
      currentY += 18;
    }
    currentY += 20;
  }

  const footerY = height - 82;
  context.strokeStyle = "#e0a41d";
  context.lineWidth = 3;
  context.beginPath();
  context.moveTo(72, footerY - 26);
  context.lineTo(width - 72, footerY - 26);
  context.stroke();
  context.fillStyle = "#08264d";
  context.font = "700 22px Arial, sans-serif";
  context.textAlign = "left";
  context.fillText("REVERENCE WORSHIP TEAM", 72, footerY + 14);
  context.fillStyle = "#728096";
  context.font = "500 20px Arial, sans-serif";
  context.textAlign = "right";
  context.fillText(new Intl.DateTimeFormat("en", { dateStyle: "long" }).format(new Date()), width - 72, footerY + 14);

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((generatedBlob) => {
      if (generatedBlob) resolve(generatedBlob);
      else reject(new Error("The playlist image could not be generated."));
    }, "image/png");
  });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  const safeTitle = playlist.title.replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "").toLowerCase() || "playlist";
  anchor.href = url;
  anchor.download = `${safeTitle}-playlist.png`;
  anchor.click();
  URL.revokeObjectURL(url);
}
