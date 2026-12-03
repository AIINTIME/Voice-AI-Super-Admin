import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { connection } from "next/server";

/**
 * Edit photo. Saves the chosen image as public/sa-profile/profile.png, the one file the app shows (see PROFILE_IMAGE_PATH).
 * One photo only: a new upload replaces the old one. The browser never sends a path, so nothing outside that folder is reachable.
 */
const DIR = path.join(process.cwd(), "public", "sa-profile");
const MAX_BYTES = 2 * 1024 * 1024;

/** Check the real file header, not only the type the browser claims. */
function matchesType(bytes: Uint8Array, mime: string): boolean {
  const at = (i: number, ...v: number[]) => v.every((b, k) => bytes[i + k] === b);
  if (mime === "image/png") return at(0, 0x89, 0x50, 0x4e, 0x47);
  if (mime === "image/jpeg") return at(0, 0xff, 0xd8, 0xff);
  if (mime === "image/webp") return at(0, 0x52, 0x49, 0x46, 0x46) && at(8, 0x57, 0x45, 0x42, 0x50);
  return false;
}

/** Serves the photo from the folder, so a photo uploaded after the build shows at once (public files added after the build are not served by next start). */
export async function GET() {
  await connection();
  try {
    const data = await readFile(path.join(DIR, "profile.png"));
    return new Response(new Uint8Array(data), { headers: { "Content-Type": "image/png", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" } });
  } catch {
    return new Response(null, { status: 404, headers: { "Cache-Control": "no-store" } });
  }
}

export async function POST(request: Request) {
  const form = await request.formData().catch(() => null);
  const file = form?.get("photo");
  if (!(file instanceof File)) return Response.json({ error: "No photo sent." }, { status: 400 });
  if (!["image/png", "image/jpeg", "image/webp"].includes(file.type)) return Response.json({ error: "Use a PNG, JPG or WebP image." }, { status: 415 });
  if (file.size > MAX_BYTES) return Response.json({ error: "The photo is larger than 2 MB." }, { status: 413 });
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (!matchesType(bytes, file.type)) return Response.json({ error: "The file is not a valid image." }, { status: 415 });

  await mkdir(DIR, { recursive: true });
  await writeFile(path.join(DIR, "profile.png"), bytes);
  return Response.json({ ok: true });
}

/** Delete photo: removes the file, so the initials avatar shows. Already gone is fine. */
export async function DELETE() {
  await unlink(path.join(DIR, "profile.png")).catch(() => undefined);
  return Response.json({ ok: true });
}
