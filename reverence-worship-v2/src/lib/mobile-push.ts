import "server-only";

import * as webpush from "web-push";
import { prisma } from "@/lib/prisma";

type MobilePushInput = { userId: number; title: string; body: string; notificationId: number; link?: string | null };

function validExpoToken(token: string) {
  return /^(ExpoPushToken|ExponentPushToken)\[[^\]]+\]$/.test(token);
}

export async function sendMobilePushNotification(input: MobilePushInput) {
  try {
    const devices = await prisma.mobilePushToken.findMany({ where: { userId: input.userId }, select: { token: true } });
    const tokens = devices.map(({ token }) => token).filter(validExpoToken);
    if (!tokens.length) return { sent: 0 };
    const messages = tokens.map((to) => ({
      to,
      sound: "default",
      title: input.title.slice(0, 120),
      body: input.body.slice(0, 1000),
      data: { notificationId: input.notificationId, link: input.link ?? "/member?feature=notifications" },
      channelId: "general",
    }));
    const response = await fetch("https://exp.host/--/api/v2/push/send", {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json", "Accept-Encoding": "gzip, deflate" },
      body: JSON.stringify(messages),
      cache: "no-store",
    });
    if (!response.ok) throw new Error(`Expo push service returned ${response.status}.`);
    const payload = await response.json() as { data?: Array<{ status?: string; details?: { error?: string } }> };
    const invalidTokens = (payload.data ?? []).flatMap((ticket, index) => ticket.details?.error === "DeviceNotRegistered" ? [tokens[index]] : []);
    if (invalidTokens.length) await prisma.mobilePushToken.deleteMany({ where: { token: { in: invalidTokens } } });
    return { sent: tokens.length - invalidTokens.length };
  } catch (error) {
    console.error("Mobile push delivery failed.", error);
    return { sent: 0 };
  }
}

function webPushConfigured() {
  return Boolean(process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY);
}

export async function sendWebPushNotification(input: MobilePushInput) {
  if (!webPushConfigured()) return { sent: 0 };
  try {
    webpush.setVapidDetails(
      process.env.VAPID_SUBJECT ?? "mailto:worshipteamkicukiro@gmail.com",
      process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY!,
      process.env.VAPID_PRIVATE_KEY!,
    );
    const subscriptions = await prisma.webPushSubscription.findMany({ where: { userId: input.userId } });
    const results = await Promise.all(subscriptions.map(async (subscription) => {
      try {
        await webpush.sendNotification(
          { endpoint: subscription.endpoint, keys: { p256dh: subscription.p256dh, auth: subscription.auth } },
          JSON.stringify({ title: input.title.slice(0, 120), body: input.body.slice(0, 1000), url: input.link ?? "/app", notificationId: input.notificationId }),
          { TTL: 60 * 60 * 24 },
        );
        return null;
      } catch (error) {
        const statusCode = error instanceof webpush.WebPushError ? error.statusCode : undefined;
        return statusCode === 404 || statusCode === 410 ? subscription.endpoint : null;
      }
    }));
    const expired = results.filter((endpoint): endpoint is string => Boolean(endpoint));
    if (expired.length) await prisma.webPushSubscription.deleteMany({ where: { endpoint: { in: expired } } });
    return { sent: subscriptions.length - expired.length };
  } catch (error) {
    console.error("Web push delivery failed.", error);
    return { sent: 0 };
  }
}
