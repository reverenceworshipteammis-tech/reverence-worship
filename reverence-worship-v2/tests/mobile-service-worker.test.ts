import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import test from "node:test";
import { runInNewContext } from "node:vm";

type MockNotification = {
  title: string;
  data: Record<string, unknown>;
  closed: boolean;
  close: () => void;
};

type WorkerEvent = {
  data?: {
    json?: () => Record<string, unknown>;
    type?: string;
    messageIds?: unknown[];
  };
  waitUntil: (promise: Promise<unknown>) => void;
};

function createServiceWorker() {
  const listeners = new Map<string, (event: WorkerEvent) => void>();
  const notifications: MockNotification[] = [];
  const serviceWorker = {
    addEventListener(type: string, listener: (event: WorkerEvent) => void) {
      listeners.set(type, listener);
    },
    location: { origin: "https://reverence.chat" },
    registration: {
      async showNotification(title: string, options: { data: Record<string, unknown> }) {
        notifications.push({
          title,
          data: options.data,
          closed: false,
          close() {
            this.closed = true;
          },
        });
      },
      async getNotifications() {
        return notifications;
      },
    },
    skipWaiting() {},
    clients: { claim: async () => {} },
  };

  runInNewContext(
    readFileSync(resolve(process.cwd(), "public", "sw.js"), "utf8"),
    {
      self: serviceWorker,
      clients: { matchAll: async () => [], openWindow: async () => null },
      URL,
      Number,
      Set,
      Array,
      String,
    },
  );

  return { listeners, notifications };
}

async function dispatch(
  listener: ((event: WorkerEvent) => void) | undefined,
  data: WorkerEvent["data"],
) {
  assert.ok(listener);
  let completion: Promise<unknown> = Promise.resolve();
  listener({
    data,
    waitUntil(promise) {
      completion = promise;
    },
  });
  await completion;
}

test("visible community messages dismiss only their matching web-push alerts", async () => {
  const { listeners, notifications } = createServiceWorker();
  await dispatch(listeners.get("push"), {
    json: () => ({
      title: "Reverence.chat",
      url: "/app?feature=community&messageId=42",
      notificationId: 9,
    }),
  });
  notifications.push({
    title: "Another message",
    data: { messageId: 7 },
    closed: false,
    close() {
      this.closed = true;
    },
  });

  assert.equal(notifications[0].data.messageId, 42);
  await dispatch(listeners.get("message"), {
    type: "community-messages-read",
    messageIds: [42],
  });

  assert.equal(notifications[0].closed, true);
  assert.equal(notifications[1].closed, false);
});
