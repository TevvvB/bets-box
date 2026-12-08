self.addEventListener("install", (event) => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("fetch", () => {
  // Presence of a fetch handler is what makes the app installable.
});

self.addEventListener("push", (event) => {
  const data = event.data ? event.data.json() : { title: "Bets Box", body: "Something moved on the board." };
  event.waitUntil(
    self.registration.showNotification(data.title || "Bets Box", {
      body: data.body || "",
      icon: "/icon-192.png",
    }),
  );
});
