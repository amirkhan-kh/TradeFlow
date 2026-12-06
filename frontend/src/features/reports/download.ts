import { activeLang } from "@/shared/i18n/active";

export async function downloadFile(path: string, filename: string) {
  const headers = new Headers();
  headers.set("x-lang", activeLang());
  const res = await fetch(`/api/v1${path}`, { credentials: "include", headers });
  if (res.status === 401) {
    window.location.href = `/login?next=${encodeURIComponent(window.location.pathname)}`;
    return;
  }
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(body.error || "");
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

export const downloadCsv = downloadFile;
