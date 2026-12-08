"use client";

export function EnableAlerts({ title, body }: { title: string; body: string }) {
  return (
    <button
      type="button"
      className="button button-quiet mt-3"
      onClick={async () => {
        if (!("Notification" in window) || !("serviceWorker" in navigator)) return;
        const permission = await Notification.requestPermission();
        if (permission !== "granted") return;
        const registration = await navigator.serviceWorker.ready;
        await registration.showNotification(title, { body, icon: "/icon-192.png" });
      }}
    >
      Enable alerts on this device
    </button>
  );
}
